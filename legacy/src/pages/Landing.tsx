import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, Menu, X } from 'lucide-react'
import { Logo } from '../components/ui/Logo'
import { Solid } from '../components/ui/SolidIcons'
import { Hero } from '../components/landing/Hero'
import { followPointer, useArrive } from '../components/motion/Arrive'
import { motionLevel, useMotion } from '../lib/motion'
import { Waves } from '../components/layout/Backdrop'
import { beenInside } from '../lib/visited'
import { SYNC_CONFIGURED } from '../sync/client'
import { useSync } from '../sync/sync'
import dashboardShot from '../assets/landing/dashboard.webp'
import classroomShot from '../assets/landing/classroom.webp'
import plannerShot from '../assets/landing/planner.webp'
import subjectShot from '../assets/landing/subject.webp'
import phoneShot from '../assets/landing/phone.webp'

// This page is open to anyone, signed in or not: it must never read study data from the store. It only knows whether
// CourseFlow has been opened in this browser before (a flag with nothing else in it), to word its main button.

const SECTIONS = [
  { id: 'home', label: 'Home' },
  { id: 'features', label: 'Features' },
  { id: 'how', label: 'How it works' },
  { id: 'about', label: 'About' },
] as const

const FEATURES = [
  { to: '/course-planner', icon: 'calendar-dots', title: 'Plan your days', body: 'Your courses become a day-by-day plan at the speed you watch, up to 4x.' },
  { to: '/classroom', icon: 'monitor-play', title: 'Watch your lectures', body: 'Every course is a playlist, with your ticks, notes and speed kept.' },
  { to: '/subjects', icon: 'book-open', title: 'See real progress', body: 'Lecture hours, questions and topics done, for each unit of a subject.' },
  { to: '/analytics', icon: 'clock', title: 'Time your study', body: 'Set a timer for as long as you like and watch your study time add up.' },
] as const

const STEPS = [
  { title: 'Add your courses', body: 'Set up the courses you are taking in Course Planner, and pick the date you want to finish by.' },
  { title: 'Watch, then tick', body: 'Open the day’s lectures and tick each one when you have watched it. The planner and your subjects count the same tick.' },
  { title: 'Replan when you slip', body: 'Missed a few days? Replan spreads what is left over the days you still have.' },
]

const PRIMARY = 'inline-flex h-12 items-center justify-center gap-2.5 rounded-full border border-accent-600 bg-accent-600 px-7 text-[15px] font-semibold text-zinc-100 transition-colors hover:border-accent-700 hover:bg-accent-700'
const OUTLINE = 'inline-flex h-12 items-center justify-center gap-2.5 rounded-full border border-zinc-700 px-7 text-[15px] font-medium text-zinc-100 transition-colors hover:border-zinc-500 hover:bg-white/[0.04]'
const WRAP = 'mx-auto w-full max-w-[1280px] px-5 sm:px-8'
const H2 = 'font-[family-name:var(--font-display)] text-[clamp(2rem,4vw,3rem)] leading-[1.08] font-medium tracking-[-0.015em] text-zinc-100 text-balance'

function scrollTo(id: string) {
  const smooth = motionLevel() !== 'off'
  if (id === 'home') window.scrollTo({ top: 0, behavior: smooth ? 'smooth' : 'auto' })
  else document.getElementById(id)?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' })
}

/** Which part of the page is in view, for the underline in the menu. */
function useCurrentSection(): string {
  const [current, setCurrent] = useState('home')
  useEffect(() => {
    const update = () => {
      // The last one to have passed the line, by where it stands on the page (the menu lists them in another order).
      let at = 'home'
      let nearest = -Infinity
      for (const s of SECTIONS) {
        const top = document.getElementById(s.id)?.getBoundingClientRect().top
        if (top !== undefined && top <= window.innerHeight * 0.25 && top > nearest && s.id !== 'home') { at = s.id; nearest = top }
      }
      setCurrent(at)
    }
    update()
    window.addEventListener('scroll', update, { passive: true })
    return () => window.removeEventListener('scroll', update)
  }, [])
  return current
}

