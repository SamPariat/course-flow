import { createHashRouter, Navigate, redirect, RouterProvider, useSearchParams } from 'react-router-dom'
import { AppLayout } from './components/layout/AppLayout'
import { RouteError } from './components/ErrorBoundary'
import { ToastProvider } from './components/ui/Toast'
import { ConfirmProvider } from './components/ui/Dialog'
import { SyncGate } from './components/account/SyncGate'
import { Subjects } from './pages/Subjects'
import { AllTopics } from './pages/AllTopics'
import { SearchPage } from './pages/SearchPage'
import { NotFound } from './pages/NotFound'

/** Heavier pages (charts, maths, markdown) load when first opened. */
const page = <T, K extends keyof T>(load: () => Promise<T>, name: K) => () => load().then((m) => ({ Component: m[name] as React.ComponentType }))

// Hash routing: the app is static files, so every route must work without a server.
/** The old Learning Resources address: the same page now lives inside Course Classroom. */
function ResourcesRedirect() {
  const [p] = useSearchParams()
  const n = new URLSearchParams(p)
  const tab = n.get('tab')
  n.delete('tab')
  n.set('view', tab === 'lectures' ? 'playlists' : tab === 'bookmarks' ? 'bookmarks' : 'library')
  if (!tab) n.set('view', 'playlists')
  return <Navigate to={`/classroom?${n.toString()}`} replace />
}

/**
 * The homepage is where the site starts: opening it at its own address always shows the welcome page first. Once you are
 * in, reloading the same tab keeps you where you are, and a link to a page inside opens that page.
 * Automated browsers (tests) skip it, so they can open any page directly.
 */
let entered = false
const ENTERED_KEY = 'courseflow_entered'
const homeLoader = ({ request }: { request: Request }) => {
  const first = !entered
  entered = true
  let before = false
  try {
    before = sessionStorage.getItem(ENTERED_KEY) === '1'
    sessionStorage.setItem(ENTERED_KEY, '1')
  } catch { /* storage unavailable: the homepage shows once per page load */ }
  if (!first || before || navigator.webdriver || new URL(request.url).pathname !== '/') return null
  return redirect('/welcome')
}

const router = createHashRouter([
  { path: '/welcome', loader: () => { entered = true; return null }, lazy: page(() => import('./pages/Landing'), 'Landing'), errorElement: <RouteError /> },
  {
    path: '/',
    loader: homeLoader,
    // With accounts on, the app asks for sign-in here; the welcome page above stays open to anyone.
    element: (
      <SyncGate>
        <AppLayout />
      </SyncGate>
    ),
    errorElement: <RouteError />,
    children: [
      { index: true, lazy: page(() => import('./pages/Dashboard'), 'Dashboard') },
      { path: 'dashboard', element: <Navigate to="/" replace /> },
      { path: 'subjects', element: <Subjects /> },
      { path: 'subjects/:subjectId', lazy: page(() => import('./pages/SubjectPage'), 'SubjectPage') },
      { path: 'subjects/:subjectId/import', lazy: page(() => import('./pages/SyllabusImport'), 'SyllabusImport') },
      { path: 'topics', element: <AllTopics /> },
      { path: 'topics/:topicId', lazy: page(() => import('./pages/TopicPage'), 'TopicPage') },
      { path: 'topics/:topicId/edit', lazy: page(() => import('./pages/TopicEdit'), 'TopicEdit') },
      { path: 'questions', lazy: page(() => import('./pages/QuestionBank'), 'QuestionBank') },
      { path: 'questions/:questionId', lazy: page(() => import('./pages/QuestionDetail'), 'QuestionDetail') },
      { path: 'practice', lazy: page(() => import('./pages/Practice'), 'Practice') },
      { path: 'mock', lazy: page(() => import('./pages/MockTest'), 'MockTest') },
      { path: 'rescue', lazy: page(() => import('./pages/ExamRescue'), 'ExamRescue') },
      { path: 'resources', element: <ResourcesRedirect /> },
      { path: 'classroom', lazy: page(() => import('./pages/CourseClassroom'), 'CourseClassroom') },
      { path: 'bookmarks', element: <Navigate to="/classroom?view=bookmarks" replace /> },
      { path: 'course-planner', lazy: page(() => import('./pages/CoursePlanner'), 'CoursePlanner') },
      { path: 'planner', lazy: page(() => import('./pages/Planner'), 'Planner') },
      { path: 'planner/new', lazy: page(() => import('./pages/PlanNew'), 'PlanNew') },
      { path: 'planner/:planId', lazy: page(() => import('./pages/Planner'), 'Planner') },
      { path: 'analytics', lazy: page(() => import('./pages/Analytics'), 'Analytics') },
      { path: 'group', lazy: page(() => import('./pages/Group'), 'Group') },
      { path: 'settings', lazy: page(() => import('./pages/Settings'), 'Settings') },
      { path: 'search', element: <SearchPage /> },
      { path: '*', element: <NotFound /> },
    ],
  },
])

export function App() {
  return (
    <ToastProvider>
      <ConfirmProvider>
        <RouterProvider router={router} />
      </ConfirmProvider>
    </ToastProvider>
  )
}
