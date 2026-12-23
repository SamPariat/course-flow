import { Component, useEffect, type ErrorInfo, type ReactNode } from 'react'
import { recordError } from '../lib/errorLog'
import { useRouteError } from 'react-router-dom'
import { TriangleAlert } from 'lucide-react'

function ErrorView({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div role="alert" className="mx-auto my-16 max-w-lg rounded-xl border border-red-200 bg-red-50 p-6 text-center dark:border-red-500/30 dark:bg-red-500/10">
      <TriangleAlert className="mx-auto mb-3 text-red-600 dark:text-red-400" size={22} />
      <h2 className="text-base font-semibold">Something went wrong on this page</h2>
      <p className="mt-1.5 text-sm text-zinc-600 dark:text-zinc-300">Your saved data is not affected. {message}</p>
      <div className="mt-4 flex justify-center gap-2">
        {onRetry && (
          <button className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm font-medium dark:border-zinc-700 dark:bg-zinc-900" onClick={onRetry}>
            Try again
          </button>
        )}
        <a className="rounded-lg bg-accent-600 px-3 py-1.5 text-sm font-semibold text-white" href="#/">
          Go to dashboard
        </a>
      </div>
    </div>
  )
}

export class ErrorBoundary extends Component<{ children: ReactNode }, { error?: Error }> {
  state: { error?: Error } = {}
  static getDerivedStateFromError(error: Error) {
    return { error }
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('CourseFlow page error', error, info.componentStack)
    recordError(error)
  }
  render() {
    if (this.state.error) return <ErrorView message={this.state.error.message} onRetry={() => this.setState({ error: undefined })} />
    return this.props.children
  }
}

export function RouteError() {
  const err = useRouteError() as { message?: string; statusText?: string } | undefined
  useEffect(() => recordError(err), [err])
  return <ErrorView message={err?.message ?? err?.statusText ?? 'Unknown error.'} />
}
