import { useEffect, useMemo, useRef, useState } from 'react'
import { topicName } from '../lib/derive'
import { Link, useSearchParams } from 'react-router-dom'
import {
  Bookmark, Check, ChevronDown, ChevronLeft, ChevronRight, ExternalLink, Flag, Maximize, Maximize2, MonitorPlay, Pause, PictureInPicture2, Play, Plus, RotateCcw, RotateCw, SkipForward, Sparkles, Trash2, X,
} from 'lucide-react'
import type { LectureState, PlaylistVideo, Resource } from '../types/models'
import { useAppData } from '../store/store'
import { useClassroomPlaylists } from '../courseplanner/useClassroomPlaylists'
import { LectureMaterial } from '../components/classroom/LectureMaterial'
import { lectureLink, PaidTag, toggleWatched } from '../components/classroom/shared'
import { MyFilesDialog, ReopenFiles } from '../components/classroom/MyFiles'
import { useLectureFile } from '../lib/lectureFiles'
import { useSubjects } from '../data/subjects'
import { useCourseSummary, type CfLecture } from '../courseplanner/useCourseSummary'
import { firstLeft, lectureId, nextLeft, playToday, todayQueue } from '../lib/today'
import {
  addCheckpoint, addLectureBookmark, addLectureNote, deleteCheckpoint, deleteLectureBookmark, deleteLectureNote, lectureKey, recordCheckpoint,
  restoreLectureItem, setLecturePosition, setPrefs, updateLectureNote,
} from '../store/actions'
import { canEmbedVideos, embedUrl, youTubeId } from '../lib/embed'
import { type ExtensionState, FASTEST, fromExtension, oldExtension, SpeedMeter, speedStatus, speedText, toExtension } from '../lib/playerSpeed'
import { blockedTrouble, errorCode, playerTrouble, silentPlayer, type Trouble } from '../lib/playerErrors'
import { atSpeed, lectureName, lengthText, speedStep, SPEEDS } from '../lib/classroom'
import { fmtClock } from '../lib/duration'
import { lengthDiffers } from '../lib/lectureMatch'
import { AllowSite, SpeedInstall } from '../components/data/SpeedInstall'
import { PlayerTrouble } from '../components/classroom/PlayerTrouble'
import { Dialog } from '../components/ui/Dialog'
import { useLayout } from '../components/layout/LayoutContext'
import { tickBurst } from '../lib/sparks'
import { lectureTitle } from '../lib/planWords'
import { noteActivity } from '../lib/idle'
import { logWatching } from '../store/timer'
import { useToast } from '../components/ui/Toast'
import { Button, ButtonLink, IconButton } from '../components/ui/Button'
import { EmptyState, ProgressBar, Tabs } from '../components/ui/Primitives'

type Tab = 'notes' | 'homework' | 'recall' | 'bookmarks'

/** The fastest YouTube's player offers, until it says otherwise. */
const YOUTUBE_MAX = 2
/** A player that has said nothing for this long is not going to by itself. */
const SILENT_MS = 10_000
/** How long the player gets to go to a place in a playlist before it is asked again, and then followed wherever it is. */
const PLACE_MS = 3000
/** How long after it last stopped to load a slower video is put down to loading. */
const LOADING_MS = 10_000
/** How many of the following lectures "Up next" shows. */
const UP_NEXT = 6

/** The plan counts a course's days at the speed you watch it. */
const planSpeed = (resId: string, s: number) => { if (resId.startsWith('plan:')) void import('../courseplanner/CourseFlow').then((m) => m.saveCourseSpeed(resId.slice(5), s)) }

/** "48:12" or "1:02:05" → seconds; undefined when it does not read as a time. */
export function parseClock(s: string): number | undefined {
  const parts = s.trim().split(':').map((x) => x.trim())
  if (!parts.length || parts.length > 3 || parts.some((x) => !/^\d+$/.test(x))) return undefined
  return parts.reduce((n, x) => n * 60 + Number(x), 0)
}

/** The lecture to open: the one in the address, else the one you were last in, else the first one not yet watched. */
function pickLecture(playlists: Resource[], classroom: Record<string, LectureState>, r?: string | null, v?: string | null): { res: Resource; video: PlaylistVideo } | undefined {
  const find = (rid?: string | null, vid?: string | null) => {
    const res = playlists.find((x) => x.id === rid)
    const video = res?.videos?.find((x) => x.id === vid) ?? (vid ? undefined : res?.videos?.find((x) => !x.done) ?? res?.videos?.[0])
    return res && video ? { res, video } : undefined
  }
  const fromUrl = r ? find(r, v) : undefined
  if (fromUrl) return fromUrl
  const last = Object.values(classroom).sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1)).map((l) => find(l.resourceId, l.videoId)).find(Boolean)
  if (last) return last
  for (const p of playlists) {
    const x = find(p.id)
    if (x) return x
  }
  return undefined
}

/**
 * The lecture player: the video, your speed, your place in it, and one set of tabs below for notes, homework, recall
 * questions and bookmarks, with the lectures that follow beside it.
 *
 * Where the lecture plays on the page, the clock and the controls follow YouTube's embedded player, which reports to the
 * page it is in. Where it cannot (Claude's artifact pages may not embed other sites; paid lectures play on their own
 * site), "your place" is a lecture clock you run alongside the video: notes, bookmarks and recall questions are stamped
 * with it, and a YouTube link opens at it.
 */
export function Classroom() {
  const data = useAppData()
  const [params] = useSearchParams()
  const playlists = useClassroomPlaylists()
  // Playing today's list: what follows comes from the plan, across courses, not from this playlist.
  const today = params.get('day') === 'today'
  const cf = useCourseSummary(today)
  const queue = today && cf ? todayQueue(cf) : undefined
  const flow = useRef<Flow>({})
  const pinned = useRef<{ asked: string; r: string; v: string }>(undefined)
  if (!playlists) return <p role="status" className="py-10 text-center text-[13.5px] text-zinc-500">Loading lectures…</p>
  // An address that names no lecture picks one, and stays on it: ticking it must not swap the page to the next one.
  const asked = `${params.get('r')} ${params.get('v')}`
  const kept = pinned.current?.asked === asked ? pinned.current : undefined
  const picked = pickLecture(playlists, data.classroom, kept?.r ?? params.get('r'), kept?.v ?? params.get('v'))
  if (picked) pinned.current = { asked, r: picked.res.id, v: picked.video.id }

  if (!picked)
    return (
      <div className="space-y-4">
        <EmptyState
          icon={<MonitorPlay size={22} />}
          title="No lectures yet"
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <ButtonLink variant="primary" to="/course-planner">Choose your courses</ButtonLink>
              <ButtonLink to="/classroom?view=playlists&new=1&type=playlist">Add a playlist</ButtonLink>
            </div>
          }
        >
          The lectures of your Course Planner courses and your own playlists play here, one at a time, with timestamped notes, bookmarks and
          your own recall questions.
        </EmptyState>
      </div>
    )

  const { res, video } = picked
  if (res.sameAs) return <InCourse course={res.sameAs} video={video} params={params} />
  return <Lecture key={`${res.id}:${video.id}`} res={res} video={video} search={params.get('q') ?? ''} queue={queue?.length ? queue : undefined} flow={flow} />
}

/** A lecture of a playlist that a planned course already has: it opens in the course, with your notes. */
function InCourse({ course, video, params }: { course: string; video: PlaylistVideo; params: URLSearchParams }) {
  const [, setParams] = useSearchParams()
  useEffect(() => {
    let alive = true
    void import('../courseplanner/CourseFlow').then((m) => {
      const id = m.lectureInCourse(course.slice(5), video.url)
      if (!alive) return
      const next = new URLSearchParams(params)
      next.set('r', course)
      if (id) next.set('v', id); else next.delete('v')
      setParams(next, { replace: true })
    })
    return () => { alive = false }
  }, [course, video.id])
  return <p role="status" className="py-10 text-center text-[13.5px] text-zinc-500">Opening the lecture…</p>
}

/** What is known of a player that has just been opened. */
const NEW_PLAYER = { cued: false, settled: false, loose: false, tries: 0, askedAt: 0, started: false, rate: 1, stalled: 0, heard: false }

/** What one lecture hands to the next: `play` starts the lecture that opens, `over` is the one that ended by itself. */
interface Flow { play?: string; over?: { res: Resource; video: PlaylistVideo } }

interface PlayerInfo { videoData?: { video_id?: unknown; title?: unknown }; currentTime?: unknown; playerState?: unknown; duration?: unknown; playbackRate?: unknown; availablePlaybackRates?: unknown; playlistIndex?: unknown }

