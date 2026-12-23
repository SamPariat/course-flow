import { ProgressBar } from '../ui/Primitives'

// Browsers give a site's local storage about 5 million characters; usage() reports two bytes for each.
const LIMIT_BYTES = 5_000_000 * 2

export function StorageMeter({ bytes }: { bytes: number }) {
  const share = Math.min(100, Math.round((bytes / LIMIT_BYTES) * 100))
  return (
    <div data-testid="storage-meter" className="mt-2 space-y-1.5">
      <ProgressBar value={share} label="Browser storage used" color={share >= 80 ? '#c59b60' : undefined} />
      <p className="text-[12.5px] text-zinc-500">About {share}% of the space a browser usually allows this app.</p>
      {share >= 80 && (
        <p role="alert" className="text-[13px] text-warn">
          Nearly full: new work may stop saving. Export a backup, then remove books you are not using: Question Bank, From your books.
        </p>
      )}
    </div>
  )
}
