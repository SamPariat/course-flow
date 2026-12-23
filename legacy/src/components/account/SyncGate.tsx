import { useState, type ReactNode } from 'react'
import { Logo } from '../ui/Logo'
import { PageBeams, Waves } from '../layout/Backdrop'
import { Button } from '../ui/Button'
import { SignIn } from './SignIn'
import { resolveChoice, retryStart, signOut, useSync } from '../../sync/sync'
import { KEY_PROBLEM } from '../../sync/client'
import { exportBackup } from '../../store/actions'
import { saveTextFile } from '../../lib/platform'
import { todayKey } from '../../lib/dates'

/**
 * With account sync set up, nothing of the app shows until you are signed in and your data is loaded.
 * Without it (no Supabase settings in the build), the app runs on this device only.
 */
export function SyncGate({ children }: { children: ReactNode }) {
  const s = useSync()
  if (KEY_PROBLEM) return <Screen title="This build cannot run"><p className="text-[13px] text-bad">{KEY_PROBLEM}</p></Screen>
  if (s.phase === 'off') return <>{children}</>
  if (s.phase === 'signed-out') return <SignIn />
  if (s.phase === 'choose') return <ChooseData local={s.choice?.local ?? ''} remote={s.choice?.remote ?? ''} />
  if (!s.userId || (s.phase === 'starting')) {
    if (s.phase === 'error') return <StartError error={s.error} />
    return <Screen title="Loading your data…"><p className="text-[13px] text-zinc-500">Getting your subjects, plans and progress from your account.</p></Screen>
  }
  return <>{children}</>
}

function Screen({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <PageBeams />
      <div className="mx-auto flex w-full max-w-[452px] flex-1 flex-col justify-center px-4 py-8">
        <div className="mb-4 flex items-center gap-2.5"><Logo className="h-8 w-auto shrink-0" /><h1 className="text-[16px] font-semibold text-zinc-100">{title}</h1></div>
        {children}
      </div>
      <Waves place="foot" className="h-[90px] w-full shrink-0 md:h-[150px]" />
    </div>
  )
}

function StartError({ error }: { error?: string }) {
  return (
    <Screen title="Could not load your data">
      <p className="text-[13px] text-zinc-400">{error}</p>
      <div className="mt-4 flex gap-2">
        <Button variant="primary" onClick={() => void retryStart()}>Try again</Button>
        <Button variant="ghost" onClick={() => void signOut()}>Sign out</Button>
      </div>
    </Screen>
  )
}

/** First sign-in in a browser that already has work of its own, for an account that has work too. */
function ChooseData({ local, remote }: { local: string; remote: string }) {
  const [busy, setBusy] = useState(false)
  const [downloaded, setDownloaded] = useState(false)
  return (
    <Screen title="Which data should this account use?">
      <p className="text-[13px] leading-relaxed text-zinc-400">This browser has study data that is not in your account, and your account already has data of its own.</p>
      <dl className="card mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 p-3 text-[12.5px]">
        <dt className="text-zinc-500">Your account</dt><dd className="text-zinc-200">{remote}</dd>
        <dt className="text-zinc-500">This browser</dt><dd className="text-zinc-200">{local}</dd>
      </dl>
      <div className="mt-4 space-y-2">
        <Button variant="primary" className="w-full justify-center" disabled={busy} onClick={async () => { setBusy(true); await resolveChoice('account') }}>Use my account’s data</Button>
        <p className="text-[12px] text-zinc-500">This browser’s data is replaced. A copy is kept on this device; you can download it in Settings.</p>
        <Button className="w-full justify-center" disabled={busy} onClick={async () => { setBusy(true); await resolveChoice('browser') }}>Replace my account’s data with this browser’s</Button>
        <p className="text-[12px] text-zinc-500">Your account’s current data is overwritten on every device.</p>
        <button type="button" className="text-[12.5px] text-accent-400 hover:underline" onClick={async () => {
          const r = await saveTextFile(`courseflow-browser-data-${todayKey()}.json`, JSON.stringify(exportBackup(), null, 2))
          setDownloaded(r === 'saved')
        }}>{downloaded ? 'Downloaded. Download again' : 'Download this browser’s data first'}</button>
      </div>
    </Screen>
  )
}
