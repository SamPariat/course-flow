import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/figtree'
import '@fontsource/newsreader/500.css'
import '@fontsource/newsreader/500-italic.css'
import '@fontsource/young-serif/latin-400.css'
import 'katex/dist/katex.min.css'
import './index.css'
import './motion.css'
import './depth.css'
import { App } from './App'
import { autoBackup } from './lib/autoBackup'
import { initMotion } from './lib/motion'
import { installErrorLog } from './lib/errorLog'
import { installOffline } from './lib/offline'
import { warmUpPlatform } from './lib/platform'
import { addBookQuestionsOnce, applySeeds } from './store/seed'
import { HAD_DATA_ON_LOAD, refresh } from './store/store'
import { onBookCatalogLoaded } from './lib/bookQuestions'
import { initSync } from './sync/sync'
import { SYNC_CONFIGURED } from './sync/client'

installErrorLog()
initMotion()
// A new browser starts with the syllabi the owner supplied (once). Resources are added only when the owner sent them (src/data/lectures.ts).
applySeeds(HAD_DATA_ON_LOAD)
// With a Supabase project configured: sign-in, then two-way sync with the account. Otherwise this does nothing.
initSync()
// The questions in the owner's books go into the bank, and the lecture playlists they sent into Learning Resources, once
// (with an account: after its data has loaded).
if (!SYNC_CONFIGURED) void addBookQuestionsOnce()
// Where each book question sits (book, section, reading order) is fetched when a page needs it; the planner and lists
// redraw once it is in, so book sections can be scheduled.
onBookCatalogLoaded(refresh)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)

warmUpPlatform()
// Once the page is up: the week's backup, if you chose a folder for it.
setTimeout(() => void autoBackup(), 15_000)
installOffline()
