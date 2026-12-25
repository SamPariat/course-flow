'use client';

import { ArrowLeft, ExternalLink } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';

import { NotFoundContent } from '@/features/shell/view/not-found-content';
import { ProblemNote } from '@/features/syllabus/view/problem-note';
import { Badge } from '@/shared/ui/badge';
import { buttonClass } from '@/shared/ui/button';
import { Markdown } from '@/shared/ui/markdown/markdown';
import { PageHeader } from '@/shared/ui/page-header';

import type { LibraryItem } from '../viewmodel/use-library';
import { useMaterialStatus, useNote } from '../viewmodel/use-material';

import { StatusSelect } from './status-select';

const LIBRARY = '/classroom?tab=library';

function Note({ note }: { readonly note: LibraryItem & { readonly markdown: string | null } }) {
  const t = useTranslations('classroom');
  const { status, setStatus, errorCode } = useMaterialStatus(note);
  return (
    <div>
      <PageHeader
        eyebrow={
          <Link href={LIBRARY} className="inline-flex items-center gap-1 hover:underline">
            <ArrowLeft size={13} aria-hidden /> {t('material.back')}
          </Link>
        }
        title={
          <span className="break-words" translate="no">
            {note.title}
          </span>
        }
        description={
          <span className="flex flex-wrap items-center gap-2">
            <span className="min-w-0 break-words" translate="no">
              {note.course.name}
            </span>
            <Badge tone="blue">{t('library.fromCourse')}</Badge>
          </span>
        }
        actions={<StatusSelect title={note.title} value={status} onChange={setStatus} />}
      />
      <ProblemNote code={errorCode} />
      <article className="card card-pad min-w-0">
        {note.url === null ? (
          <Markdown text={note.markdown ?? ''} />
        ) : (
          <a href={note.url} target="_blank" rel="noopener noreferrer" className={buttonClass('primary')}>
            {t('material.open')} <ExternalLink size={13} aria-hidden />
          </a>
        )}
      </article>
    </div>
  );
}

/** One note: `?id=…`. */
export function MaterialPage() {
  const t = useTranslations('classroom');
  const id = useSearchParams().get('id') ?? '';
  const { note, isGone, errorCode, retry } = useNote(id);
  if (isGone) return <NotFoundContent />;
  if (errorCode !== undefined)
    return <ProblemNote code={errorCode} retryLabel={t('material.tryAgain')} onRetry={retry} />;
  if (note === undefined)
    return (
      <p role="status" className="py-10 text-center text-[13.5px] text-zinc-500">
        {t('material.loading')}
      </p>
    );
  return <Note key={note.id} note={note} />;
}
