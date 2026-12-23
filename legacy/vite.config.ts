import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { offline } from './scripts/offlinePlugin.ts'

// ngrok's domains, so `npm run preview` (and `npm run dev`) answer through an ngrok tunnel.
// Other unknown hosts are still refused.
const NGROK_HOSTS = ['.ngrok-free.dev', '.ngrok-free.app', '.ngrok.app', '.ngrok.dev', '.ngrok.io']

/** A Supabase secret key: the new sb_secret_ format, or a legacy JWT whose role is service_role. */
function isSecretKey(value: string): boolean {
  const v = value.trim()
  if (v.startsWith('sb_secret_')) return true
  const parts = v.split('.')
  if (parts.length !== 3) return false
  try {
    return (JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as { role?: string }).role === 'service_role'
  } catch {
    return false
  }
}

// base './' keeps asset paths relative, so the built app runs from any folder or static host.
export default defineConfig(({ mode }) => {
  // Anything starting with VITE_ ends up readable in the browser. Refuse to build with a secret key there.
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  for (const [name, value] of Object.entries(env)) {
    if (/^AIza[\w-]{30,}$/.test(value.trim())) throw new Error(`${name} holds a Google API key. Name it YOUTUBE_API_KEY, without VITE_, so it stays on your computer.`)
    if (isSecretKey(value)) {
      throw new Error(`${name} holds a Supabase secret (service_role) key. Use the public anon or publishable key; a secret key must never be in the app.`)
    }
  }
  return {
    base: './',
    plugins: [react(), tailwindcss(), offline()],
    server: { allowedHosts: NGROK_HOSTS },
    preview: { allowedHosts: NGROK_HOSTS },
    build: {
      chunkSizeWarningLimit: 1600,
    },
  }
})
