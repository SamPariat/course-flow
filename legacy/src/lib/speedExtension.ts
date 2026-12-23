/**
 * CourseFlow Speed as a download from CourseFlow itself: the files in extension/, with this site's address already on its
 * list, so there is nothing to type after installing it. Loaded only when the download is asked for.
 */
import manifest from '../../extension/manifest.json?raw'
import sites from '../../extension/sites.js?raw'
import speed from '../../extension/speed.js?raw'
import optionsPage from '../../extension/options.html?raw'
import options from '../../extension/options.js?raw'
import icon from '../../extension/icon.png?inline'
import { withSite } from './playerSpeed'
import { zip } from './zip'

export function speedExtension(origin: string): Uint8Array<ArrayBuffer> {
  const text = (s: string) => new TextEncoder().encode(s)
  // At the top of the file, not in a folder: unzipping makes the folder, and that is the one to choose.
  return zip([
    { name: 'manifest.json', data: text(manifest) },
    { name: 'sites.js', data: text(withSite(sites, origin)) },
    { name: 'speed.js', data: text(speed) },
    { name: 'options.html', data: text(optionsPage) },
    { name: 'options.js', data: text(options) },
    { name: 'icon.png', data: Uint8Array.from(atob(icon.split(',')[1]), (c) => c.charCodeAt(0)) },
  ])
}
