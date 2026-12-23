/** Under a player that does not play: why, and the ways to go on with the lecture. */
import { ExternalLink, FolderOpen, RotateCcw } from 'lucide-react'
import { fmtClock } from '../../lib/duration'
import type { Trouble } from '../../lib/playerErrors'
import { Button } from '../ui/Button'

export function PlayerTrouble({ trouble, at, link, onYouTube, onFile, onRetry }: {
  trouble: Trouble
  /** Your place, in seconds. */
  at: number
  link?: string
  onYouTube: () => void
  onFile: () => void
  onRetry?: () => void
}) {
  return (
    <section role="alert" aria-label="Why it does not play" className="rounded-xl border border-marigold-400/40 bg-marigold-400/10 p-3">
      <p className="text-[14px] font-medium text-zinc-100">{trouble.title}</p>
      <p className="mt-0.5 max-w-2xl text-[13px] text-zinc-300">{trouble.help}</p>
      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        {trouble.retry && onRetry && <Button size="sm" variant="primary" icon={<RotateCcw size={14} />} onClick={onRetry}>Try again</Button>}
        {link && (
          <a href={link} target="_blank" rel="noreferrer" onClick={onYouTube} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-zinc-700 px-3 text-[13px] text-zinc-100 hover:bg-white/[0.06] max-md:h-11">
            <ExternalLink size={14} aria-hidden /> {at ? `Watch on YouTube from ${fmtClock(at)}` : 'Watch on YouTube'}
          </a>
        )}
        <Button size="sm" variant="ghost" icon={<FolderOpen size={14} />} onClick={onFile}>Use my file</Button>
      </div>
    </section>
  )
}
