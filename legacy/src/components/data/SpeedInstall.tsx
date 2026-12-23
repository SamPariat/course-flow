/** Getting CourseFlow Speed: the download, the steps in the browser, allowing an address, and a test of each part. */
import { useEffect, useRef, useState } from 'react'
import { Check, Copy, Download, X } from 'lucide-react'
import { embedUrl } from '../../lib/embed'
import { copyText, saveBlob } from '../../lib/platform'
import { errorCode, playerTrouble } from '../../lib/playerErrors'
import { type ExtensionState, EXTENSION_VERSION, fromExtension, oldExtension, SpeedMeter, speedText, takesExtension, toExtension } from '../../lib/playerSpeed'
import { Button } from '../ui/Button'
import { useToast } from '../ui/Toast'

const TEST_VIDEO = 'J2ifneIg3Zs' // the first lecture of Saket Sir's playlist

function CopyIt({ text, done }: { text: string; done: string }) {
  const toast = useToast()
  return (
    <span className="inline-flex max-w-full flex-wrap items-center gap-1">
      <code className="kbd break-all">{text}</code>
      <Button size="sm" variant="ghost" icon={<Copy size={13} />} onClick={async () => toast((await copyText(text)) ? done : 'Could not copy', 'info')}>Copy</Button>
    </span>
  )
}

/** It is installed but does nothing here. Only you can change that, in the extension's own window. */
export function AllowSite({ refused }: { refused: 'site' | 'off' }) {
  if (refused === 'off') return <p className="mt-1.5 text-[13px] text-zinc-300">Press its icon beside the address bar and turn it on. The speed you chose then starts by itself.</p>
  return (
    <div className="mt-1.5 text-[13px] text-zinc-300">
      <ol className="list-decimal space-y-1.5 pl-5">
        <li>Press the CourseFlow Speed icon beside the address bar. If you don’t see it, press the puzzle piece first.</li>
        <li>Press Allow this site. If it doesn’t ask, paste this address there: <CopyIt text={location.origin} done="Copied. Paste it in CourseFlow Speed." /></li>
      </ol>
      <p className="mt-2 text-zinc-400">The speed you chose then starts by itself.</p>
    </div>
  )
}

export function SpeedInstall({ onWorks, update, lecture }: { onWorks?: () => void; update?: boolean; lecture?: string }) {
  const toast = useToast()
  const [test, setTest] = useState<{ n: number; src: string }>()
  const page = / Edg\//.test(navigator.userAgent) ? 'edge://extensions' : 'chrome://extensions'
  if (!takesExtension(navigator.userAgent)) return <p className="text-zinc-400">This needs Chrome or Edge on a computer. Open CourseFlow there to add it.</p>

  const download = async () => {
    try {
      const { speedExtension } = await import('../../lib/speedExtension')
      saveBlob('CourseFlow-Speed.zip', new Blob([speedExtension(location.origin)], { type: 'application/zip' }))
    } catch {
      toast('Could not make the file. Check your connection and try again.', 'error')
    }
  }
  const run = (src: string) => setTest((t) => ({ n: (t?.n ?? 0) + 1, src }))
  return (
    <div className="space-y-3">
      {update && <p className="max-w-2xl text-zinc-200">You have an older version. Add this one, then remove the old one on the same page.</p>}
      <ol className="max-w-2xl list-decimal space-y-2.5 pl-5">
        <li>
          Download it and unzip it somewhere it can stay.
          <span className="mt-1.5 block"><Button size="sm" variant="primary" icon={<Download size={14} />} onClick={() => void download()}>Download CourseFlow Speed</Button> <span className="text-[12.5px] text-zinc-500">Version {EXTENSION_VERSION}</span></span>
        </li>
        <li>Open <CopyIt text={page} done="Copied. Paste it in a new tab." /> in a new tab and turn on Developer mode.</li>
        <li>Press Load unpacked and choose the unzipped folder.</li>
        <li>Come back here and test it.</li>
      </ol>
      {!test && (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => run(embedUrl(TEST_VIDEO))}>Test</Button>
          {lecture && <Button size="sm" variant="ghost" onClick={() => run(lecture)}>Test with this lecture</Button>}
        </div>
      )}
      {test && <SpeedTest key={test.n} src={test.src} onAgain={() => run(test.src)} onWorks={onWorks} />}
    </div>
  )
}

const SPEEDS_TESTED = [3, 4]
/** How long each step may take before it is called a failure. An advert stops the count. */
const LIMIT = { found: 8, loads: 15, speed: 25 }

type Step = 'found' | 'allowed' | 'loads' | 'speed'
const ORDER: Step[] = ['found', 'allowed', 'loads', 'speed']