function Shot({ src, alt, width, height, caption, className = '' }: { src: string; alt: string; width: number; height: number; caption: string; className?: string }) {
  const [ref, arrive] = useArrive<HTMLDivElement>()
  return (
    <figure className={className}>
      <div ref={ref} data-arrive={arrive} className="shot">
      <img src={src} alt={alt} width={width} height={height} loading="lazy" decoding="async" className="block h-auto w-full rounded-xl border border-zinc-800 bg-zinc-950" />
      </div>
      <figcaption className="mt-3 text-[13px] text-zinc-400">{caption}</figcaption>
    </figure>
  )
}

/** CourseFlow's welcome page: what it is, in the order someone new would ask. */
export function Landing() {
  useEffect(() => { document.title = 'Welcome · CourseFlow' }, [])
  const sync = useSync()
  const signedOut = SYNC_CONFIGURED && sync.phase === 'signed-out'
  const current = useCurrentSection()
  const [back] = useState(beenInside)
  const [open, setOpen] = useState(false)
  const motion = useMotion()
  const [cards, cardsIn] = useArrive<HTMLUListElement>()
  const [steps, stepsIn] = useArrive<HTMLOListElement>()

  const go = (id: string) => {
    setOpen(false)
    scrollTo(id)
  }

  const menu = (itemClass: string) =>
    SECTIONS.map((s) => (
      <button key={s.id} type="button" onClick={() => go(s.id)} aria-current={current === s.id ? 'true' : undefined} className={itemClass}>
        {s.label}
      </button>
    ))

  return (
    <div id="home" className="min-h-dvh overflow-x-clip bg-zinc-950 text-zinc-100">
      <header className="sticky top-0 z-30 border-b border-zinc-800/70 bg-zinc-950/95">
        <div className={`${WRAP} flex h-[72px] items-center gap-4`}>
          <Link to="/welcome" aria-label="CourseFlow" onClick={() => go('home')} style={{ ['--glint-wait' as string]: '1.1s' }} className="glint-now flex min-h-11 shrink-0 items-center">
            <Logo className="h-9 w-auto" title={null} />
          </Link>
          <nav aria-label="Page sections" className="ml-8 hidden items-center gap-2 md:flex">
            {menu('h-11 border-b-2 border-transparent px-3 text-[14px] text-zinc-300 transition-colors hover:text-zinc-50 aria-[current=true]:border-accent-500 aria-[current=true]:text-zinc-50')}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            {signedOut && (
              <Link to="/" className="inline-flex h-11 items-center rounded-full border border-zinc-700 px-4 text-[14px] font-medium hover:border-zinc-500 sm:px-5">Sign In</Link>
            )}
            <Link to="/" className="inline-flex h-11 items-center gap-2 rounded-full bg-accent-600 px-4 text-[14px] font-semibold hover:bg-accent-700 sm:px-5">
              {back ? 'Open' : 'Get Started'} <ArrowRight size={15} aria-hidden className="max-sm:hidden" />
            </Link>
            <button type="button" aria-label="Menu" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="flex h-11 w-11 items-center justify-center rounded-full text-zinc-200 hover:bg-white/[0.06] md:hidden">
              {open ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>
        {open && (
          <nav aria-label="Page sections" className={`${WRAP} flex flex-col pb-3 md:hidden`}>
            {menu('h-11 text-left text-[15px] text-zinc-300 aria-[current=true]:text-accent-400')}
          </nav>
        )}
      </header>

      <main>
        {/* The promise on the left; the desk sits behind and to the right of it, fading into the page. */}
        <Hero>
          <div className={`${WRAP} relative pt-2 pb-14 lg:pt-20 lg:pb-24`}>
            <div className="lg:max-w-[640px]">
              <p className="inline-flex items-center gap-2.5 rounded-full border border-accent-800 bg-zinc-950/60 px-4 py-1.5 text-[13px] text-zinc-300">
                <span aria-hidden className="h-2 w-2 rounded-full bg-accent-500" />
                Plan. Learn. Track. Achieve.
              </p>
              <h1 className="mt-6 font-[family-name:var(--font-display)] text-[clamp(2.6rem,6vw,4.75rem)] leading-[1.04] font-medium tracking-[-0.02em] text-zinc-100">
                <span className="hero-line block">Your Study Journey, </span>
                <span className="hero-line block" style={{ ['--d' as string]: '.12s' }}>Now in <span className="relative inline-block"><span className="write"><em className="text-accent-500">Flow.</em></span>
                  <svg aria-hidden viewBox="0 0 200 14" preserveAspectRatio="none" className="absolute -bottom-[0.06em] left-0 h-[0.12em] w-[92%] overflow-visible"><path className="underline-draw" pathLength={1} fill="none" stroke="#b34444" strokeWidth="5" strokeLinecap="round" d="M4 9C60 2 130 2 196 6" /></svg>
                </span></span>
              </h1>
              <p className="mt-6 max-w-[26rem] text-[17px] leading-relaxed text-zinc-400">
                Plan your courses, track your progress, and achieve your goals with CourseFlow.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link to="/" className={PRIMARY}>{back ? 'Continue studying' : 'Start Your Journey'} <ArrowRight size={17} aria-hidden className="go-arrow" /></Link>
                <button type="button" onClick={() => go('how')} className={OUTLINE}>See how it works</button>
              </div>
            </div>
          </div>
        </Hero>

        <section id="features" aria-labelledby="features-h" className={`${WRAP} scroll-mt-24`}>
          <h2 id="features-h" className="sr-only">What you can do</h2>
          <ul ref={cards} className="relative grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {FEATURES.map((f, i) => (
              <li key={f.title} data-arrive={cardsIn} style={{ ['--d' as string]: `${i * 0.11}s` }} onPointerMove={motion === 'full' ? followPointer : undefined} className="card group relative flex flex-col p-6 transition-colors hover:border-zinc-700 hover:bg-raised">
                <span aria-hidden className="glow" />
                <Solid name={f.icon} size={34} className="text-accent-500" />
                <h3 className="mt-4 font-[family-name:var(--font-display)] text-[22px] leading-tight font-medium">
                  <Link to={f.to} className="rounded-sm after:absolute after:inset-0 after:rounded-xl">{f.title}</Link>
                </h3>
                <div className="mt-2 flex items-end gap-3">
                  <p className="flex-1 text-[14px] leading-relaxed text-zinc-400">{f.body}</p>
                  <ArrowRight aria-hidden size={18} className="go-arrow mb-1 shrink-0 text-zinc-500 group-hover:text-zinc-50" />
                </div>
              </li>
            ))}
          </ul>
        </section>
        <Waves place="cards" className="mt-2 h-[90px] md:h-[150px]" />

        <section id="about" aria-labelledby="about-h" className={`${WRAP} scroll-mt-24 pt-8 lg:pt-12`}>
          <div className="grid gap-6 lg:grid-cols-2 lg:gap-16">
            <h2 id="about-h" className={H2}>Bring structure to your learning.</h2>
            <p className="max-w-[34rem] text-[16.5px] leading-relaxed text-zinc-400">
              CourseFlow turns the courses you are taking into a dated plan, by lecture or by textbook section. Each day shows
              what to study, and when you miss days you can replan so the rest still fits. Your syllabus, lecture playlists,
              notes and questions sit beside the plan.
            </p>
          </div>
        </section>

        <section id="how" aria-labelledby="how-h" className={`${WRAP} scroll-mt-24 pt-24`}>
          <h2 id="how-h" className={H2}>How it works</h2>
          <ol ref={steps} data-draw={stepsIn} className="steps mt-10 grid gap-8 md:grid-cols-3">
            {STEPS.map((s, i) => (
              <li key={s.title} style={{ ['--i' as string]: i }} className="relative border-t border-zinc-800 pt-5">
                <span aria-hidden className={`step-line absolute -top-px left-0 h-0.5 bg-accent-500 ${i < STEPS.length - 1 ? 'right-0 md:-right-8' : 'right-0'}`} />
                <span aria-hidden className="step-num num font-[family-name:var(--font-display)] text-[34px] leading-none text-accent-500">{i + 1}</span>
                <h3 className="mt-4 font-[family-name:var(--font-display)] text-[22px] font-medium">{s.title}</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-zinc-400">{s.body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="look-h" className={`${WRAP} pt-24 lg:pt-32`}>
          <h2 id="look-h" className={H2}>See it before you start</h2>
          <div className="mt-10 grid items-start gap-8 md:grid-cols-[1fr_minmax(0,14rem)]">
            <Shot src={dashboardShot} width={1200} height={750} caption="The dashboard: today’s lectures, the week ahead and how far along each course is." alt="The CourseFlow dashboard with study figures, today’s lectures and the week’s plan" />
            <Shot className="max-md:mx-auto max-md:w-52" src={phoneShot} width={520} height={1125} caption="On a phone." alt="The dashboard on a phone" />
          </div>
          <div className="mt-8 grid gap-8 md:grid-cols-3">
            <Shot src={classroomShot} width={900} height={563} caption="Course Classroom: each course as a playlist." alt="Course Classroom with a card for each course, showing lectures watched and hours left" />
            <Shot src={subjectShot} width={900} height={563} caption="A subject: lecture hours, questions and topics for each unit." alt="A subject page with the totals and topics of each unit" />
            <Shot src={plannerShot} width={900} height={563} caption="The planner: each day’s lectures on one timeline." alt="The Course Planner showing the lectures planned for today" />
          </div>
        </section>

        <section id="data" aria-labelledby="data-h" className={`${WRAP} pt-24`}>
          <div className="card grid gap-4 p-7 sm:p-10 lg:grid-cols-[18rem_1fr] lg:gap-12">
            <h2 id="data-h" className="font-[family-name:var(--font-display)] text-[28px] leading-tight font-medium">Your data</h2>
            <p className="max-w-[40rem] text-[15.5px] leading-relaxed text-zinc-400">
              {SYNC_CONFIGURED
                ? 'Accounts are by invitation. Signed in, your plan and progress are kept in your account and follow you to your other devices. You can download a backup from Settings at any time.'
                : 'No account is needed. Everything you enter is saved in this browser, on this device. Download a backup from Settings whenever you like, and restore it on another browser.'}
            </p>
          </div>
        </section>

        <section aria-label="Make every study session count" className={`${WRAP} pt-28 text-center lg:pt-36`}>
          <p className="mx-auto max-w-3xl font-[family-name:var(--font-display)] text-[clamp(2.2rem,5vw,3.75rem)] leading-[1.1] italic text-zinc-100 text-balance">
            Make every study session count.
          </p>
        </section>

        <section aria-labelledby="next-h" className="relative mt-24 pb-28 text-center md:pb-44">
          <Waves place="foot" className="absolute inset-x-0 bottom-0 h-[90px] md:h-[150px]" />
          <div className={`${WRAP} relative`}>
            <h2 id="next-h" className={H2}>Your next chapter starts here.</h2>
            <div className="mt-8 flex justify-center">
              <Link to="/" className={PRIMARY}>{back ? 'Continue studying' : 'Get Started'} <ArrowRight size={17} aria-hidden className="go-arrow" /></Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-zinc-800">
        <div className={`${WRAP} flex flex-wrap items-center gap-x-6 gap-y-3 py-8`}>
          <Logo className="h-8 w-auto" />
          <div className="ml-auto flex flex-wrap gap-x-1">
            {menu('h-11 px-3 text-[13.5px] text-zinc-400 hover:text-zinc-100')}
          </div>
        </div>
      </footer>
    </div>
  )
}
