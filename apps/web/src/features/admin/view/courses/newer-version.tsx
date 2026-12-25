'use client';

import { useTranslations } from 'next-intl';

import type { MaterialText } from '@/features/courses/viewmodel/use-material-item';
import { Button } from '@/shared/ui/button';
import { useFocusOn } from '@/shared/ui/use-focus-on';

interface NewerVersionProps {
  readonly newer: MaterialText | 'gone';
  onUse(): void;
  onKeep(): void;
}

/** Somebody else changed or deleted what is being written. Theirs is shown beside what was typed, which is kept. */
export function NewerVersion(props: Readonly<NewerVersionProps>) {
  const { newer } = props;
  const t = useTranslations('courses');
  const ref = useFocusOn<HTMLDivElement>(newer === 'gone' ? newer : newer.version);
  return (
    <div ref={ref} role="alert" tabIndex={-1} className="card card-pad space-y-2 border-amber-600/70">
      <p className="text-[13px] text-zinc-100">{newer === 'gone' ? t('editor.gone') : t('editor.conflict')}</p>
      {newer !== 'gone' && (
        <>
          <p className="label">{t('editor.theirs')}</p>
          <div translate="no" className="max-h-40 overflow-y-auto text-[13px] wrap-anywhere text-zinc-300">
            <p className="font-semibold">{newer.title}</p>
            <p className="whitespace-pre-wrap">{newer.url ?? newer.markdown}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              onClick={() => {
                props.onUse();
              }}
            >
              {t('editor.useNewer')}
            </Button>
            <Button
              size="sm"
              onClick={() => {
                props.onKeep();
              }}
            >
              {t('editor.keepMine')}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
