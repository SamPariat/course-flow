/** A short three-note chime made in the browser; no sound file needed. */
let ctx: AudioContext | undefined

/** Call from a click or key press: browsers only let a page make sound after one. */
export function primeSound(): void {
  try {
    ctx ??= new AudioContext()
    if (ctx.state === 'suspended') void ctx.resume()
  } catch {
    /* this browser has no sound to offer */
  }
}

export function chime(): void {
  // Before any click the browser would hold the notes and play them much later.
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return
  primeSound()
  const out = ctx
  if (!out) return
  ;[660, 880, 1175].forEach((freq, i) => {
    const at = out.currentTime + i * 0.25
    const osc = out.createOscillator()
    const gain = out.createGain()
    osc.frequency.value = freq
    gain.gain.setValueAtTime(0.0001, at)
    gain.gain.exponentialRampToValueAtTime(0.25, at + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.6)
    osc.connect(gain).connect(out.destination)
    osc.start(at)
    osc.stop(at + 0.65)
  })
}