/** Four things in order. It stops at the first that fails, and says what to do about that one. */
function SpeedTest({ src, onAgain, onWorks }: { src: string; onAgain: () => void; onWorks?: () => void }) {
  const frame = useRef<HTMLIFrameElement>(null)
  const [ext, setExt] = useState<ExtensionState>()
  const [state, setState] = useState<number>()
  const [error, setError] = useState<number>()
  const [real, setReal] = useState<number>()
  const [reached, setReached] = useState(0)
  const [seconds, setSeconds] = useState(0)
  const since = useRef<Partial<Record<Step, number>>>({})
  const target = SPEEDS_TESTED[Math.min(reached, SPEEDS_TESTED.length - 1)]
  const targetRef = useRef(target)
  targetRef.current = target
  const meter = useRef(new SpeedMeter())
  useEffect(() => { meter.current.stop(); setReal(undefined) }, [target])
  useEffect(() => {
    const say = (m: string) => frame.current?.contentWindow?.postMessage(m, '*')
    const on = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow || !/^https:\/\/www\.youtube(-nocookie)?\.com$/.test(e.origin)) return
      const answer = fromExtension(e.data)
      // With an old copy beside the new one, the answer that lets it work is the one that counts.
      if (answer) return setExt((x) => (x && !x.refused && answer.refused ? x : answer))
      try {
        const d = JSON.parse(e.data)
        const code = errorCode(d)
        if (code !== undefined) return setError(code)
        const info = d?.info
        if (typeof info?.playerState === 'number') setState(info.playerState)
        if (info?.playerState === 1 && typeof info.currentTime === 'number') {
          setError(undefined)
          meter.current.add(info.currentTime, performance.now())
          const speed = meter.current.speed
          setReal(speed)
          if (speed !== undefined && Math.abs(speed - targetRef.current) < 0.2) setReached((n) => Math.max(n, SPEEDS_TESTED.indexOf(targetRef.current) + 1))
        }
      } catch { /* not one of the player's messages */ }
    }
    window.addEventListener('message', on)
    const id = window.setInterval(() => {
      setSeconds((s) => s + 1)
      say(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }))
      say(JSON.stringify({ event: 'command', func: 'addEventListener', args: ['onError'], id: 1, channel: 'widget' }))
      say(toExtension(targetRef.current))
    }, 1000)
    return () => { window.removeEventListener('message', on); window.clearInterval(id) }
  }, [])

  const played = useRef(false)
  if (state === 1) played.current = true
  const passed: Record<Step, boolean> = { found: !!ext && ext.refused !== 'off', allowed: !!ext && !ext.refused, loads: played.current, speed: reached === SPEEDS_TESTED.length }
  const at = ORDER.find((s) => !passed[s])
  // An advert plays at normal speed on purpose, so its seconds do not count.
  if (at && (since.current[at] === undefined || ext?.ad)) since.current[at] = seconds
  const waited = at ? seconds - since.current[at]! : 0
  const failed = at === 'found' ? !!ext || waited > LIMIT.found : at === 'allowed' ? !!ext?.refused : at === 'loads' ? error !== undefined || waited > LIMIT.loads : at === 'speed' ? !!ext?.stuck || waited > LIMIT.speed : false
  const words: Record<Step, string> = {
    found: 'CourseFlow Speed is installed and on',
    allowed: 'This address is on its list',
    loads: 'The test video plays',
    speed: `The video really runs at ${SPEEDS_TESTED.map(speedText).join(' and ')}`,
  }
  return (
    <div className="max-w-md space-y-2.5">
      <iframe ref={frame} title="Speed test video" src={`${src}&enablejsapi=1&mute=1&autoplay=1&origin=${encodeURIComponent(location.origin)}`}
        allow="autoplay; encrypted-media" referrerPolicy="strict-origin-when-cross-origin" className="aspect-video w-full rounded-lg border border-zinc-800 bg-black" />
      <ol className="space-y-1" aria-label="What was tested">
        {ORDER.map((s, i) => {
          const bad = s === at && failed
          return (
            <li key={s} className={`flex items-start gap-2 ${passed[s] && (!at || i < ORDER.indexOf(at)) ? 'text-sprout-300' : bad ? 'text-zinc-100' : 'text-zinc-500'}`}>
              <span className="num w-4 shrink-0 text-right">{i + 1}.</span>
              <span className="min-w-0">{words[s]}</span>
              {passed[s] && (!at || i < ORDER.indexOf(at)) && <Check size={15} className="mt-1 shrink-0" aria-label="passed" />}
              {bad && <X size={15} className="mt-1 shrink-0 text-accent-300" aria-label="failed" />}
            </li>
          )
        })}
      </ol>
      <div role="status" className="text-zinc-300">
        {!at ? <p className="text-sprout-300">It works: this video really played at {SPEEDS_TESTED.map(speedText).join(' and ')}.</p>
          : !failed ? <p>{at === 'loads' ? 'Press play in the video if it has not started.' : ext?.ad ? 'Waiting for the advert to end…' : at === 'speed' ? `Measuring ${speedText(target)}…` : 'Looking for it…'}</p>
            : ext?.refused ? <AllowSite refused={ext.refused} />
              : at === 'found' ? <p>No answer. It is not installed or is switched off on the extensions page, or it is version 1.0, which stays silent on addresses it does not know. Add version {EXTENSION_VERSION} with the steps above.</p>
                : at === 'loads' ? <p>{error !== undefined ? `${playerTrouble(error).title} ${playerTrouble(error).help}` : 'The video did not start. Press play in it, then test again.'}</p>
                  : <p>{ext?.stuck ? 'YouTube keeps putting its own speed back.' : `The video plays at ${speedText(real ?? 1)}, not ${speedText(target)}.`} {ext?.stuck ? 'It may have changed its player.' : 'If it keeps stopping to load, choose 480p in its settings and test again.'}</p>}
        {ext && !ext.refused && oldExtension(ext.version) && <p className="mt-1 text-zinc-400">You have version {ext.version}. Version {EXTENSION_VERSION} is newer.</p>}
      </div>
      {!at && onWorks ? <Button size="sm" variant="primary" onClick={onWorks}>Back to the lecture</Button> : <Button size="sm" onClick={onAgain}>Test again</Button>}
    </div>
  )
}
