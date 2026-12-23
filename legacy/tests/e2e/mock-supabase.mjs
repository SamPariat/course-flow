// A stand-in for a Supabase project, for end-to-end tests: the parts of the Auth (GoTrue) and REST (PostgREST)
// APIs the app uses, on a real PostgreSQL (PGlite) with the app's generated schema and Row Level Security.
// Usage: node mock-supabase.mjs [port]
import http from 'node:http'
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'

const PORT = Number(process.argv[2] ?? 54329)
const db = new PGlite()
await db.exec(`
  create role anon nologin; create role authenticated nologin;
  create schema auth; grant usage on schema auth to anon, authenticated;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
  grant execute on function auth.uid(), auth.jwt() to anon, authenticated; grant usage on schema public to anon, authenticated;
`)
const schema = readFileSync(new URL('../../supabase/schema.sql', import.meta.url), 'utf8')
await db.exec(schema)
// The group features are a migration of their own; MOCK_NO_GROUP=1 is a project where it has not been run.
const group = process.env.MOCK_NO_GROUP ? '' : readFileSync(new URL('../../supabase/migrations/001_group.sql', import.meta.url), 'utf8')
if (group) await db.exec(group)
const TABLES = new Set([...(schema + group).matchAll(/create table if not exists public\.(\w+)/g)].map((m) => m[1]))
TABLES.add('playlists'); TABLES.add('plan_milestones')

const USERS = {
  'me@example.com': { id: '11111111-1111-4111-8111-111111111111', password: 'garden-pass-1' },
  'friend@example.com': { id: '22222222-2222-4222-8222-222222222222', password: 'friend-pass-2' },
}
await db.exec(`insert into public.allowed_emails (email) values ('me@example.com'), ('friend@example.com')`)
if (group) await db.exec(`update public.allowed_emails set role = 'owner' where email = 'me@example.com'`)
for (const [email, u] of Object.entries(USERS)) await db.query('insert into auth.users (id, email) values ($1, $2)', [u.id, email])
let strangerRefused = ''
try { await db.query(`insert into auth.users (id, email) values ('33333333-3333-4333-8333-333333333333', 'stranger@example.com')`) } catch (e) { strangerRefused = e.message }

// One request at a time: PGlite has a single connection, and each request sets its own role.
let chain = Promise.resolve()
const serial = (fn) => { const p = chain.then(fn, fn); chain = p.catch(() => {}); return p }

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
const token = (email) => {
  const u = USERS[email]
  const now = Math.floor(Date.now() / 1000)
  return `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: u.id, email, role: 'authenticated', aud: 'authenticated', iat: now, exp: now + 3600, session_id: `s-${u.id}` })}.mock`
}
const claimsOf = (req) => {
  const t = (req.headers.authorization ?? '').replace(/^Bearer /, '')
  try { const c = JSON.parse(Buffer.from(t.split('.')[1], 'base64url').toString()); return c.role === 'authenticated' ? c : null } catch { return null }
}
const userObj = (email) => {
  const at = new Date().toISOString()
  return { id: USERS[email].id, aud: 'authenticated', role: 'authenticated', email, email_confirmed_at: at, confirmed_at: at, last_sign_in_at: at, phone: '', app_metadata: { provider: 'email', providers: ['email'] }, user_metadata: {}, identities: [], created_at: at, updated_at: at, is_anonymous: false }
}
const session = (email) => ({ access_token: token(email), token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: `r-${USERS[email].id}`, user: userObj(email) })

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, apikey, content-type, prefer, x-client-info, range, accept-profile, content-profile, x-supabase-api-version, x-retry-count',
  'access-control-allow-methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
  'access-control-expose-headers': 'content-range, x-supabase-api-version',
}
const send = (res, status, body) => {
  res.writeHead(status, { ...CORS, 'content-type': 'application/json' })
  res.end(body === undefined ? '' : JSON.stringify(body))
}
const readBody = (req) => new Promise((r) => { let s = ''; req.on('data', (c) => (s += c)); req.on('end', () => r(s ? JSON.parse(s) : {})) })
const otpCodes = new Map()
const stats = { requests: 0, rest: 0 }
const logouts = []
const reads = {} // GET requests per table, so a test can see what the app re-reads

