import type { DetailedHTMLProps, HTMLAttributes } from 'react'

type ClaudeElement = DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement>

/** Share, comment and presence controls drawn by the Claude artifact host (they render nothing elsewhere). */
declare module 'react' {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace JSX {
    interface IntrinsicElements {
      'claude-share': ClaudeElement
      'claude-comment': ClaudeElement
      'claude-people': ClaudeElement
    }
  }
}
