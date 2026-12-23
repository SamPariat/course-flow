// Runs inside YouTube's embedded player. It changes nothing until a page you allowed, holding this player, asks for a speed.
// Any other page that asks is told only that it is not on your list.
(() => {
  if (window.parent === window) return
  const CHANNEL = 'courseflow-speed'
  const MIN = 1, MAX = 4
  /** More resets than this in two seconds is YouTube holding on to its own speed, not putting it back now and then. */
  const RESETS = 40
  const REST_MS = 10_000
  let settings = { sites: [], on: false }
  let ready = false
  let site = null // the page that asked, once it has been checked
  let want = null // the speed it asked for, or null: YouTube's own speed is left alone
  let video = null
  let resets = []
  let stuckUntil = 0

  const adPlaying = () => !!document.querySelector('.ad-showing, .ad-interrupting')
  const allowed = (origin) => settings.on && settings.sites.includes(origin)
  const version = () => chrome.runtime.getManifest().version
  const say = (origin, message) => window.parent.postMessage(JSON.stringify({ channel: CHANNEL, version: version(), ...message }), origin)
  const report = () => { if (site) say(site, { is: video ? video.playbackRate : null, ad: adPlaying(), stuck: Date.now() < stuckUntil }) }

  /** The video being watched: the one that plays, else the one with something in it, else the first. The largest of several. */
  const find = () => {
    const area = (v) => v.clientWidth * v.clientHeight
    const rank = (v) => (!v.paused && !v.ended ? 2 : v.readyState > 0 || v.currentSrc ? 1 : 0)
    video = [...document.querySelectorAll('video')].sort((a, b) => rank(b) - rank(a) || area(b) - area(a))[0] ?? null
  }

  const apply = () => {
    if (!video || want === null || Date.now() < stuckUntil) return
    const rate = adPlaying() ? 1 : want // adverts are never sped up
    if (video.defaultPlaybackRate !== rate) video.defaultPlaybackRate = rate // what the next video in this player starts at
    if (video.playbackRate !== rate) video.playbackRate = rate
  }

  const onMedia = (e) => {
    if (!site || !(e.target instanceof HTMLVideoElement)) return
    find()
    if (e.type === 'ratechange' && want !== null && e.target === video && video.playbackRate !== (adPlaying() ? 1 : want)) {
      // YouTube put its own speed back. Put ours back too, but give up for a while when it will not have it.
      const now = Date.now()
      resets = [...resets.filter((t) => now - t < 2000), now]
      if (resets.length > RESETS) { resets = []; stuckUntil = now + REST_MS }
    }
    apply()
    if (e.type !== 'ratechange' || resets.length < 3) report()
  }
  for (const type of ['loadstart', 'loadedmetadata', 'playing', 'ratechange']) document.addEventListener(type, onMedia, true)

  const timer = setInterval(() => {
    if (!chrome.runtime?.id) return void clearInterval(timer) // the extension was updated or removed
    if (site) { find(); apply() }
  }, 1000)

  /** Lets go: back to a speed YouTube offers, which it then controls again. */
  const release = () => {
    if (want === null) return
    want = null
    stuckUntil = 0
    if (video) { video.defaultPlaybackRate = 1; if (video.playbackRate > 2) video.playbackRate = 2 }
  }

  window.addEventListener('message', (e) => {
    if (e.source !== window.parent || typeof e.data !== 'string' || !e.data.includes(CHANNEL) || !ready || !chrome.runtime?.id) return
    let d
    try { d = JSON.parse(e.data) } catch { return }
    if (d?.channel !== CHANNEL || !('want' in d)) return
    if (!allowed(e.origin)) {
      if (!/^https?:\/\//.test(e.origin)) return
      say(e.origin, { refused: settings.on ? 'site' : 'off' })
      // Shown in the extension's own window, where you decide. The page cannot add itself.
      if (settings.on && settings.asking !== e.origin) { settings.asking = e.origin; void chrome.storage.local.set({ asking: e.origin }) }
      return
    }
    site = e.origin
    find()
    if (d.want === null) release()
    else if (typeof d.want === 'number' && d.want >= MIN && d.want <= MAX) {
      if (d.want !== want) stuckUntil = 0
      want = d.want
      apply()
    }
    report()
  })

  const load = async () => {
    settings = await readSettings()
    ready = true
    if (site && !allowed(site)) { release(); site = null } // turned off, or taken off the list
  }
  void load()
  chrome.storage.onChanged.addListener(() => void load())
})()
