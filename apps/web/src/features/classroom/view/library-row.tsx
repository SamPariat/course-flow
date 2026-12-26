'use client';

import { ExternalLink, FileText, Globe, Image as ImageIcon, NotebookText, Presentation } from 'lucide-react';
import Link from 'next/link';
import { useTranslations } from 'next-intl';

import { ProblemNote } from '@/features/syllabus/view/problem-note';
import { Badge } from '@/shared/ui/badge';

import type { LibraryItem } from '../viewmodel/use-library';
import { useMaterialStatus } from '../viewmodel/use-material';

import { StatusSelect } from './status-select';

const NOTE_PAGE = '/classroom/material';
const icons = { NOTE: NotebookText, PDF: FileText, SLIDES: Presentation, IMAGE: ImageIcon, PAGE: Globe };

/** One piece of course material as a compact row. */
export function LibraryRow({ item }: { readonly item: LibraryItem }) {
  const t = useTranslations('classroom');
  const { status, setStatus, errorCode } = useMaterialStatus(item);
  const Icon = icons[item.kind];
  const title = `text-[13.5px] font-medium break-words hover:underline ${status === 'COMPLETED' ? 'text-zinc-400' : 'text-zinc-100'}`;
  return (
    <li className="group">
      <div className="flex items-start gap-2.5 px-3 py-2 hover:bg-white/[0.02]">
        <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center text-zinc-500">
          <Icon size={15} strokeWidth={1.75} aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2">
            {item.url === null ? (
              <Link href={{ pathname: NOTE_PAGE, query: { id: item.id } }} className={title}>
                <span translate="no">{item.title}</span>
              </Link>
            ) : (
              <a
                href={item.url}
                target="_blank"
                rel="noopener noreferrer"
                className={`inline-flex min-w-0 items-center gap-1 ${title}`}
              >
                <span translate="no">{item.title}</span>
                <ExternalLink size={11} aria-hidden className="shrink-0 text-zinc-500" />
              </a>
            )}
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[12px] text-zinc-500">
            <span>{t(`kinds.${item.kind}`)}</span>
            <span className="max-w-80 truncate" translate="no">
              {item.course.name}
            </span>
            <Badge tone="blue">{t('library.fromCourse')}</Badge>
          </div>
          <ProblemNote code={errorCode} />
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          <StatusSelect title={item.title} value={status} onChange={setStatus} />
        </div>
      </div>
    </li>
  );
}
