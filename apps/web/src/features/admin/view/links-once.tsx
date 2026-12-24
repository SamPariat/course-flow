'use client';

import { Copy, Download } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef } from 'react';

import type { useNewLinks } from '@/features/people/viewmodel/use-new-links';
import { Button } from '@/shared/ui/button';
import { TextInput } from '@/shared/ui/text-input';

import { adminWords } from '../viewmodel/admin-words';
import { useLinkSharing } from '../viewmodel/use-link-sharing';

interface LinksOnceProps {
  readonly links: ReturnType<typeof useNewLinks>['invites'];
  /** What opening one of these does, where that is not plain from where it was made. */
  readonly note?: string;
  onDone(): void;
}

/** Links that are shown this once. */
export function LinksOnce(props: Readonly<LinksOnceProps>) {
  const { links } = props;
  const t = useTranslations('admin');
  const sharing = useLinkSharing();
  // New links can be far from the button that made them, and are shown only now. Not when one goes, or when the page is
  // opened again with links still on it.
  const headingRef = useRef<HTMLHeadingElement>(null);
  const knownRef = useRef(new Set(links.map((link) => link.url)));
  useEffect(() => {
    const isNew = links.some((link) => !knownRef.current.has(link.url));
    knownRef.current = new Set(links.map((link) => link.url));
    if (isNew) headingRef.current?.focus();
  }, [links]);
  const headingId = useId();
  if (links.length === 0) return null;
  return (
    <section aria-labelledby={headingId} className="card card-pad mt-3 space-y-3">
      <h3 id={headingId} ref={headingRef} tabIndex={-1} className="section-title outline-none">
        {t('links.title')}
      </h3>
      <p className="text-[13px] text-amber-300">{t('links.once')}</p>
      {props.note !== undefined && <p className="hint">{props.note}</p>}
      <ul className="space-y-2">
        {links.map((link) => (
          <li key={link.url} className="flex flex-wrap items-center gap-2">
            <label className="w-full text-[12.5px] wrap-anywhere text-zinc-300" htmlFor={link.url}>
              <span translate="no">{t('links.for', { name: link.name })}</span>
              <span className="hint ml-2">{t('links.until', { date: adminWords.dayAndTime(link.expiresAt) })}</span>
            </label>
            <TextInput
              id={link.url}
              readOnly
              translate="no"
              className="min-w-0 flex-1"
              value={link.url}
              onFocus={(event) => {
                event.target.select();
              }}
            />
            <Button
              icon={<Copy size={14} aria-hidden />}
              aria-label={t('links.copyFor', { name: link.name })}
              onClick={() => {
                sharing.copy(link.url);
              }}
            >
              {sharing.copied === link.url ? t('links.copied') : t('links.copy')}
            </Button>
            {sharing.refused === link.url && (
              <p role="alert" className="w-full text-[12.5px] text-bad">
                {t('links.notCopied')}
              </p>
            )}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button
          icon={<Download size={14} aria-hidden />}
          onClick={() => {
            sharing.download([t('links.name'), t('links.email'), t('links.link'), t('links.expires')], links);
          }}
        >
          {t('links.download')}
        </Button>
        <Button
          variant="primary"
          onClick={() => {
            props.onDone();
          }}
        >
          {t('links.done')}
        </Button>
      </div>
    </section>
  );
}