/** PostgREST's `in.(a,"b,c")` list. */
function parseIn(v) {
  const inner = v.slice(4, -1)
  const out = []
  let cur = '', q = false
  for (let i = 0; i < inner.length; i++) {
    const ch = inner[i]
    if (ch === '"') { q = !q; continue }
    if (ch === ',' && !q) { out.push(cur); cur = ''; continue }
    cur += ch
  }
  out.push(cur)
  return out
}

async function asRole(claims, fn) {
  return serial(() => db.transaction(async (tx) => {
    await tx.exec(`set local role ${claims ? 'authenticated' : 'anon'}`)
    if (claims) await tx.query("select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true)", [claims.sub, JSON.stringify(claims)])
    return fn(tx)
  }))
}

// PostgREST's /rpc/<function>: named arguments, checked by the database like any other request.
async function rpc(req, res, name) {
  stats.rest++
  const fn = /^\w+$/.test(name) && (await serial(() => db.query("select proretset, prorettype::regtype::text as type from pg_proc where proname = $1 and pronamespace = 'public'::regnamespace", [name]))).rows[0]
  if (!fn) return send(res, 404, { code: 'PGRST202', message: `Could not find the function public.${name}` })
  const args = await readBody(req)
  const keys = Object.keys(args ?? {}).filter((k) => /^\w+$/.test(k))
  const call = `public.${name}(${keys.map((k, i) => `${k} := $${i + 1}${args[k] && typeof args[k] === 'object' ? '::jsonb' : ''}`).join(', ')})`
  const values = keys.map((k) => (args[k] && typeof args[k] === 'object' ? JSON.stringify(args[k]) : args[k]))
  try {
    const r = await asRole(claimsOf(req), (tx) => tx.query(fn.proretset ? `select to_jsonb(t) as j from ${call} t` : `select to_jsonb(${call}) as j`, values))
    if (fn.proretset) return send(res, 200, r.rows.map((x) => x.j))
    return fn.type === 'void' ? send(res, 204) : send(res, 200, r.rows[0].j)
  } catch (e) {
    const denied = e.code === '42501'
    return send(res, denied ? 403 : 400, { code: e.code ?? 'P0001', message: e.message, details: null, hint: null })
  }
}

async function rest(req, res, table, url) {
  stats.rest++
  if (!TABLES.has(table)) return send(res, 404, { code: 'PGRST205', message: `Could not find the table 'public.${table}'` })
  const claims = claimsOf(req)
  const filters = []
  for (const [k, v] of url.searchParams) {
    if (['select', 'order', 'offset', 'limit', 'on_conflict', 'columns'].includes(k)) continue
    if (!/^\w+$/.test(k)) return send(res, 400, { message: 'bad column' })
    if (v.startsWith('eq.')) filters.push({ sql: `${k} = $X`, val: v.slice(3) })
    else if (v.startsWith('in.(')) filters.push({ sql: `${k} = any($X::text[])`, val: parseIn(v) })
    else return send(res, 400, { message: `unsupported filter ${v}` })
  }
  const where = (start) => filters.map((f, i) => f.sql.replace('$X', `$${start + i}`)).join(' and ') || 'true'
  try {
    if (req.method === 'GET') {
      reads[table] = (reads[table] ?? 0) + 1
      const [col, dir] = (url.searchParams.get('order') ?? 'user_id.asc').split('.')
      const limit = Number(url.searchParams.get('limit') ?? 1000), offset = Number(url.searchParams.get('offset') ?? 0)
      const r = await asRole(claims, (tx) => tx.query(`select to_jsonb(t) as j from public.${table} t where ${where(1)} order by ${col} ${dir === 'desc' ? 'desc' : 'asc'} limit ${limit} offset ${offset}`, filters.map((f) => f.val)))
      return send(res, 200, r.rows.map((x) => x.j))
    }
    if (req.method === 'POST') {
      const rows = await readBody(req)
      const list = Array.isArray(rows) ? rows : [rows]
      const cols = [...new Set(list.flatMap((x) => Object.keys(x)))]
      if (cols.some((c) => !/^\w+$/.test(c))) return send(res, 400, { message: 'bad column' })
      const conflict = (url.searchParams.get('on_conflict') ?? '').split(',').filter(Boolean)
      const upd = cols.filter((c) => !conflict.includes(c))
      const sql = `insert into public.${table} (${cols.join(', ')}) select ${cols.join(', ')} from jsonb_populate_recordset(null::public.${table}, $1::jsonb)` +
        (conflict.length ? ` on conflict (${conflict.join(', ')}) do ${upd.length ? `update set ${upd.map((c) => `${c} = excluded.${c}`).join(', ')}` : 'nothing'}` : '')
      await asRole(claims, (tx) => tx.query(sql, [JSON.stringify(list)]))
      return send(res, 201)
    }
    if (req.method === 'DELETE') {
      await asRole(claims, (tx) => tx.query(`delete from public.${table} where ${where(1)}`, filters.map((f) => f.val)))
      return send(res, 204)
    }
    return send(res, 405, { message: 'method' })
  } catch (e) {
    const rls = /row-level security|permission denied/.test(e.message)
    return send(res, rls ? 403 : 400, { code: e.code ?? (rls ? '42501' : 'P0001'), message: e.message, details: null, hint: null })
  }
}

