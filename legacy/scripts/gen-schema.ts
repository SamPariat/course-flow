import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { schemaSql } from '../src/sync/schemaSql'

// Run from the project folder (npm run schema).
const out = resolve(process.cwd(), 'supabase/schema.sql')
writeFileSync(out, schemaSql())
console.log(`Wrote ${out}`)
