import { Compass } from 'lucide-react'
import { ButtonLink } from '../components/ui/Button'
import { EmptyState } from '../components/ui/Primitives'

export function NotFound({ what = 'page' }: { what?: string }) {
  return (
    <div className="py-10">
      <h1 className="sr-only">This {what} does not exist</h1>
      <EmptyState icon={<Compass size={20} />} title={`This ${what} does not exist`} action={<ButtonLink to="/">Go to dashboard</ButtonLink>}>
        It may have been removed, or the link is incomplete.
      </EmptyState>
    </div>
  )
}
