import { useState } from 'react'
import { addMember, removeMember, type Member } from '../../sync/group'
import { Button } from '../ui/Button'
import { useConfirm } from '../ui/Dialog'
import { useToast } from '../ui/Toast'

/** Owner only. The list decides who can use the app; the invitation e-mail itself needs Supabase's own screen. */
export function Members({ items }: { items: Member[] }) {
  const toast = useToast()
  const confirm = useConfirm()
  const [email, setEmail] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  return (
    <div className="space-y-4">
      <form className="card card-pad flex flex-wrap items-end gap-2" onSubmit={async (e) => {
        e.preventDefault()
        setBusy(true)
        const err = await addMember(email.trim(), note.trim())
        setBusy(false)
        if (err) return toast(err, 'error')
        setEmail(''); setNote(''); toast('Added to the list')
      }}>
        <div className="min-w-[220px] flex-1">
          <label className="label" htmlFor="m-email">E-mail to invite</label>
          <input id="m-email" className="field" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="min-w-[160px] flex-1">
          <label className="label" htmlFor="m-note">Note (optional)</label>
          <input id="m-note" className="field" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        <Button size="sm" variant="primary" type="submit" disabled={busy || !email.trim()}>Add to the list</Button>
        <p className="w-full text-[12.5px] text-zinc-500">
          Adding allows the address to have an account. To create it and send the invitation e-mail, open your Supabase project, then Authentication, Users, Invite user. That step needs a secret key, which must never be in this app.
        </p>
      </form>
      <div className="card card-pad overflow-x-auto" tabIndex={0} role="region" aria-label="Members">
        <table className="w-full text-left text-[13.5px]">
          <thead className="text-[12px] text-zinc-500">
            <tr><th className="py-1 pr-3 font-medium">E-mail</th><th className="pr-3 font-medium">Role</th><th className="pr-3 font-medium">Account</th><th><span className="sr-only">Actions</span></th></tr>
          </thead>
          <tbody className="divide-y divide-zinc-800">
            {items.map((m) => (
              <tr key={m.email}>
                <td className="py-2 pr-3 break-all">{m.email}{m.note && <div className="text-[12px] text-zinc-500">{m.note}</div>}</td>
                <td className="pr-3">{m.role === 'owner' ? 'Owner' : 'Student'}</td>
                <td className="pr-3 whitespace-nowrap">{m.joined ? 'Joined' : 'Not joined'}</td>
                <td className="text-right">
                  {m.role !== 'owner' && (
                    <Button size="sm" variant="ghost" aria-label={`Remove ${m.email}`} onClick={async () => {
                      if (!(await confirm({ title: `Remove ${m.email}?`, message: 'They lose access at once. Their data stays in the database until their account is deleted.', confirmLabel: 'Remove', danger: true }))) return
                      const err = await removeMember(m.email)
                      if (err) toast(err, 'error')
                    }}>Remove</Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
