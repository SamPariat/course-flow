/**
 * The Supabase client, created only when the build has a project URL and its public (anon or publishable) key.
 * Without them the app works on this device only, as before. A secret or service-role key is refused outright:
 * it would give anyone who opens the page full access to the database.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim()
const key = ((import.meta.env.VITE_SUPABASE_ANON_KEY ?? import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY) as string | undefined)?.trim()

/** A legacy JWT key carries its role; new keys say what they are in their prefix. */
export function isSecretKey(k: string): boolean {
  if (k.startsWith('sb_secret_')) return true
  const parts = k.split('.')
  if (parts.length !== 3) return false
  try {
    const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/'))) as { role?: string }
    return payload.role === 'service_role'
  } catch {
    return false
  }
}

export const KEY_PROBLEM: string | undefined = key && isSecretKey(key) ? 'This build was given a secret (service-role) key. Rebuild it with the public anon or publishable key; the secret key must never be in the app.' : undefined

/** Whether account sync (and sign-in) is set up in this build. */
export const SYNC_CONFIGURED = !!(url && key && !KEY_PROBLEM)

export const supabase: SupabaseClient | null = SYNC_CONFIGURED
  ? createClient(url!, key!, {
      auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'semester-garden-auth' },
    })
  : null
