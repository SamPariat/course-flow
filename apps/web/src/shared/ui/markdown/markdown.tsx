'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';

import { MarkdownRenderer, type TexEngine } from './markdown-renderer';

interface MarkdownProps {
  readonly text: string;
  readonly className?: string;
  /** Only for what the reader wrote. Everything else is somebody else's, and is kept to its own box. */
  readonly isOwn?: boolean;
}

/** Keeps drawings and maths inside the note's own box, with room left for the outline of a link at its edge. */
const OWN_BOX = 'relative isolate [overflow:clip] [overflow-clip-margin:4px]';

/** KaTeX, once a text with maths is shown. Until then, and if it cannot be fetched, the maths stays as written. */
function useTex(isNeeded: boolean): TexEngine | undefined {
  const [engine, setEngine] = useState<{ readonly tex: TexEngine }>();
  useEffect(() => {
    if (!isNeeded || engine !== undefined) return;
    let isGone = false;
    const load = async () => {
      try {
        const { katex } = await import('./katex-engine');
        if (!isGone) setEngine({ tex: katex });
      } catch {
        // The note is readable without it.
      }
    };
    void load();
    return () => {
      isGone = true;
    };
  }, [isNeeded, engine]);
  return engine?.tex;
}

/** Markdown with $maths$. The HTML is cleaned by `MarkdownRenderer`, and put on the page as the nodes it made. */
export function Markdown({ text, className = '', isOwn = false }: MarkdownProps) {
  const t = useTranslations('ui');
  const ref = useRef<HTMLDivElement>(null);
  const tex = useTex(MarkdownRenderer.hasMaths(text));

  useLayoutEffect(() => {
    const renderer = new MarkdownRenderer(location, {
      isOwn,
      tex,
      pictureLabel: (alt, host) =>
        alt === '' ? t('showPicture', { host }) : t('showNamedPicture', { name: alt, host }),
    });
    ref.current?.replaceChildren(renderer.render(text));
  }, [text, isOwn, tex, t]);

  return <div ref={ref} translate="no" className={`md ${isOwn ? '' : OWN_BOX} ${className}`} />;
}