const WAY = 'mt-2 inline-flex min-h-8 items-center text-[13px] font-semibold text-accent-400 hover:underline max-md:min-h-11'

function Way({ title, text, children }: { title: string; text: string; children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-zinc-800 p-3">
      <h3 className="text-[13.5px] font-medium text-zinc-100">{title}</h3>
      <p className="text-[12.5px] text-zinc-400">{text}</p>
      {children}
    </div>
  )
}

function Lecture({ res, video, search, queue, flow }: { res: Resource; video: PlaylistVideo; search: string; queue?: CfLecture[]; flow: React.RefObject<Flow> }) {
  const data = useAppData()
  const subjects = useSubjects()
  const layout = useLayout()
  const [params, setParams] = useSearchParams()
  const k = lectureKey(res.id, video.id)
  const state = data.classroom[k]
  const videos = res.videos ?? []
  const idx = videos.findIndex((v) => v.id === video.id)
  const prev = videos[idx - 1]
  const self = lectureId({ resId: res.id, videoId: video.id })
  const following = queue ? nextLeft(queue, self) : undefined
  const next = queue ? following && { res: following.resId, id: following.videoId } : videos[idx + 1] && { res: res.id, id: videos[idx + 1].id }
  const { num, name } = lectureName(video.title)
  const open = (vid: string, rid = res.id) => setParams((p) => { p.set('r', rid); p.set('v', vid); p.delete('t'); return p })
  // The lecture that has just ended: this one, or the one before it when YouTube moved on by itself. Never ticked unasked.
  const [over, setOver] = useState(flow.current.over)
  useEffect(() => { flow.current.over = undefined }, [])
  const ended = () => { setRunning(false); setOver({ res, video }) }
  const playNext = () => {
    if (!next) return
    flow.current.play = lectureId({ resId: next.res, videoId: next.id })
    open(next.id, next.res)
  }

  // Where it plays: one YouTube video, a place in a YouTube playlist, or a course page.
  const ytId = video.paid ? undefined : youTubeId(video.url)
  const list = video.paid || ytId ? undefined : video.list
  const index = video.index ?? 0
  // Your own file for this lecture plays here instead, once it is open.
  const mine = useLectureFile(res.id, video.id)
  const local = !!mine.url
  const vid = useRef<HTMLVideoElement>(null)
  const loaded = useRef(false)
  const [fileError, setFileError] = useState(false)
  const blocked = local || video.paid ? undefined : video.blocked
  const embed = !local && canEmbedVideos() && !!(ytId || list) && !blocked
  const site = /udemy/.test(video.url ?? '') ? 'Udemy' : 'Neso'

  // The lecture clock: seconds into the lecture, running while you watch.
  // A note's link opens the lecture at its moment (`t`); otherwise at your place.
  const asked = /^\d+$/.test(params.get('t') ?? '')
  // A lecture you had finished opens at the start, not in its last seconds.
  const wasAt = state?.posSec ?? 0
  const finished = !asked && !!video.sec && !video.approx && wasAt >= video.sec * 0.97
  const at = asked ? Number(params.get('t')) : finished ? 0 : wasAt
  const [stopped, setStopped] = useState(finished ? wasAt : 0)
  const [pos, setPos] = useState(at)
  const [running, setRunning] = useState(false)
  const posRef = useRef(pos)
  posRef.current = pos
  const [start, setStart] = useState(at)

  // Speed, remembered per course, held to what the player offers.
  const [rates, setRates] = useState<number[] | null>(null)
  const speeds = local || !video.paid // a lecture on a paid site plays there, at that site's speeds
  const offered = rates?.length ? Math.max(...rates) : YOUTUBE_MAX // by YouTube's own player
  // The CourseFlow Speed extension, once it answers from inside the player.
  const [ext, setExt] = useState<ExtensionState | null>(null)
  const extRef = useRef(ext)
  extRef.current = ext
  // It answered, but will do nothing here (this address is not on its list, or it is off); or it is an older one.
  const [refused, setRefused] = useState<ExtensionState['refused']>()
  const [oldExt, setOldExt] = useState(false)
  // Watching on YouTube itself in another tab, with the lecture clock keeping your place here.
  const [away, setAway] = useState(false)
  const awayRef = useRef(away)
  awayRef.current = away
  /** Until when a last "playing" from the player that was just told to stop is not taken as playing here again. */
  const leaving = useRef(0)
  const max = local ? FASTEST : video.paid ? 1 : embed && !away ? (ext ? FASTEST : offered) : data.prefs.youtubePremium ? FASTEST : YOUTUBE_MAX
  // A planned course has one speed, for the player and the plan.
  const wanted = data.prefs.classroomSpeed?.[res.id] ?? res.speed ?? 1
  const speed = speeds ? Math.min(wanted, max) : 1
  const speedRef = useRef(speed)
  speedRef.current = speed

  // The embedded player, once it reports: then the clock and the controls follow it.
  const frame = useRef<HTMLIFrameElement>(null)
  const box = useRef<HTMLDivElement>(null)
  const [live, setLive] = useState(false)
  const [length, setLength] = useState(0)
  const player = useRef({ ...NEW_PLAYER })
  // What stops YouTube from playing it here, and whether it plays another video of the playlist than the one asked for.
  const [trouble, setTrouble] = useState<Trouble>()
  const [wrongVideo, setWrongVideo] = useState<{ place?: number; title?: string }>()
  const send = (func: string, args: unknown[] = []) => frame.current?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args, id: 1, channel: 'widget' }), '*')
  /** Asks the player for a speed: YouTube itself up to what it offers, the extension above that. */
  const askFor = (s: number) => {
    const fast = !!extRef.current && s > offered
    if (extRef.current) frame.current?.contentWindow?.postMessage(toExtension(fast ? s : null), '*')
    if (!fast) send('setPlaybackRate', [s])
  }
  const chooseSpeed = (s: number) => {
    setPrefs({ classroomSpeed: { ...data.prefs.classroomSpeed, [res.id]: s } })
    planSpeed(res.id, s)
    setWays(false)
    if (live && !local && !away) askFor(s)
  }
  // Faster than this player goes: the ways to get there.
  const [ways, setWays] = useState(false)
  const [picking, setPicking] = useState(false)
  useEffect(() => {
    if (!picking) return
    const shut = (e: Event) => { if (!(e.target as HTMLElement).closest?.('[data-speed], [aria-label=Speed]')) setPicking(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setPicking(false) }
    document.addEventListener('pointerdown', shut)
    document.addEventListener('keydown', esc)
    return () => { document.removeEventListener('pointerdown', shut); document.removeEventListener('keydown', esc) }
  }, [picking])
  const [files, setFiles] = useState(false)
  // Adding CourseFlow Speed without leaving the lecture; the player is then opened afresh, since it only reaches new ones.
  const [adding, setAdding] = useState(false)
  const [fresh, setFresh] = useState(0)
  const reopen = () => {
    setAdding(false)
    setWays(false)
    setStart(posRef.current)
    player.current = { ...NEW_PLAYER }
    setTrouble(undefined)
    setWrongVideo(undefined)
    setLive(false)
    setRunning(false)
    setFresh((n) => n + 1)
  }
  // How fast the video really moves, whatever set its speed.
  const meter = useRef(new SpeedMeter())
  const [real, setReal] = useState<number>()
  const [knownId, setKnownId] = useState<string>()
  const onInfo = useRef((_: PlayerInfo) => {})
  const nearEnd = (at = posRef.current, end = length || video.sec) => !end || at >= end - Math.max(15, end * 0.03)
  const cue = () => {
    player.current.cued = true
    player.current.askedAt = Date.now()
    send('cuePlaylist', [{ listType: 'playlist', list, index, startSeconds: start }])
  }
  const onReady = useRef(() => {})
  onReady.current = () => { if (list && !player.current.settled) cue() }
  onInfo.current = (info) => {
    const p = player.current
    if (awayRef.current) {
      if (info.playerState !== 1) { if (typeof info.playerState === 'number') leaving.current = 0; return }
      if (Date.now() < leaving.current) return
      setAway(false) // played here again
    }
    setLive(true)
    if (typeof info.videoData?.video_id === 'string' && /^[\w-]{11}$/.test(info.videoData.video_id)) setKnownId(info.videoData.video_id)
    if (Array.isArray(info.availablePlaybackRates)) setRates(info.availablePlaybackRates.filter((x): x is number => typeof x === 'number'))
    if (list && !p.cued) {
      // A playlist address cannot name a place in it, so the player is asked for it once it answers (and again when ready).
      cue()
      return
    }
    if (list && typeof info.playlistIndex === 'number') {
      if (info.playlistIndex === index) { p.settled = true; p.loose = false; setWrongVideo(undefined) }
      else if (p.settled) {
        // The player moved on by itself (or from its own menu): show that lecture. Nothing is ticked.
        const to = videos.find((v) => v.list === list && v.index === info.playlistIndex)
        if (to) {
          p.settled = false
          if (!video.done && nearEnd()) flow.current.over = { res, video }
          open(to.id)
        }
        return
      }
    }
    if (list && !p.settled && !p.loose) {
      if (info.playerState !== 1 || Date.now() - p.askedAt < PLACE_MS) return
      // It plays without being at the place asked for. Asked once more; after that the clock follows what plays.
      const place = typeof info.playlistIndex === 'number' ? info.playlistIndex : undefined
      if (place !== undefined && !p.tries) { p.tries = 1; cue(); send('playVideo'); return }
      p.loose = true
      if (place !== undefined) setWrongVideo({ place, title: typeof info.videoData?.title === 'string' ? info.videoData.title : undefined })
    }
    if (flow.current.play === self) {
      // Asked for with "play next": it starts by itself, once.
      flow.current.play = undefined
      send('playVideo')
    }
    const playing = info.playerState === 1
    if (playing) setTrouble(undefined)
    const stalled = info.playerState === 3 && p.started
    if (stalled) p.stalled = Date.now()
    if (info.playerState === 0 && p.started && !over && nearEnd(typeof info.currentTime === 'number' ? info.currentTime : undefined, typeof info.duration === 'number' && info.duration > 0 ? info.duration : undefined)) ended()
    else if (playing && over?.video.id === video.id && over.res.id === res.id) setOver(undefined)
    if (typeof info.playerState === 'number') setRunning(playing || stalled) // stopping to load is not a pause
    if (playing && !p.started) {
      p.started = true
      if (speedRef.current !== (typeof info.playbackRate === 'number' ? info.playbackRate : 1)) askFor(speedRef.current)
    } else if (p.started && typeof info.playbackRate === 'number' && info.playbackRate !== p.rate && info.playbackRate !== speedRef.current
      && info.playbackRate <= offered && speedRef.current <= offered) {
      // Changed in YouTube's own menu. A speed above what YouTube offers came from elsewhere: it is shown, never pulled back.
      // While the extension holds a faster one, what YouTube reports (an advert at 1x) is not a choice of yours.
      chooseSpeed(info.playbackRate)
    }
    if (typeof info.playbackRate === 'number') p.rate = info.playbackRate
    // Before it has played, the player reports 0, which would forget your place.
    if (p.started && typeof info.currentTime === 'number') setPos(Math.floor(info.currentTime))
    if (playing && typeof info.currentTime === 'number') meter.current.add(info.currentTime, performance.now())
    else if (typeof info.playerState === 'number' && !playing && !stalled) meter.current.stop()
    setReal(meter.current.speed)
    if (typeof info.duration === 'number' && info.duration > 0) setLength(info.duration)
  }
  const heard = useRef(0)
  const refusedAt = useRef(0)
  /** The extension has just answered: bring the video to the speed chosen for this course. */
  const applyWanted = useRef(() => {})
  /** YouTube says it cannot play this one. */
  const onError = useRef((_: number) => {})
  onError.current = (code) => { setTrouble(playerTrouble(code)); setRunning(false) }
  applyWanted.current = () => { const s = Math.min(wanted, FASTEST); if (s > offered) askFor(s) }
  useEffect(() => {
    if (!embed) return
    const on = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow || !/^https:\/\/www\.youtube(-nocookie)?\.com$/.test(e.origin)) return
      const answer = fromExtension(e.data)
      if (answer) {
        if (answer.refused) {
          // Beside an older copy that still works, the one that works counts.
          if (extRef.current && Date.now() - heard.current < 4000) return
          refusedAt.current = Date.now()
          extRef.current = null
          setExt(null)
          setRefused(answer.refused)
          return
        }
        heard.current = Date.now()
        setOldExt(oldExtension(answer.version))
        setRefused(undefined)
        const first = !extRef.current
        extRef.current = answer
        setExt(answer)
        if (first && player.current.started) applyWanted.current()
        return
      }
      let d: { event?: string; info?: PlayerInfo } | undefined
      try { d = typeof e.data === 'string' ? JSON.parse(e.data) : e.data } catch { return }
      if (!player.current.heard && d?.event) {
        // Its first words. It passes on its errors only once it is asked to.
        player.current.heard = true
        for (const what of ['onReady', 'onError']) send('addEventListener', [what])
      }
      const code = errorCode(d)
      if (code !== undefined) onError.current(code)
      else if (d?.event === 'onReady') onReady.current()
      else if ((d?.event === 'infoDelivery' || d?.event === 'initialDelivery') && d.info) onInfo.current(d.info)
    }
    window.addEventListener('message', on)
    const ping = window.setInterval(() => {
      const w = frame.current?.contentWindow
      w?.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), '*')
      // Tells the extension which speed is wanted, and finds out whether it is (still) there.
      w?.postMessage(toExtension(extRef.current && !awayRef.current && speedRef.current > YOUTUBE_MAX ? speedRef.current : null), '*')
      if (Date.now() - heard.current > 5000) { if (extRef.current) setExt(null); setOldExt(false) }
      if (Date.now() - refusedAt.current > 5000) setRefused(undefined)
    }, 1500)
    return () => { window.removeEventListener('message', on); window.clearInterval(ping) }
  }, [embed])
  // A player that never answers is not left as an unexplained black box.
  useEffect(() => {
    if (!embed || away) return
    const id = window.setTimeout(() => { if (!player.current.heard) setTrouble(silentPlayer(navigator.onLine)) }, SILENT_MS)
    return () => window.clearTimeout(id)
  }, [embed, away, fresh])
  useEffect(() => { if (live) setTrouble((t) => (t?.title === silentPlayer(true).title || t?.title === silentPlayer(false).title ? undefined : t)) }, [live])
  useEffect(() => {
    if (!running || (live && !away) || local) return
    const t0 = Date.now() - (posRef.current * 1000) / speed
    // A clock beside a video that plays elsewhere stops at the lecture's length.
    const end = video.approx ? 0 : video.sec
    const id = window.setInterval(() => {
      const at = Math.floor(((Date.now() - t0) * speed) / 1000)
      if (end && at >= end && posRef.current < end) { setPos(end); posRef.current = end; ended() }
      else setPos(at)
    }, 250)
    return () => window.clearInterval(id)
  }, [running, live, away, local, speed])
  useEffect(() => {
    loaded.current = false
    setFileError(false)
    setRunning(false)
    if (local) setLive(false)
  }, [mine.url])
  useEffect(() => { if (vid.current) vid.current.defaultPlaybackRate = vid.current.playbackRate = speed }, [speed, mine.url])
  // The minutes it plays are study time, and show that you are here.
  const watched = useRef(0)
  useEffect(() => {
    if (!running) return
    const log = () => {
      const now = Date.now()
      watched.current += Math.min(90_000, now - from) // a computer that slept was not playing
      from = now
      noteActivity(now)
      const minutes = Math.floor(watched.current / 60_000)
      if (minutes < 1) return
      watched.current -= minutes * 60_000
      logWatching({ resId: res.id, videoId: video.id, subjectId: res.subjectId || undefined, label: lectureTitle(name) }, minutes)
    }
    let from = Date.now()
    const id = window.setInterval(log, 30_000)
    return () => { window.clearInterval(id); log() }
  }, [running])
  // YouTube's frame takes the keyboard when it is clicked. It is given back, so B, N and the arrows go on working.
  useEffect(() => {
    if (!embed) return
    let t = 0
    const on = () => { t = window.setTimeout(() => { if (document.activeElement === frame.current && !document.fullscreenElement) { frame.current?.blur(); window.focus() } }, 200) }
    window.addEventListener('blur', on)
    return () => { window.removeEventListener('blur', on); window.clearTimeout(t) }
  }, [embed])
  // Scrolled away from: the video goes on in the corner, or under the top bar on a phone.
  const spot = useRef<HTMLDivElement>(null)
  const [small, setSmall] = useState(false)
  const [closed, setClosed] = useState(false)
  const plays = embed || local
  const begun = running || (plays && small)
  useEffect(() => {
    const el = spot.current
    if (!el || !plays || !begun || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(([e]) => {
      const gone = e.intersectionRatio < 0.35 && e.boundingClientRect.top < 0
      setSmall(gone)
      if (!gone) setClosed(false)
    }, { rootMargin: '-56px 0px 0px 0px', threshold: [0, 0.35, 0.6] })
    io.observe(el)
    return () => io.disconnect()
  }, [plays, begun])
  const mini = small && !closed && plays
  // While a lecture plays, nothing else on the page moves.
  useEffect(() => {
    document.documentElement.toggleAttribute('data-watching', running)
    return () => document.documentElement.removeAttribute('data-watching')
  }, [running])
  // Save your place every few seconds while the clock runs, and when it stops or you leave.
  const saved = useRef(state?.posSec ?? 0)
  const save = () => {
    if (posRef.current === saved.current) return
    saved.current = posRef.current
    setLecturePosition(res.id, video.id, posRef.current)
  }
  useEffect(() => {
    if (!running) return
    const id = window.setInterval(save, 5000)
    return () => { window.clearInterval(id); save() }
  }, [running])
  useEffect(() => () => save(), [])
  const seek = (s: number) => {
    const end = local && length ? Math.floor(length) : video.sec && !video.approx ? video.sec : Number.MAX_SAFE_INTEGER
    const v = Math.max(0, Math.min(end, Math.round(s)))
    if (vid.current) vid.current.currentTime = v
    else if (live && !away) { player.current.started = true; send('seekTo', [v, true]) }
    setPos(v)
    posRef.current = v
    save()
  }
  const toggle = () => {
    const el = vid.current
    if (el) return void (el.paused ? el.play().catch(() => setFileError(true)) : el.pause())
    if (live && !away && !trouble) return send(running ? 'pauseVideo' : 'playVideo')
    if (trouble && embed && !away) { awayRef.current = true; setAway(true) } // it cannot play here, so this is the clock
    setRunning(!running)
  }
  const fullScreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void box.current?.requestFullscreen?.()
  }

  const [tab, setTab] = useState<Tab>('notes')
  const noteInput = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (e.metaKey || e.ctrlKey || e.altKey || t?.closest?.('[role=tablist]') && /^Arrow/.test(e.key) || (t && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName))) || document.querySelector('dialog[open]')) return
      const key = e.key
      if (key === ' ') {
        if (t && ['BUTTON', 'A', 'SUMMARY'].includes(t.tagName)) return // Space presses what is focused
        e.preventDefault(); toggle()
      }
      else if (key === 'ArrowRight' || key === 'ArrowLeft') { e.preventDefault(); seek(posRef.current + (key === 'ArrowRight' ? 10 : -10)) }
      else if (key === '>' || key === '<') { e.preventDefault(); if (speeds) chooseSpeed(speedStep(speed, key === '>' ? 1 : -1, max)) }
      else if (key === 'f' || key === 'F') { e.preventDefault(); fullScreen() }
      else if (key === 'n' || key === 'N') { e.preventDefault(); setTab('notes'); requestAnimationFrame(() => noteInput.current?.focus()) }
      else if (key === 'b' || key === 'B') { e.preventDefault(); addLectureBookmark(res.id, video.id, posRef.current) }
      else if (key === 'k' || key === 'K') { e.preventDefault(); toggle() }
    }
    window.addEventListener('keydown', on)
    return () => window.removeEventListener('keydown', on)
  })

  const unit = useMemo(() => {
    const units = data.syllabi[res.subjectId]?.units ?? []
    const tid = video.topicIds?.[0]
    for (const u of units) {
      const t = tid ? u.topics.find((x) => x.id === tid) : undefined
      if (t || u.id === video.unitId) return { u, t }
    }
    return undefined
  }, [data.syllabi, res.subjectId, video.topicIds, video.unitId])
  const subject = subjects.find((s) => s.id === res.subjectId)
  const subjectName = subject?.short || subject?.name || ''

  const watchId = ytId ?? knownId
  const ytLink = watchId ? `https://www.youtube.com/watch?v=${watchId}${list ? `&list=${list}` : ''}${pos ? `&t=${pos}s` : ''}` : video.paid ? undefined : video.url
  /** Over to YouTube: this player stops, and the clock runs at the speed watched there. */
  const goYouTube = (premium: boolean) => {
    if (live) send('pauseVideo')
    if (extRef.current) frame.current?.contentWindow?.postMessage(toExtension(null), '*')
    if (premium) setPrefs({ youtubePremium: true })
    setWays(false)
    // Known at once: the player's answer to being paused can arrive before this page is drawn again.
    if (embed) { awayRef.current = true; leaving.current = Date.now() + 1500; setAway(true) }
    setRunning(true)
  }
  const overHere = !!over && over.video.id === video.id && over.res.id === res.id
  /** This lecture's own player address, for the speed test. A place in a playlist is only known once it has played. */
  const testSrc = watchId ? embedUrl(watchId) : undefined
  const showing = local || away || !live ? speed : (real ?? speed)
  const total = local && length ? Math.round(length) : video.approx ? 0 : video.sec
  const notes = state?.notes ?? []
  const marks = state?.bookmarks ?? []
  const checks = state?.checkpoints ?? []
  const wrongLength = lengthDiffers(video.sec, length, video.approx)
  const listPage = `/classroom?r=${encodeURIComponent(res.id)}&at=${encodeURIComponent(video.id)}${search ? `&q=${encodeURIComponent(search)}` : ''}`

  return (
    <div className={`grid gap-5 ${layout.focus ? '' : 'xl:grid-cols-[minmax(0,1fr)_300px]'}`}>
      <div className="min-w-0 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link to={listPage} className="inline-flex min-w-0 items-center gap-1 text-[13px] text-accent-300 hover:underline max-md:h-11">
            <ChevronLeft size={15} className="shrink-0" aria-hidden /> <span className="truncate">Back to the lecture list</span>
          </Link>
          <Button size="sm" variant="ghost" icon={<Maximize2 size={14} />} onClick={() => layout.setFocus(!layout.focus)}>{layout.focus ? 'Leave focus' : 'Focus'}</Button>
        </div>
        <div>
          <h1 className="font-[family-name:var(--font-display)] text-[24px] leading-tight break-words text-zinc-50">{num ? <span className="text-zinc-500">Lect {num} </span> : null}{name}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-zinc-400">
            {queue && <span className="text-accent-300">Today</span>}
            <span>{res.title}{video.section && video.section !== 'All lectures' ? `, ${video.section}` : ''}</span>
            <span className="num">{atSpeed(video.sec, speed, video.approx)}</span>
            {video.paid && <PaidTag />}
          </p>
          {(subjectName || unit) && (
            <p className="mt-0.5 flex flex-wrap items-center gap-x-3 text-[13px]">
              {subjectName && <Link to={`/subjects/${res.subjectId}`} className="text-accent-300 hover:underline">{subjectName}{unit ? `, ${unit.u.label}` : ''}</Link>}
              {unit?.t && <Link to={`/topics/${unit.t.id}`} className="text-accent-300 hover:underline">{unit.t.number ? `${unit.t.number} ` : ''}{topicName(unit.t)}</Link>}
            </p>
          )}
        </div>

        <section data-stage={`lecture:${self}`} className="overflow-hidden rounded-2xl border border-zinc-800 bg-second" aria-label="Lecture player">
          <div ref={spot} className={plays ? 'aspect-video' : ''}>
          <div ref={box} className={mini ? 'fixed inset-x-0 top-16 z-30 aspect-video bg-black shadow-[0_18px_40px_#000] sm:inset-x-auto sm:top-auto sm:right-5 sm:bottom-5 sm:w-[340px] sm:overflow-hidden sm:rounded-xl' : 'h-full bg-black'}>
            {mini && (
              <span className="absolute -top-0 right-0 z-10 hidden gap-1 p-1.5 sm:flex">
                <button type="button" onClick={() => spot.current?.scrollIntoView({ block: 'center' })} className="h-8 rounded-md bg-black/75 px-2.5 text-[12.5px] text-zinc-100 hover:bg-black">Back to the video</button>
                <button type="button" aria-label="Close the small video" onClick={() => { if (running) toggle(); setClosed(true) }} className="flex h-8 w-8 items-center justify-center rounded-md bg-black/75 text-zinc-100 hover:bg-black"><X size={15} /></button>
              </span>
            )}
            {local ? (
              <video
                ref={vid}
                src={mine.url}
                playsInline
                preload="metadata"
                aria-label={`Lecture video: ${name}`}
                className="aspect-video max-h-full w-full bg-black"
                onClick={toggle}
                onError={() => setFileError(true)}
                onLoadedMetadata={(e) => {
                  const el = e.currentTarget
                  loaded.current = true
                  el.preservesPitch = true
                  el.playbackRate = speedRef.current
                  if (Number.isFinite(el.duration)) setLength(el.duration)
                  if (posRef.current && posRef.current < el.duration - 2) el.currentTime = posRef.current
                  if (flow.current.play === self) { flow.current.play = undefined; void el.play().catch(() => {}) }
                }}
                onEnded={ended}
                onPlay={() => { setRunning(true); setOver(undefined) }}
                onPause={() => setRunning(false)}
                onTimeUpdate={(e) => setPos(Math.floor(e.currentTarget.currentTime))}
                onRateChange={(e) => {
                  // Changed from the picture-in-picture window or the browser's own menu.
                  const r = e.currentTarget.playbackRate
                  if (loaded.current && r !== speedRef.current && SPEEDS.includes(r)) chooseSpeed(r)
                }}
              />
            ) : embed ? (
              <div className="aspect-video h-full w-full">
                <iframe
                  key={fresh}
                  ref={frame}
                  src={list
                    ? `https://www.youtube-nocookie.com/embed/videoseries?list=${list}&rel=0&modestbranding=1&playsinline=1&enablejsapi=1&origin=${encodeURIComponent(location.origin)}`
                    : `${embedUrl(ytId!)}&start=${start}&enablejsapi=1&origin=${encodeURIComponent(location.origin)}`}
                  title={`Lecture video: ${name}`}
                  className="h-full w-full border-0"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
                  allowFullScreen
                  referrerPolicy="strict-origin-when-cross-origin"
                />
              </div>
            ) : video.paid ? (
              <div className="flex aspect-[16/7] min-h-44 w-full flex-col items-center justify-center gap-3 bg-second px-4 text-center">
                <p className="max-w-md text-[13.5px] text-zinc-300">This lecture is sold by {site === 'Neso' ? 'Neso Academy' : site}. Your notes, homework and tick for it stay here. The clock below is not the video: run it while you watch there, so your notes line up.</p>
                <a href={video.url} target="_blank" rel="noopener noreferrer" className="inline-flex h-10 items-center gap-2 rounded-full bg-accent-600 px-4 text-[13.5px] font-medium text-zinc-100 hover:bg-accent-700">
                  Open {site} <ExternalLink size={14} aria-hidden />
                </a>
              </div>
            ) : (
              <div className="flex aspect-[16/7] min-h-44 w-full flex-col items-center justify-center gap-3 bg-second px-4 text-center">
                {ytLink ? (
                  <a
                    href={ytLink}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() => setRunning(true)}
                    aria-label={ytId && pos ? `Watch on YouTube from ${fmtClock(pos)}` : 'Watch on YouTube'}
                    className="flex h-[76px] w-[76px] items-center justify-center rounded-full border border-accent-500 bg-accent-600 text-zinc-100 transition-colors duration-150 hover:bg-accent-700"
                  >
                    <Play size={30} className="translate-x-0.5" fill="currentColor" />
                  </a>
                ) : (
                  <span className="flex h-[76px] w-[76px] items-center justify-center rounded-full border border-zinc-700 text-zinc-500"><Play size={30} /></span>
                )}
                <p className="text-[13px] text-zinc-300">
                  {!ytLink ? 'This lecture has no link yet.' : list ? `Opens the playlist on YouTube: play video ${index + 1}.` : pos ? `Resume from ${fmtClock(pos)}` : 'Start from the beginning'}
                </p>
                {ytLink && <p className="max-w-md text-[12px] text-zinc-500">YouTube opens in a new tab and the lecture clock below starts, so your notes line up with the video.</p>}
              </div>
            )}
          </div>
          </div>

          <div className="space-y-2.5 px-4 pt-3 pb-4">
            {(trouble || blocked) && !away && (
              <PlayerTrouble trouble={blocked ? blockedTrouble(blocked) : trouble!} at={pos} link={embed ? ytLink : undefined}
                onYouTube={() => goYouTube(false)} onFile={() => setFiles(true)} onRetry={embed ? reopen : undefined} />
            )}
            {wrongVideo && !trouble && !away && (
              <PlayerTrouble trouble={{ title: `YouTube is playing ${wrongVideo.title ? `“${wrongVideo.title}”` : `video ${(wrongVideo.place ?? 0) + 1} of the playlist`}, not this lecture.`, help: 'Try again, or open the right one on YouTube.', retry: true }}
                at={pos} link={list ? `https://www.youtube.com/playlist?list=${list}` : ytLink} onYouTube={() => goYouTube(false)} onFile={() => setFiles(true)} onRetry={reopen} />
            )}
            {stopped > 0 && (
              <p className="flex flex-wrap items-center gap-x-3 text-[13px] text-zinc-300">You finished this one, so it starts from the beginning.
                <button type="button" className="min-h-8 text-accent-300 underline underline-offset-4 max-md:min-h-11" onClick={() => { seek(stopped); setStopped(0) }}>Go to where I stopped, {fmtClock(stopped)}</button>
              </p>
            )}
            <Timeline sec={local && length ? Math.round(length) : video.sec} pos={pos} notes={notes.map((n) => n.sec)} marks={marks.map((m) => m.sec)} checks={checks.map((c) => c.sec)} onSeek={seek} />
            <div className="flex flex-wrap items-center gap-2">
              <IconButton label={live || local ? (running ? 'Pause the lecture (Space)' : 'Play the lecture (Space)') : running ? 'Pause the lecture clock (Space)' : 'Start the lecture clock (Space)'} onClick={toggle} className="!text-zinc-100">
                {running ? <Pause size={17} /> : <Play size={17} />}
              </IconButton>
              <IconButton label="Back 10 seconds" size="sm" onClick={() => seek(pos - 10)}><RotateCcw size={15} /></IconButton>
              <IconButton label="Forward 10 seconds" size="sm" onClick={() => seek(pos + 10)}><RotateCw size={15} /></IconButton>
              <ClockInput pos={pos} total={local && length ? Math.round(length) : video.sec} onSet={seek} />
              <span className="ml-auto flex flex-wrap items-center gap-1.5">
                <IconButton label="Bookmark this moment (B)" size="sm" onClick={() => addLectureBookmark(res.id, video.id, pos)}><Bookmark size={15} /></IconButton>
                {local && document.pictureInPictureEnabled && (
                  <IconButton label="Picture in picture" size="sm" onClick={() => void vid.current?.requestPictureInPicture().catch(() => {})}><PictureInPicture2 size={15} /></IconButton>
                )}
                {(embed || local) && <IconButton label="Full screen (F)" size="sm" onClick={fullScreen}><Maximize size={15} /></IconButton>}
                {ytLink && embed && (
                  <a href={ytLink} target="_blank" rel="noreferrer" className="flex h-8 items-center gap-1.5 rounded-md px-2 text-[12.5px] text-zinc-400 hover:bg-white/[0.05] hover:text-zinc-100 max-md:h-11"><ExternalLink size={14} aria-hidden /> YouTube</a>
                )}
                {next && <Button size="sm" icon={<SkipForward size={14} />} className="max-sm:hidden" onClick={() => open(next.id, next.res)}>Next lecture</Button>}
              </span>
            </div>
            {speeds && (
              <div>
                <div className="relative w-fit">
                  <button type="button" aria-haspopup="true" aria-expanded={picking} data-speed onClick={() => setPicking(!picking)}
                    className="num flex h-9 items-center gap-1.5 rounded-lg bg-[#26201d] px-3 text-[13px] text-zinc-100 shadow-[inset_0_1px_0_rgb(255_232_206/0.12)] hover:bg-[#302825] max-md:h-11">
                    {speed}x speed <ChevronDown size={14} aria-hidden className={`text-zinc-400 transition-transform ${picking ? 'rotate-180' : ''}`} />
                  </button>
                  {picking && (
                    <div role="group" aria-label="Speed" className="absolute bottom-full left-0 z-20 mb-2 grid w-[280px] grid-cols-4 gap-1 rounded-xl bg-[#1c1715] p-2 shadow-[inset_0_1px_0_rgb(255_232_206/0.12),0_20px_50px_#000]">
                      {SPEEDS.map((s) => (
                        <button key={s} type="button" aria-pressed={s === speed} title={s > max ? 'Faster than YouTube allows here: see how' : undefined}
                          onClick={() => {
                            setPicking(false)
                            if (s <= max) return chooseSpeed(s)
                            // Remembered, so it applies as soon as one of the ways is there. Until then, as fast as it goes.
                            setPrefs({ classroomSpeed: { ...data.prefs.classroomSpeed, [res.id]: s } })
                            if (live && !local && !away) askFor(max)
                            setWays(true)
                          }}
                          className={`num h-9 rounded-md text-[13px] max-md:h-11 ${s === speed ? 'bg-accent-600 font-medium text-zinc-50' : s > max ? 'text-zinc-500 hover:bg-white/[0.06] hover:text-zinc-200' : 'text-zinc-200 hover:bg-white/[0.07]'}`}>
                          {s}x
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                {running && (
                  <p role="status" className="mt-2 flex flex-wrap justify-between gap-x-4 text-[12.5px] text-zinc-400">
                    <span className="text-zinc-200">{away ? `Watching on YouTube, clock at ${speedText(showing)}` : speedStatus({ speed: showing, wanted: speed, advert: ext?.ad, stuck: ext?.stuck && speed > offered, loading: live && Date.now() - player.current.stalled < LOADING_MS })}</span>
                    {total > pos && <span className="num">{lengthText((total - pos) / showing)} left at {speedText(showing)}</span>}
                  </p>
                )}
                {oldExt && !ways && (
                  <p className="mt-2 text-[12.5px] text-zinc-400">You have an older CourseFlow Speed.{' '}
                    <button type="button" className="min-h-8 text-accent-300 underline underline-offset-4 max-md:min-h-11" onClick={() => setAdding(true)}>Update it</button>
                  </p>
                )}
                {ways && refused && (
                  <section aria-label="Allow this site" className="mt-3 rounded-xl border border-zinc-800 bg-zinc-950 p-3">
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="text-[13.5px] font-medium text-zinc-100">{refused === 'off' ? 'CourseFlow Speed is switched off' : 'CourseFlow Speed does not know this address yet'}</h3>
                      <IconButton label="Close" size="sm" onClick={() => setWays(false)}><X size={14} /></IconButton>
                    </div>
                    <AllowSite refused={refused} />
                  </section>
                )}
                {ways && !refused && (
                  <section aria-label="Faster than YouTube allows" className="mt-3 rounded-xl border border-zinc-800 bg-zinc-950 p-3">
                    <div className="flex items-start justify-between gap-3">
                      <p className="text-[13px] text-zinc-300">YouTube stops at {offered}x on other sites. To go faster:</p>
                      <IconButton label="Close" size="sm" onClick={() => setWays(false)}><X size={14} /></IconButton>
                    </div>
                    <div className="mt-2 grid gap-2.5 sm:grid-cols-3">
                      {embed && (
                        <Way title="CourseFlow Speed" text="Added to your browser once. Plays here, up to 4x.">
                          <button type="button" onClick={() => { if (live && running) send('pauseVideo'); setAdding(true) }} className={WAY}>Add it</button>
                        </Way>
                      )}
                      <Way title="YouTube Premium" text="Up to 4x on YouTube, and your clock here follows.">
                        <a href={ytLink} target="_blank" rel="noreferrer" onClick={() => goYouTube(true)} className={WAY}>{pos ? `Open at ${fmtClock(pos)}` : 'Open YouTube'}</a>
                      </Way>
                      <Way title="Your own file" text="Plays here, up to 4x.">
                        <button type="button" onClick={() => setFiles(true)} className={WAY}>Use my files</button>
                      </Way>
                    </div>
                  </section>
                )}
                {away && <Button size="sm" className="mt-2" onClick={() => { setAway(false); setRunning(false) }}>Back to this player</Button>}
              </div>
            )}
            {local && <p className="truncate text-[12px] text-zinc-500">Playing your file: {mine.path}</p>}
          </div>
        </section>

        {over && (!overHere || !video.done || next) && (
          <LectureOver over={overHere ? { res, video } : over} here={overHere} hasNext={!!next} onNext={playNext} onClose={() => setOver(undefined)} />
        )}
        {queue && !firstLeft(queue) && (
          <section role="status" aria-label="Today's list" className="rise flex flex-wrap items-center gap-3 rounded-xl border border-sprout-600/60 bg-sprout-500/10 px-4 py-3">
            <p className="flex-1 text-[14px] text-zinc-100">Today’s lectures are all watched.</p>
            <ButtonLink size="sm" to="/">Back to the Dashboard</ButtonLink>
          </section>
        )}
        <Dialog open={adding} onClose={() => setAdding(false)} title="Add CourseFlow Speed" size="lg">
          <div className="space-y-3 pb-1 text-[13.5px] text-zinc-300">
            <p className="max-w-2xl text-zinc-400">Browsers only let an extension speed up YouTube’s player. This one is part of CourseFlow and works only here.</p>
            <SpeedInstall onWorks={reopen} update={oldExt} lecture={testSrc} />
          </div>
        </Dialog>
        {files && <MyFilesDialog res={res} open onClose={() => setFiles(false)} />}
        {mine.path && !local && <ReopenFiles courseId={res.id} path={mine.path} />}
        {fileError && (
          <p role="alert" className="rounded-lg border border-marigold-400/40 bg-marigold-400/10 px-3 py-2 text-[13px] text-zinc-200">
            This browser could not play that file. MP4 (H.264) and WebM play everywhere.
          </p>
        )}
        {wrongLength && (
          <p role="alert" className="rounded-lg border border-marigold-400/40 bg-marigold-400/10 px-3 py-2 text-[13px] text-zinc-200">
            This video runs {lengthText(length)}; the lecture should be {lengthText(video.sec)}. Check you are on the right video before ticking it.
          </p>
        )}
        {!layout.focus && <RecallCard resId={res.id} videoId={video.id} pos={pos} checks={checks} />}

        <div className="flex flex-wrap items-center gap-1.5 max-sm:hidden">
          {prev && <Button size="sm" variant="ghost" icon={<ChevronLeft size={15} />} onClick={() => open(prev.id)}>Previous</Button>}
          {/* While the card above asks about this lecture, its own buttons do this. */}
          {!(overHere && !video.done) && <Button size="sm" icon={<Check size={14} />} aria-pressed={video.done} onClick={(e) => { if (!video.done) tickBurst(e.currentTarget.getBoundingClientRect()); toggleWatched(res.id, video, !video.done) }} className={video.done ? '!border-sprout-500/60 !text-sprout-300' : ''}>
            {video.done ? 'Watched' : 'Mark watched'}
          </Button>}
        </div>

        <div>
          <Tabs<Tab> label="About this lecture" value={tab} onChange={setTab} tabs={[
            { value: 'notes', label: 'Notes', count: notes.length },
            { value: 'homework', label: 'Homework' },
            { value: 'recall', label: 'Recall questions', count: checks.length },
            { value: 'bookmarks', label: 'Bookmarks', count: marks.length },
          ]} />
          <div className="pt-3">
            {tab === 'notes' && <NotesTab resId={res.id} videoId={video.id} pos={pos} notes={notes} onSeek={seek} inputRef={noteInput} />}
            {tab === 'homework' && <LectureMaterial key={`${res.id}:${video.id}`} resId={res.id} video={video} />}
            {tab === 'recall' && <RecallTab resId={res.id} videoId={video.id} pos={pos} checks={checks} onSeek={seek} />}
            {tab === 'bookmarks' && <BookmarksTab resId={res.id} videoId={video.id} pos={pos} marks={marks} onSeek={seek} />}
          </div>
        </div>
      </div>

      {!layout.focus && (
        <aside className="min-w-0 space-y-4" aria-label="Course">
          <CourseProgress res={res} />
          <UpNext res={res} videos={videos} idx={idx} queue={queue} self={self} listPage={listPage} />
        </aside>
      )}
      <div className="h-16 sm:hidden" aria-hidden />
      <div role="group" aria-label="This lecture" className="fixed inset-x-0 bottom-[calc(57px+env(safe-area-inset-bottom))] z-20 flex gap-2 border-t border-zinc-800 bg-[#120f0d] px-3 py-2 sm:hidden">
        <button type="button" aria-pressed={video.done} onClick={() => toggleWatched(res.id, video, !video.done)} className={`h-11 flex-1 rounded-lg text-[14px] ${video.done ? 'text-ok' : 'bg-[#26201d] text-zinc-100'}`}>{video.done ? 'Watched' : 'Mark watched'}</button>
        <button type="button" onClick={() => { setTab('notes'); requestAnimationFrame(() => { noteInput.current?.focus(); noteInput.current?.scrollIntoView({ block: 'center' }) }) }} className="h-11 flex-1 rounded-lg bg-[#26201d] text-[14px] text-zinc-100">Note</button>
        {next && <button type="button" onClick={() => open(next.id, next.res)} className="h-11 flex-1 rounded-lg bg-[#26201d] text-[14px] text-zinc-100">Next</button>}
      </div>
      {layout.focus && <RecallCard resId={res.id} videoId={video.id} pos={pos} checks={checks} floating />}
    </div>
  )
}

/** What follows: the rest of today's list while playing it, else the next lectures of this playlist. */
function UpNext({ res, videos, idx, queue, self, listPage }: { res: Resource; videos: PlaylistVideo[]; idx: number; queue?: CfLecture[]; self: string; listPage: string }) {
  const rows = queue
    ? queue.map((l) => ({ key: lectureId(l), to: playToday(l), title: l.title, sec: l.sec, done: l.done, paid: !!l.paid }))
    : videos.slice(idx + 1, idx + 1 + UP_NEXT).map((v) => ({ key: v.id, to: lectureLink(res.id, v.id), title: v.title, sec: v.sec, done: v.done, paid: !!v.paid }))
  return (
    <section aria-label={queue ? 'Today' : 'Up next'} className="card overflow-hidden">
      <h2 className="flex items-baseline justify-between gap-2 px-4 pt-3 pb-1.5 text-[14px] font-medium text-zinc-100">
        {queue ? "Today's lectures" : 'Up next'}
        {queue && <span className="num text-[12.5px] font-normal text-zinc-400">{queue.filter((l) => l.done).length} of {queue.length}</span>}
      </h2>
      {rows.length ? (
        <ul className={queue ? 'max-h-[420px] overflow-y-auto' : ''}>
          {rows.map((v) => {
            const { num, name } = lectureName(v.title)
            const here = v.key === self
            return (
              <li key={v.key}>
                <Link to={v.to} aria-current={here ? 'true' : undefined} className={`flex items-start gap-2.5 px-4 py-2 text-[13px] hover:bg-white/[0.04] ${here ? 'bg-selected' : ''}`}>
                  {v.done ? <Check size={15} className="mt-0.5 shrink-0 text-sprout-400" aria-label="Watched" /> : <Play size={15} className="mt-0.5 shrink-0 text-zinc-600" aria-hidden />}
                  <span className={`min-w-0 flex-1 break-words ${v.done && !here ? 'text-zinc-500' : 'text-zinc-200'}`}>
                    {num && <span className="num text-zinc-500">Lect {num} </span>}{name}
                  </span>
                  {v.paid && <PaidTag />}
                  <span className={`num shrink-0 text-[12px] ${here ? 'text-zinc-300' : 'text-zinc-500'}`}>{lengthText(v.sec)}</span>
                </Link>
              </li>
            )
          })}
        </ul>
      ) : <p className="px-4 pb-2 text-[13px] text-zinc-500">This is the last lecture.</p>}
      <Link to={listPage} className="block border-t border-zinc-800 px-4 py-2.5 text-[13px] text-accent-300 hover:underline">All {videos.length} lectures <ChevronRight size={13} className="inline" aria-hidden /></Link>
    </section>
  )
}

/** Shown when a lecture has ended. Nothing is ticked until you press it. */
function LectureOver({ over, here, hasNext, onNext, onClose }: { over: { res: Resource; video: PlaylistVideo }; here: boolean; hasNext: boolean; onNext: () => void; onClose: () => void }) {
  const tick = () => { if (!over.video.done) toggleWatched(over.res.id, over.video, true); onClose() }
  return (
    <section role="status" aria-label="Lecture finished" className="rise flex flex-wrap items-center gap-x-4 gap-y-2.5 rounded-xl border border-selected-line bg-raised px-4 py-3">
      <p className="min-w-0 flex-1 basis-52 text-[13.5px] text-zinc-100">
        {here ? 'That was the end of the lecture.' : `You reached the end of ${lectureName(over.video.title).name}.`}
      </p>
      <div className="flex flex-wrap gap-2">
        {here && hasNext && <Button size="sm" variant="primary" icon={<SkipForward size={14} />} onClick={() => { tick(); onNext() }}>{over.video.done ? 'Play next' : 'Mark watched and play next'}</Button>}
        {!over.video.done && <Button size="sm" icon={<Check size={14} />} onClick={tick}>Mark watched</Button>}
        <Button size="sm" variant="ghost" onClick={onClose}>Not yet</Button>
      </div>
    </section>
  )
}

function Timeline({ sec, pos, notes, marks, checks, onSeek }: { sec: number; pos: number; notes: number[]; marks: number[]; checks: number[]; onSeek: (s: number) => void }) {
  const total = sec || Math.max(pos, ...notes, ...marks, ...checks, 1) * 1.1
  const pct = (s: number) => `${Math.min(100, (s / total) * 100)}%`
  return (
    <div className="relative pt-4">
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-3">
        {notes.map((s, i) => <span key={`n${i}`} title={`Note at ${fmtClock(s)}`} className="absolute top-1 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-cyan-400" style={{ left: pct(s) }} />)}
        {marks.map((s, i) => <span key={`b${i}`} className="absolute top-1 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-marigold-400" style={{ left: pct(s) }} />)}
        {checks.map((s, i) => <span key={`c${i}`} className="absolute top-0.5 h-2 w-2 -translate-x-1/2 rotate-45 bg-violet-400" style={{ left: pct(s) }} />)}
      </div>
      <input
        type="range"
        min={0}
        max={Math.round(total)}
        step={1}
        value={Math.min(pos, Math.round(total))}
        onChange={(e) => onSeek(Number(e.target.value))}
        aria-label="Your place in the lecture"
        aria-valuetext={`${fmtClock(pos)} of ${sec ? fmtClock(sec) : 'unknown length'}`}
        className="lecture-range block w-full"
        style={{ ['--p' as string]: pct(pos) }}
      />
    </div>
  )
}

function ClockInput({ pos, total, onSet }: { pos: number; total: number; onSet: (s: number) => void }) {
  const [editing, setEditing] = useState<string | null>(null)
  if (editing !== null)
    return (
      <input
        autoFocus
        aria-label="Go to time (m:ss)"
        className="field num h-8 w-24 font-mono text-[13px]"
        value={editing}
        onChange={(e) => setEditing(e.target.value)}
        onBlur={() => setEditing(null)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { const s = parseClock(editing); if (s !== undefined) onSet(s); setEditing(null) }
          if (e.key === 'Escape') setEditing(null)
        }}
      />
    )
  return (
    <button type="button" onClick={() => setEditing(fmtClock(pos))} title="Set the time" className="num rounded-md px-1.5 py-1 font-mono text-[13px] text-zinc-200 hover:bg-white/[0.05]" aria-label={`Lecture clock ${fmtClock(pos)} / ${total ? fmtClock(total) : '–'}; set the time`}>
      {fmtClock(pos)} <span className="text-zinc-500">/ {total ? fmtClock(total) : '–'}</span>
    </button>
  )
}

const stamp = 'num shrink-0 rounded-md border border-cyan-400/25 bg-cyan-400/10 px-1.5 py-0.5 font-mono text-[12px] text-cyan-400 hover:border-cyan-400/60'

function NotesTab({ resId, videoId, pos, notes, onSeek, inputRef }: { resId: string; videoId: string; pos: number; notes: LectureState['notes']; onSeek: (s: number) => void; inputRef: React.RefObject<HTMLInputElement | null> }) {
  const toast = useToast()
  const [text, setText] = useState('')
  const [at, setAt] = useState<number | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const sec = at ?? pos
  const add = () => {
    if (!text.trim()) return
    addLectureNote(resId, videoId, sec, text)
    setText('')
    setAt(null)
  }
  return (
    <div>
      <div className="flex items-center gap-2 rounded-[10px] border border-accent-500/70 bg-zinc-900 px-3 py-2">
        <span className={stamp}>{fmtClock(sec)}</span>
        <input
          ref={inputRef}
          aria-label="New note at this moment"
          placeholder="Write a note at this moment…"
          value={text}
          onFocus={() => setAt((a) => a ?? pos)}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') add(); if (e.key === 'Escape') { setText(''); setAt(null) } }}
          className="min-w-0 flex-1 bg-transparent text-[13.5px] text-zinc-100 outline-none placeholder:text-zinc-500"
        />
        <kbd className="kbd hidden sm:inline-block">N</kbd>
        <Button size="sm" variant="primary" onClick={add} disabled={!text.trim()}>Add note</Button>
      </div>
      {!notes.length ? (
        <p className="px-1 pt-3 text-[13px] text-zinc-500">No notes on this lecture yet. Each note is pinned to the time on the lecture clock, so you can jump back to it.</p>
      ) : (
        <ul className="mt-1 divide-y divide-zinc-800">
          {notes.map((n) => (
            <li key={n.id} className="group flex items-start gap-3 px-1 py-2.5">
              <button type="button" className={stamp} onClick={() => onSeek(n.sec)} aria-label={`Go to ${fmtClock(n.sec)}`}>{fmtClock(n.sec)}</button>
              {editing === n.id ? (
                <input
                  autoFocus
                  aria-label="Edit note"
                  defaultValue={n.text}
                  className="field min-w-0 flex-1 text-[13.5px]"
                  onBlur={(e) => { updateLectureNote(resId, videoId, n.id, { text: e.target.value.trim() || n.text }); setEditing(null) }}
                  onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setEditing(null) }}
                />
              ) : (
                <button type="button" className="min-w-0 flex-1 text-left text-[13.5px] whitespace-pre-wrap text-zinc-200" onClick={() => setEditing(n.id)} title="Edit">{n.text}</button>
              )}
              <IconButton label="Delete note" size="sm" className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100" onClick={() => { deleteLectureNote(resId, videoId, n.id); toast('Note deleted', 'info', { label: 'Undo', run: () => restoreLectureItem(resId, videoId, 'notes', n) }) }}><Trash2 size={14} /></IconButton>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function BookmarksTab({ resId, videoId, pos, marks, onSeek }: { resId: string; videoId: string; pos: number; marks: LectureState['bookmarks']; onSeek: (s: number) => void }) {
  const toast = useToast()
  const [label, setLabel] = useState('')
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <input aria-label="Bookmark label (optional)" placeholder="Label (optional)" value={label} onChange={(e) => setLabel(e.target.value)} className="field h-8 w-full max-w-xs text-[13px]" />
        <Button size="sm" icon={<Bookmark size={14} />} onClick={() => { addLectureBookmark(resId, videoId, pos, label); setLabel('') }}>Bookmark {fmtClock(pos)}</Button>
      </div>
      {!marks.length ? <p className="px-1 pt-3 text-[13px] text-zinc-500">No bookmarks yet. Press B while the lecture clock runs to mark a moment.</p> : (
        <ul className="mt-2 divide-y divide-zinc-800">
          {marks.map((m) => (
            <li key={m.id} className="group flex items-center gap-3 px-1 py-2">
              <button type="button" className={stamp} onClick={() => onSeek(m.sec)} aria-label={`Go to ${fmtClock(m.sec)}`}>{fmtClock(m.sec)}</button>
              <span className="min-w-0 flex-1 truncate text-[13.5px] text-zinc-200">{m.label ?? <span className="text-zinc-500">Bookmarked moment</span>}</span>
              <IconButton label="Delete bookmark" size="sm" className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100" onClick={() => { deleteLectureBookmark(resId, videoId, m.id); toast('Bookmark deleted', 'info', { label: 'Undo', run: () => restoreLectureItem(resId, videoId, 'bookmarks', m) }) }}><Trash2 size={14} /></IconButton>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function RecallTab({ resId, videoId, pos, checks, onSeek }: { resId: string; videoId: string; pos: number; checks: LectureState['checkpoints']; onSeek: (s: number) => void }) {
  const toast = useToast()
  const [at, setAt] = useState('')
  const [prompt, setPrompt] = useState('')
  const [answer, setAnswer] = useState('')
  const add = () => {
    const s = at.trim() ? parseClock(at) : pos
    if (s === undefined || !prompt.trim()) return
    addCheckpoint(resId, videoId, s, prompt, answer)
    setAt(''); setPrompt(''); setAnswer('')
  }
  return (
    <div className="space-y-3">
      <p className="text-[13px] text-zinc-400">Set yourself a question at a moment of the lecture. When the lecture clock reaches it, the question appears beside the lecture so you answer it from memory before you go on.</p>
      <div className="grid gap-2 rounded-[10px] border border-zinc-800 bg-zinc-900/70 p-3 sm:grid-cols-[96px_minmax(0,1fr)]">
        <input aria-label="At (m:ss)" placeholder={fmtClock(pos)} value={at} onChange={(e) => setAt(e.target.value)} className="field num h-8 font-mono text-[13px]" />
        <input aria-label="Question" placeholder="Question to answer from memory" value={prompt} onChange={(e) => setPrompt(e.target.value)} className="field h-8 text-[13px]" />
        <span className="hidden sm:block" />
        <input aria-label="Answer (optional)" placeholder="Answer, to check yourself (optional)" value={answer} onChange={(e) => setAnswer(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} className="field h-8 text-[13px]" />
        <span className="hidden sm:block" />
        <div><Button size="sm" variant="primary" icon={<Plus size={14} />} onClick={add} disabled={!prompt.trim() || (!!at.trim() && parseClock(at) === undefined)}>Add question</Button></div>
      </div>
      {checks.length > 0 && (
        <ul className="divide-y divide-zinc-800">
          {checks.map((c) => (
            <li key={c.id} className="group flex items-start gap-3 px-1 py-2.5">
              <button type="button" className="num shrink-0 rounded-md border border-violet-400/30 bg-violet-400/10 px-1.5 py-0.5 font-mono text-[12px] text-violet-300 hover:border-violet-400/60" onClick={() => onSeek(c.sec)} aria-label={`Go to ${fmtClock(c.sec)}`}>{fmtClock(c.sec)}</button>
              <span className="min-w-0 flex-1 text-[13.5px] text-zinc-200">
                {c.prompt}
                {c.lastResult && <span className={`ml-2 text-[12px] ${c.lastResult === 'recalled' ? 'text-sprout-300' : 'text-bad'}`}>{c.lastResult === 'recalled' ? 'Recalled' : 'Missed'} last time</span>}
              </span>
              <IconButton label="Delete checkpoint" size="sm" className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100" onClick={() => { deleteCheckpoint(resId, videoId, c.id); toast('Question deleted', 'info', { label: 'Undo', run: () => restoreLectureItem(resId, videoId, 'checkpoints', c) }) }}><Trash2 size={14} /></IconButton>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** The recall question you have reached on the lecture clock (the latest one passed in the last two minutes, not yet answered here). */
function RecallCard({ resId, videoId, pos, checks, floating }: { resId: string; videoId: string; pos: number; checks: LectureState['checkpoints']; floating?: boolean }) {
  const [answered, setAnswered] = useState<Set<string>>(() => new Set())
  const [revealed, setRevealed] = useState<string | null>(null)
  const due = [...checks].reverse().find((c) => c.sec <= pos && pos - c.sec <= 120 && !answered.has(c.id))
  const done = (id: string, r?: 'recalled' | 'missed') => {
    if (r) recordCheckpoint(resId, videoId, id, r)
    setAnswered((s) => new Set(s).add(id))
    setRevealed(null)
  }
  if (!due) return null
  return (
    <section role="region" aria-label="Recall question" className={`rounded-xl border border-accent-500/70 bg-raised px-4 py-3.5 ${floating ? 'fixed right-4 bottom-20 sm:bottom-6 z-30 w-[min(340px,calc(100vw-2rem))]' : ''}`}>
      <div className="flex items-center gap-2 text-[12.5px] text-violet-300"><Sparkles size={15} /> Recall question at {fmtClock(due.sec)}</div>
      <p className="mt-2 text-[14px] text-zinc-100">{due.prompt}</p>
      {revealed === due.id ? (
        <>
          <p className="mt-2 rounded-md border border-violet-400/25 bg-black/30 px-2.5 py-2 text-[13px] text-zinc-200">{due.answer || <span className="text-zinc-500">No answer written. Check it against your notes.</span>}</p>
          <div className="mt-3 flex gap-2">
            <Button size="sm" icon={<Check size={14} />} onClick={() => done(due.id, 'recalled')}>I recalled it</Button>
            <Button size="sm" variant="ghost" icon={<Flag size={14} />} onClick={() => done(due.id, 'missed')}>I missed it</Button>
          </div>
        </>
      ) : (
        <>
          <p className="mt-2 rounded-md border border-dashed border-violet-400/25 px-2.5 py-2 text-[12.5px] text-zinc-500">Think, then reveal the answer</p>
          <div className="mt-3 flex gap-2">
            <Button size="sm" onClick={() => setRevealed(due.id)}>Reveal</Button>
            <Button size="sm" variant="ghost" onClick={() => done(due.id)}>Skip</Button>
          </div>
        </>
      )}
    </section>
  )
}

function CourseProgress({ res }: { res: Resource }) {
  const videos = res.videos ?? []
  const doneSec = videos.reduce((n, v) => n + (v.done ? v.sec : 0), 0)
  const leftSec = videos.reduce((n, v) => n + (v.done ? 0 : v.sec), 0)
  const watched = videos.filter((v) => v.done).length
  const pct = videos.length ? Math.round((watched / videos.length) * 100) : 0
  return (
    <section className="card px-4 py-3.5">
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-[14px] font-medium text-zinc-100">Course progress</h2>
        <span className="num text-[12.5px] text-zinc-400">{watched} of {videos.length}</span>
      </div>
      <ProgressBar value={pct} className="mt-2.5" label={`${watched} of ${videos.length} lectures watched`} />
      <p className="mt-2 text-[12px] text-zinc-500">{doneSec ? lengthText(doneSec) : '0 min'} watched, {leftSec ? lengthText(leftSec) : '0 min'} left.</p>
    </section>
  )
}
