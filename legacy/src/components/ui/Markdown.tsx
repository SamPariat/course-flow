import { memo } from 'react'
import { renderMarkdown, renderTex } from '../../lib/markdown'

/** Renders Markdown with $maths$; the HTML is sanitised in lib/markdown. */
export const Markdown = memo(function Markdown({ text, className = '' }: { text: string; className?: string }) {
  return <div className={`md ${className}`} dangerouslySetInnerHTML={{ __html: renderMarkdown(text) }} />
})

export const Tex = memo(function Tex({ latex, display = false, className = '' }: { latex: string; display?: boolean; className?: string }) {
  return <span className={className} dangerouslySetInnerHTML={{ __html: renderTex(latex, display) }} />
})
