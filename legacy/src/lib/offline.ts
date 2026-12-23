/** Keeps a copy of the site on the device so it opens without a connection, where the browser allows it. */
export function installOffline(): void {
  // not in development, not inside another page (the Claude preview), and only where browsers allow workers
  if (!import.meta.env.PROD || !('serviceWorker' in navigator) || window.top !== window || 'claude' in window) return
  const start = () => void navigator.serviceWorker.register('./sw.js').catch(() => undefined)
  if (document.readyState === 'complete') start()
  else window.addEventListener('load', start, { once: true })
}
