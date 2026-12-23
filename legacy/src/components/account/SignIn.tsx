import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Logo, Tagline } from '../ui/Logo'
import { PageBeams, Waves } from '../layout/Backdrop'
import { Button } from '../ui/Button'
import { sendSignInCode, signInWithPassword, verifySignInCode } from '../../sync/sync'

type Step = 'password' | 'code-request' | 'code-enter'

/** The sign-in screen. Accounts exist only for people the owner added; there is no sign-up here. */
export function SignIn() {
  const [step, setStep] = useState<Step>('password')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | undefined>()
  const [info, setInfo] = useState<string | undefined>()

  const run = async (e: FormEvent, fn: () => Promise<string | undefined>, after?: () => void) => {
    e.preventDefault()
    setBusy(true)
    setError(undefined)
    const err = await fn()
    setBusy(false)
    if (err) setError(err)
    else after?.()
  }

  return (
    <div className="flex min-h-dvh flex-col">
      <PageBeams />
      <div className="mx-auto flex w-full max-w-[392px] flex-1 flex-col justify-center px-4 py-10">
        <div className="mb-6 text-center">
          <h1 className="mx-auto w-[200px]"><Logo className="h-auto w-full" /></h1>
          <Tagline className="mt-2" />
          <p className="mt-3 text-[13px] text-zinc-400">Sign in to your study workspace</p>
        </div>
        <div className="card p-4">
          {step === 'password' && (
            <form onSubmit={(e) => run(e, () => signInWithPassword(email, password))} className="space-y-3">
              <Field id="email" label="E-mail"><input id="email" className="field" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
              <Field id="password" label="Password"><input id="password" className="field" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
              {error && <p role="alert" className="text-[12.5px] text-bad">{error}</p>}
              <Button type="submit" variant="primary" className="w-full justify-center" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</Button>
              <button type="button" className="w-full text-center text-[12.5px] text-accent-400 hover:underline" onClick={() => { setStep('code-request'); setError(undefined) }}>
                Forgot your password? E-mail me a code
              </button>
            </form>
          )}
          {step === 'code-request' && (
            <form onSubmit={(e) => run(e, () => sendSignInCode(email), () => { setStep('code-enter'); setInfo(`If ${email.trim()} has an account, a code (and a sign-in link) is on its way.`) })} className="space-y-3">
              <Field id="email2" label="E-mail"><input id="email2" className="field" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
              {error && <p role="alert" className="text-[12.5px] text-bad">{error}</p>}
              <p className="text-[12.5px] text-zinc-400">The code signs you in without a password. You can then set a new one in Settings.</p>
              <Button type="submit" variant="primary" className="w-full justify-center" disabled={busy}>{busy ? 'Sending…' : 'Send the code'}</Button>
              <button type="button" className="w-full text-center text-[12.5px] text-accent-400 hover:underline" onClick={() => { setStep('password'); setError(undefined) }}>Sign in with a password instead</button>
            </form>
          )}
          {step === 'code-enter' && (
            <form onSubmit={(e) => run(e, () => verifySignInCode(email, code))} className="space-y-3">
              {info && <p className="text-[12.5px] text-zinc-400">{info}</p>}
              <Field id="code" label="Code from the e-mail"><input id="code" className="field num tracking-[0.3em]" inputMode="numeric" autoComplete="one-time-code" required value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 10))} /></Field>
              {error && <p role="alert" className="text-[12.5px] text-bad">{error}</p>}
              <Button type="submit" variant="primary" className="w-full justify-center" disabled={busy || code.length < 6}>{busy ? 'Checking…' : 'Sign in'}</Button>
              <button type="button" className="w-full text-center text-[12.5px] text-accent-400 hover:underline" onClick={() => { setStep('code-request'); setCode(''); setError(undefined) }}>Send a new code</button>
            </form>
          )}
        </div>
        <p className="mt-4 text-[12.5px] leading-relaxed text-zinc-500">
          Accounts are by invitation only. If you should have access, ask the owner to add your e-mail address. Your data is private to your account.
        </p>
        <p className="mt-2">
          <Link to="/welcome" className="inline-flex h-9 items-center text-[12.5px] text-accent-400 hover:underline">About CourseFlow</Link>
        </p>
      </div>
      {/* In the flow of the page, under the words, so it can never run behind them. */}
      <Waves place="foot" className="h-[90px] w-full shrink-0 md:h-[150px]" />
    </div>
  )
}

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="label">{label}</label>
      {children}
    </div>
  )
}
