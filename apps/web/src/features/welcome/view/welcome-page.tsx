import { ArrowRight } from 'lucide-react';
import { useTranslations } from 'next-intl';

import { Logo } from '@/shared/ui/logo';
import { Solid } from '@/shared/ui/solid-icons';
import { Waves } from '@/shared/ui/waves';

import { ArrivingCards } from './arriving-cards';
import { DrawnSteps } from './drawn-steps';
import { Hero } from './hero';
import { HowButton } from './how-button';
import classroomShot from './images/classroom.webp';
import dashboardShot from './images/dashboard.webp';
import phoneShot from './images/phone.webp';
import plannerShot from './images/planner.webp';
import subjectShot from './images/subject.webp';
import { InsideLink } from './inside-link';
import { SectionButtons } from './section-buttons';
import { Shot } from './shot';
import { WelcomeHeader } from './welcome-header';

// This page is open to anyone, signed in or not: it must never read study data.

const NAME = 'CourseFlow';
const WRAP = 'mx-auto w-full max-w-[1280px] px-5 sm:px-8';
const H2 =
  'font-[family-name:var(--font-display)] text-[clamp(2rem,4vw,3rem)] leading-[1.08] font-medium tracking-[-0.015em] text-zinc-100 text-balance';

const CARDS = [
  { id: 'plan', icon: 'calendar-dots', href: '/course-planner' },
  { id: 'watch', icon: 'monitor-play', href: '/classroom' },
  { id: 'progress', icon: 'book-open', href: '/subjects' },
  { id: 'time', icon: 'clock', href: '/analytics' },
] as const;

const STEPS = ['add', 'watch', 'replan'] as const;

/** CourseFlow's welcome page: what it is, in the order someone new would ask. */
export function WelcomePage() {
  const t = useTranslations('welcome');
  return (
    <div id="home" className="min-h-dvh overflow-x-clip bg-zinc-950 text-zinc-100">
      <WelcomeHeader name={NAME} brand={<Logo className="h-9 w-auto" title={null} />} />

      <main>
        {/* The promise on the left; the desk sits behind and to the right of it, fading into the page. */}
        <Hero alt={t('deskAlt')}>
          <div className={`${WRAP} relative pt-2 pb-14 lg:pt-20 lg:pb-24`}>
            <div className="lg:max-w-[640px]">
              <p className="inline-flex items-center gap-2.5 rounded-full border border-accent-800 bg-zinc-950/60 px-4 py-1.5 text-[13px] text-zinc-300">
                <span aria-hidden className="h-2 w-2 rounded-full bg-accent-500" />
                {t('motto')}
              </p>
              <h1 className="mt-6 font-[family-name:var(--font-display)] text-[clamp(2.6rem,6vw,4.75rem)] leading-[1.04] font-medium tracking-[-0.02em] text-zinc-100">
                {}
                <span className="hero-line block">{t('headlineFirst')}</span>
                {}
                <span className="hero-line block" style={{ '--d': '.12s' }}>
                  {t.rich('headlineSecond', {
                    mark: (word) => (
                      <span className="relative inline-block">
                        {}
                        <span className="write">
                          <em className="text-accent-500">{word}</em>
                        </span>
                        <svg
                          aria-hidden
                          viewBox="0 0 200 14"
                          preserveAspectRatio="none"
                          className="absolute -bottom-[0.06em] left-0 h-[0.12em] w-[92%] overflow-visible"
                        >
                          <path
                            className="underline-draw"
                            pathLength={1}
                            fill="none"
                            stroke="#b34444"
                            strokeWidth="5"
                            strokeLinecap="round"
                            d="M4 9C60 2 130 2 196 6"
                          />
                        </svg>
                      </span>
                    ),
                  })}
                </span>
              </h1>
              <p className="mt-6 max-w-[26rem] text-[17px] leading-relaxed text-zinc-400">{t('lead')}</p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <InsideLink first="startJourney" />
                <HowButton />
              </div>
            </div>
          </div>
        </Hero>

        <section id="features" aria-labelledby="features-h" className={`${WRAP} scroll-mt-24`}>
          <h2 id="features-h" className="sr-only">
            {t('featuresHeading')}
          </h2>
          <ArrivingCards cards={CARDS.map((card) => ({ id: card.id, content: <FeatureCard {...card} /> }))} />
        </section>
        <Waves place="cards" className="mt-2 h-[90px] md:h-[150px]" />

        <section id="about" aria-labelledby="about-h" className={`${WRAP} scroll-mt-24 pt-8 lg:pt-12`}>
          <div className="grid gap-6 lg:grid-cols-2 lg:gap-16">
            <h2 id="about-h" className={H2}>
              {t('aboutHeading')}
            </h2>
            <p className="max-w-[34rem] text-[16.5px] leading-relaxed text-zinc-400">{t('aboutBody')}</p>
          </div>
        </section>

        <section id="how" aria-labelledby="how-h" className={`${WRAP} scroll-mt-24 pt-24`}>
          <h2 id="how-h" className={H2}>
            {t('howHeading')}
          </h2>
          <DrawnSteps>
            {STEPS.map((step, index) => (
              <li key={step} style={{ '--i': index }} className="relative border-t border-zinc-800 pt-5">
                <span
                  aria-hidden

                  className={`step-line absolute -top-px left-0 h-0.5 bg-accent-500 ${index < STEPS.length - 1 ? 'right-0 md:-right-8' : 'right-0'}`}
                />
                <span
                  aria-hidden

                  className="step-num num font-[family-name:var(--font-display)] text-[34px] leading-none text-accent-500"
                >
                  {index + 1}
                </span>
                <h3 className="mt-4 font-[family-name:var(--font-display)] text-[22px] font-medium">
                  {t(`steps.${step}.heading`)}
                </h3>
                <p className="mt-2 text-[15px] leading-relaxed text-zinc-400">{t(`steps.${step}.body`)}</p>
              </li>
            ))}
          </DrawnSteps>
        </section>

        <Look />

        <section id="data" aria-labelledby="data-h" className={`${WRAP} pt-24`}>
          {}
          <div className="card grid gap-4 p-7 sm:p-10 lg:grid-cols-[18rem_1fr] lg:gap-12">
            <h2 id="data-h" className="font-[family-name:var(--font-display)] text-[28px] leading-tight font-medium">
              {t('dataHeading')}
            </h2>
            <p className="max-w-[40rem] text-[15.5px] leading-relaxed text-zinc-400">{t('dataBody')}</p>
          </div>
        </section>

        <section aria-label={t('closing')} className={`${WRAP} pt-28 text-center lg:pt-36`}>
          <p className="mx-auto max-w-3xl font-[family-name:var(--font-display)] text-[clamp(2.2rem,5vw,3.75rem)] leading-[1.1] text-balance text-zinc-100 italic">
            {t('closing')}
          </p>
        </section>

        <section aria-labelledby="next-h" className="relative mt-24 pb-28 text-center md:pb-44">
          <Waves place="foot" className="absolute inset-x-0 bottom-0 h-[90px] md:h-[150px]" />
          <div className={`${WRAP} relative`}>
            <h2 id="next-h" className={H2}>
              {t('nextHeading')}
            </h2>
            <div className="mt-8 flex justify-center">
              <InsideLink first="getStarted" />
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-zinc-800">
        <div className={`${WRAP} flex flex-wrap items-center gap-x-6 gap-y-3 py-8`}>
          <Logo className="h-8 w-auto" />
          <div className="ml-auto flex flex-wrap gap-x-1">
            <SectionButtons className="h-11 px-3 text-[13.5px] text-zinc-400 hover:text-zinc-100" />
          </div>
        </div>
      </footer>
    </div>
  );
}

