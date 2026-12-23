import { useState } from 'react'

/** A lecture's own YouTube picture. Where it cannot load, it leaves no gap. */
export function Thumb({ yt, className = '' }: { yt: string; className?: string }) {
  const [state, setState] = useState<'wait' | 'ok' | 'gone'>('wait')
  if (state === 'gone') return null
  return (
    <img
      src={`https://i.ytimg.com/vi/${encodeURIComponent(yt)}/mqdefault.jpg`}
      alt=""
      loading="lazy"
      referrerPolicy="no-referrer"
      onLoad={(e) => setState(e.currentTarget.naturalWidth > 120 ? 'ok' : 'gone')}
      onError={() => setState('gone')}
      className={state === 'ok' ? `shrink-0 bg-black object-cover ${className}` : 'absolute h-px w-px opacity-0'}
    />
  )
}
