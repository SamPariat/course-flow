import { useSearchParams } from 'react-router-dom'
import { loadGroup, useGroup } from '../sync/group'
import { PageHeader, Tabs, EmptyState } from '../components/ui/Primitives'
import { Button } from '../components/ui/Button'
import { Announcements } from '../components/group/Announcements'
import { Courses } from '../components/group/Courses'
import { Tests } from '../components/group/Tests'
import { Members } from '../components/group/Members'

type Tab = 'announcements' | 'tests' | 'courses' | 'members'

/** The owner and the people on the list: announcements, assigned tests, shared courses and (owner only) members. */
export function Group() {
  const { userId, role, data, error } = useGroup()
  const [params, setParams] = useSearchParams()
  const wanted = params.get('tab') as Tab | null
  const owner = role === 'owner'
  const tabs: { value: Tab; label: string }[] = [
    { value: 'announcements', label: 'Announcements' },
    { value: 'tests', label: 'Tests' },
    { value: 'courses', label: 'Courses' },
    ...(owner ? [{ value: 'members' as const, label: 'Members' }] : []),
  ]
  const tab = tabs.some((t) => t.value === wanted) ? wanted! : 'announcements'

  return (
    <div>
      <PageHeader
        title="Group"
        description={owner ? 'What you share with the people on your list. They never see each other’s study data, and neither do you.' : 'From the owner of this copy of CourseFlow. Your own study data stays private to you.'}
        actions={role && userId ? <Button size="sm" variant="ghost" onClick={() => void loadGroup(userId)}>Refresh</Button> : undefined}
      />
      {!role ? (
        <EmptyState title="Group features are not set up">
          They need account sync and the group migration (supabase/migrations/001_group.sql, described in SETUP.md).
        </EmptyState>
      ) : (
        <>
          <Tabs value={tab} tabs={tabs} onChange={(v) => setParams({ tab: v }, { replace: true })} />
          {error && <p role="alert" className="mt-3 text-[13px] text-bad">Could not load: {error}</p>}
          <div className="mt-4">
            <h2 className="sr-only">{tabs.find((t) => t.value === tab)!.label}</h2>
            {!data ? (
              <p className="text-[13px] text-zinc-500">{error ? '' : 'Loading…'}</p>
            ) : tab === 'announcements' ? (
              <Announcements items={data.announcements} owner={owner} />
            ) : tab === 'courses' ? (
              <Courses items={data.courses} owner={owner} />
            ) : tab === 'tests' ? (
              <Tests items={data.assignments} results={data.results} owner={owner} userId={userId!} />
            ) : (
              <Members items={data.members} />
            )}
          </div>
        </>
      )}
    </div>
  )
}
