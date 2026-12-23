import { useState } from 'react'
import { changePassword, sendSignInCode, verifySignInCode } from '../../sync/sync'
import { Button } from '../ui/Button'
import { useToast } from '../ui/Toast'

/** Changing the password asks for the current one, or for a code sent to the account's e-mail. */
export function PasswordForm({ email }: { email: string }) {
  const toast = useToast()
  const [mode, setMode] = useState<'password' | 'code'>('password')
  const [current, setCurrent] = useState('')
  const [code, setCode] = useState('')
  const [proven, setProven] = useState(false) // a code works once: remember that it was accepted
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [busy, setBusy] = useState(false)
  const ready = !!pw && (mode === 'password' ? !!current : proven || code.length >= 6)

  const submit = async () => {
    if (pw.length < 8) return toast('Use at least 8 characters', 'error')
    if (pw !== pw2) return toast('The two passwords differ', 'error')
    setBusy(true)
    let err: string | undefined
    if (mode === 'code' && !proven) {
      err = await verifySignInCode(email, code)
      if (!err) setProven(true)
    }
    err ??= await changePassword(pw, mode === 'password' ? current : undefined)
    setBusy(false)
    if (err) return toast(err, 'error')
    setPw(''); setPw2(''); setCurrent(''); setCode(''); setProven(false); setMode('password')
    toast('Password changed')
  }

  const useCode = async () => {
    setBusy(true)
    const err = await sendSignInCode(email)
    setBusy(false)
    if (err) return toast(err, 'error')
    setMode('code'); setCode(''); setProven(false)
    toast(`A code is on its way to ${email}`)
  }

  return (
    <form className="py-3" onSubmit={(e) => { e.preventDefault(); void submit() }}>
      <div className="flex flex-wrap items-end gap-2">
        <div className="min-w-[180px] flex-1">
          {mode === 'password' ? (
            <>
              <label className="label" htmlFor="cur-pw">Current password</label>
              <input id="cur-pw" className="field" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
            </>
          ) : (
            <>
              <label className="label" htmlFor="pw-code">Code from the e-mail</label>
              <input id="pw-code" className="field num" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => { setCode(e.target.value.replace(/\D/g, '').slice(0, 10)); setProven(false) }} />
            </>
          )}
        </div>
        <div className="min-w-[180px] flex-1">
          <label className="label" htmlFor="new-pw">New password</label>
          <input id="new-pw" className="field" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} />
        </div>
        <div className="min-w-[180px] flex-1">
          <label className="label" htmlFor="new-pw2">Repeat it</label>
          <input id="new-pw2" className="field" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
        </div>
        <Button size="sm" type="submit" disabled={busy || !ready}>Change password</Button>
      </div>
      <button type="button" className="mt-2 text-[12.5px] text-accent-400 hover:underline" disabled={busy} onClick={() => (mode === 'password' ? void useCode() : setMode('password'))}>
        {mode === 'password' ? 'Forgot it? E-mail me a code instead' : 'Use my current password instead'}
      </button>
    </form>
  )
}
