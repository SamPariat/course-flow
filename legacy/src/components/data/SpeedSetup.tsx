/** Settings: what plays YouTube above 2x, and adding CourseFlow Speed. */
import { useAppData } from '../../store/store'
import { setPrefs } from '../../store/actions'
import { canEmbedVideos } from '../../lib/embed'
import { SpeedInstall } from './SpeedInstall'

export function SpeedSetup() {
  const { prefs } = useAppData()
  return (
    <div className="space-y-3 py-3 text-[13.5px] text-zinc-300">
      <p className="max-w-2xl text-zinc-400">
        On other sites YouTube stops at 2x. CourseFlow Speed takes the YouTube lectures in your player up to 4x. Browsers only allow that from an extension, so you add it once.
      </p>
      {canEmbedVideos() ? <SpeedInstall /> : <p className="text-zinc-400">In this copy of the app YouTube lectures open on YouTube, so there is nothing to speed up. Add it from your own site.</p>}
      <label className="flex max-w-2xl cursor-pointer items-start gap-2.5 border-t border-zinc-800 pt-3">
        <input type="checkbox" className="mt-0.5 h-4 w-4 accent-accent-400" checked={!!prefs.youtubePremium} onChange={(e) => setPrefs({ youtubePremium: e.target.checked })} />
        <span>I watch on YouTube with Premium<span className="block text-[12.5px] text-zinc-500">When a lecture is open on YouTube, the lecture clock here can then run at up to 4x.</span></span>
      </label>
    </div>
  )
}
