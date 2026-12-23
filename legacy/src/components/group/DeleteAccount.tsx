import { useState } from 'react'
import { deleteAccount } from '../../sync/group'
import { Button } from '../ui/Button'
import { Dialog } from '../ui/Dialog'

/** Deleting the account asks for the password and the word, and says what goes. */
export function DeleteAccount() {
  const [open, setOpen] = useState(false)
  const [password, setPassword] = useState('')
  const [word, setWord] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | undefined>()
  const close = () => { setOpen(false); setPassword(''); setWord(''); setError(undefined) }
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 py-3">
      <div className="min-w-[200px] flex-1">
        <div className="text-[13.5px] font-medium text-zinc-100">Delete your account</div>
        <div className="text-[13px] text-zinc-500">Removes your sign-in and everything saved to it. Download a backup first if you want to keep anything.</div>
      </div>
      <Button size="sm" variant="danger" onClick={() => setOpen(true)}>Delete my account</Button>
      <Dialog
        open={open}
        onClose={close}
        title="Delete your account?"
        size="sm"
        footer={
          <>
            <Button onClick={close}>Keep it</Button>
            <Button variant="danger" disabled={busy || !password || word.trim().toLowerCase() !== 'delete'} onClick={async () => {
              setBusy(true)
              const err = await deleteAccount(password)
              setBusy(false)
              if (err) setError(err)
              else close()
            }}>Delete for good</Button>
          </>
        }
      >
        <div className="space-y-3 text-[13.5px] text-zinc-300">
          <p>This cannot be undone. Your subjects, plans, progress, notes, questions and test results are erased from the server and from this browser.</p>
          <div>
            <label className="label" htmlFor="del-pw">Your password</label>
            <input id="del-pw" className="field" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="del-word">Type delete to confirm</label>
            <input id="del-word" className="field" autoComplete="off" value={word} onChange={(e) => setWord(e.target.value)} />
          </div>
          <p className="text-[12.5px] text-zinc-500">No password? Set one above first (use the e-mailed code).</p>
          {error && <p role="alert" className="text-bad">{error}</p>}
        </div>
      </Dialog>
    </div>
  )
}