const server = http.createServer(async (req, res) => {
  stats.requests++
  const url = new URL(req.url, `http://localhost:${PORT}`)
  if (req.method === 'OPTIONS') { res.writeHead(204, CORS); return res.end() }
  const p = url.pathname
  try {
    if (p.startsWith('/rest/v1/rpc/')) return await rpc(req, res, p.slice(13))
    if (p.startsWith('/rest/v1/')) return await rest(req, res, p.slice(9), url)
    if (p === '/auth/v1/token') {
      const body = await readBody(req)
      if (url.searchParams.get('grant_type') === 'password') {
        const u = USERS[String(body.email ?? '').toLowerCase()]
        if (!u || u.password !== body.password) return send(res, 400, { code: 'invalid_credentials', error_code: 'invalid_credentials', msg: 'Invalid login credentials' })
        return send(res, 200, session(String(body.email).toLowerCase()))
      }
      if (url.searchParams.get('grant_type') === 'refresh_token') {
        const email = Object.keys(USERS).find((e) => `r-${USERS[e].id}` === body.refresh_token)
        return email ? send(res, 200, session(email)) : send(res, 400, { code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' })
      }
    }
    if (p === '/auth/v1/user' && req.method === 'GET') {
      const c = claimsOf(req)
      return c ? send(res, 200, userObj(c.email)) : send(res, 401, { code: 'bad_jwt', msg: 'invalid JWT' })
    }
    if (p === '/auth/v1/user' && req.method === 'PUT') {
      const c = claimsOf(req)
      const body = await readBody(req)
      if (!c) return send(res, 401, { msg: 'invalid JWT' })
      if (body.password) USERS[c.email].password = body.password
      return send(res, 200, userObj(c.email))
    }
    if (p === '/auth/v1/logout') { logouts.push(url.searchParams.get('scope') ?? 'global'); return send(res, 204) }
    if (p === '/auth/v1/otp') {
      const body = await readBody(req)
      const email = String(body.email ?? '').toLowerCase()
      if (!USERS[email]) return send(res, 422, { code: 'otp_disabled', error_code: 'otp_disabled', msg: 'Signups not allowed for otp' })
      otpCodes.set(email, '246810')
      return send(res, 200, {})
    }
    if (p === '/auth/v1/verify') {
      const body = await readBody(req)
      const email = String(body.email ?? '').toLowerCase()
      if (otpCodes.get(email) !== body.token) return send(res, 403, { code: 'otp_expired', error_code: 'otp_expired', msg: 'Token has expired or is invalid' })
      return send(res, 200, session(email))
    }
    // Test helpers (the owner's dashboard, in effect).
    if (p === '/test/info') return send(res, 200, { strangerRefused, stats, logouts, reads })
    if (p === '/test/count') {
      const t = url.searchParams.get('table'), email = url.searchParams.get('email')
      if (!TABLES.has(t)) return send(res, 404, {})
      const r = await serial(() => db.query(`select count(*)::int as n from public.${t} where user_id = $1`, [USERS[email].id]))
      return send(res, 200, { n: r.rows[0].n })
    }
    if (p === '/test/sql') {
      const body = await readBody(req)
      const r = await serial(() => db.query(body.sql, body.params ?? []))
      return send(res, 200, { rows: r.rows })
    }
    if (p === '/test/revoke') {
      const body = await readBody(req)
      await serial(() => db.query('delete from public.allowed_emails where email = $1', [body.email]))
      return send(res, 200, {})
    }
    return send(res, 404, { msg: `no route ${req.method} ${p}` })
  } catch (e) {
    return send(res, 500, { msg: e.message })
  }
})
server.listen(PORT, '127.0.0.1', () => console.log(`mock supabase on ${PORT}; stranger refused: ${strangerRefused}`))