function FeatureCard({ id, icon, href }: (typeof CARDS)[number]) {
  const t = useTranslations('welcome');
  return (
    <>
      {}
      <span aria-hidden className="glow" />
      <Solid name={icon} size={34} className="text-accent-500" />
      <h3 className="mt-4 font-[family-name:var(--font-display)] text-[22px] leading-tight font-medium">
        <a href={href} className="rounded-sm after:absolute after:inset-0 after:rounded-xl">
          {t(`cards.${id}.heading`)}
        </a>
      </h3>
      <div className="mt-2 flex items-end gap-3">
        <p className="flex-1 text-[14px] leading-relaxed text-zinc-400">{t(`cards.${id}.body`)}</p>
        {}
        <ArrowRight aria-hidden size={18} className="go-arrow mb-1 shrink-0 text-zinc-500 group-hover:text-zinc-50" />
      </div>
    </>
  );
}

function Look() {
  const t = useTranslations('welcome');
  return (
    <section aria-labelledby="look-h" className={`${WRAP} pt-24 lg:pt-32`}>
      <h2 id="look-h" className={H2}>
        {t('lookHeading')}
      </h2>
      <div className="mt-10 grid items-start gap-8 md:grid-cols-[1fr_minmax(0,14rem)]">
        <Shot
          picture={dashboardShot}
          width={1200}
          height={750}
          caption={t('shots.dashboard.caption')}
          alt={t('shots.dashboard.alt')}
        />
        <Shot
          className="max-md:mx-auto max-md:w-52"
          picture={phoneShot}
          width={520}
          height={1125}
          caption={t('shots.phone.caption')}
          alt={t('shots.phone.alt')}
        />
      </div>
      <div className="mt-8 grid gap-8 md:grid-cols-3">
        <Shot
          picture={classroomShot}
          width={900}
          height={563}
          caption={t('shots.classroom.caption')}
          alt={t('shots.classroom.alt')}
        />
        <Shot
          picture={subjectShot}
          width={900}
          height={563}
          caption={t('shots.subject.caption')}
          alt={t('shots.subject.alt')}
        />
        <Shot
          picture={plannerShot}
          width={900}
          height={563}
          caption={t('shots.planner.caption')}
          alt={t('shots.planner.alt')}
        />
      </div>
    </section>
  );
}
