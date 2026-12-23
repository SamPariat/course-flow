import { Dialog } from '../ui/Dialog'
import { MOD, NAV } from './nav'

const GENERAL: [string, string][] = [
  [`${MOD} K`, 'Search everything'],
  ['/', 'Search everything'],
  [`${MOD} Shift P`, 'Quick actions'],
  ['?', 'This list of shortcuts'],
  ['Esc', 'Close the open dialog or search'],
  ['Alt T', 'Start, pause or resume the study timer'],
]

export function ShortcutsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} title="Keyboard shortcuts" size="md">
      <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
        <section>
          <h3 className="mb-1.5 text-[12px] font-medium text-zinc-500">General</h3>
          <dl className="space-y-1">
            {GENERAL.map(([k, v]) => (
              <div key={k + v} className="flex items-center justify-between gap-3 text-[13px]">
                <dt className="text-zinc-300">{v}</dt>
                <dd><kbd className="kbd">{k}</kbd></dd>
              </div>
            ))}
          </dl>
        </section>
        <section>
          <h3 className="mb-1.5 text-[12px] font-medium text-zinc-500">Go to (press G, then the key)</h3>
          <dl className="space-y-1">
            {NAV.map((n) => (
              <div key={n.to} className="flex items-center justify-between gap-3 text-[13px]">
                <dt className="text-zinc-300">{n.label}</dt>
                <dd><kbd className="kbd">G</kbd> <kbd className="kbd">{n.key.toUpperCase()}</kbd></dd>
              </div>
            ))}
          </dl>
        </section>
      </div>
    </Dialog>
  )
}
