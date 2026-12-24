'use client';

import { useTranslations } from 'next-intl';
import { useRef } from 'react';

import type { usePeopleUpload } from '@/features/people/viewmodel/use-people-upload';
import { useErrorWords } from '@/features/session/viewmodel/use-error-words';
import { Badge } from '@/shared/ui/badge';
import { Button } from '@/shared/ui/button';
import { Field } from '@/shared/ui/field';
import { Spinner } from '@/shared/ui/spinner';
import { Table } from '@/shared/ui/table';

import { ProblemNote } from './problem-note';

/** A CSV of people: what each line would do, then inviting the lines that are right. */
export function InviteFile({ upload }: { readonly upload: ReturnType<typeof usePeopleUpload> }) {
  const t = useTranslations('admin');
  const words = useErrorWords();
  const { rows } = upload;
  const fileRef = useRef<HTMLInputElement>(null);

  return (
    <div className="space-y-3">
      <Field label={t('invite.fileLabel')} hint={t('invite.fileHint')}>
        {(control) => (
          <input
            {...control}
            ref={fileRef}
            type="file"
            accept=".csv,text/csv"
            className="field"
            onChange={(event) => {
              const input = event.target;
              const [file] = input.files ?? [];
              // Emptied, so that choosing the same file again after correcting it reads it again.
              input.value = '';
              if (file !== undefined) void upload.choose(file);
            }}
          />
        )}
      </Field>
      {upload.fileError !== undefined && (
        <p role="alert" className="text-[12.5px] text-bad">
          {words.field([upload.fileError])}
        </p>
      )}
      {upload.isUnreadable && (
        <p role="alert" className="text-[12.5px] text-bad">
          {t('invite.unreadable')}
        </p>
      )}
      <ProblemNote code={upload.errorCode} />
      {upload.retry !== undefined && (
        <Button size="sm" onClick={upload.retry}>
          {t('retry')}
        </Button>
      )}
      {upload.refusal !== undefined && (
        <p role="alert" className="text-[12.5px] text-bad">
          {t(`invite.${upload.refusal}`)}
        </p>
      )}
      {upload.isReading && upload.errorCode === undefined && (
        <p className="flex items-center gap-2 text-[13px] text-zinc-400">
          <Spinner /> {t('invite.reading')}
        </p>
      )}
      {rows !== undefined && !upload.hasInvited && (
        <>
          <Table
            label={t('invite.preview')}
            columns={[t('invite.line'), t('invite.email'), t('invite.name'), t('invite.courses'), t('invite.problems')]}
          >
            {rows.map((row) => (
              <tr key={row.line}>
                <td data-label={t('invite.line')} className="num text-zinc-500">
                  {row.line}
                </td>
                <td data-main translate="no" className="break-all">
                  {/* A line that could not be read comes with nothing in it. */}
                  {row.email === '' ? (
                    <span translate="yes" className="text-zinc-500">
                      {t('invite.noAddress')}
                    </span>
                  ) : (
                    row.email
                  )}
                </td>
                <td data-label={t('invite.name')} translate="no">
                  {row.displayName}
                </td>
                <td data-label={t('invite.courses')} translate="no">
                  {row.courses.map((course) => course.name).join(', ')}
                </td>
                <td data-label={t('invite.problems')} className="!h-auto">
                  <span className="flex flex-wrap gap-1">
                    {row.problems.length === 0 && <Badge tone="green">{t('invite.ready')}</Badge>}
                    {row.problems.map((found) => (
                      // Wraps rather than pushes the page wider; short ones look as before.
                      <Badge key={found} tone="red" className="h-auto! min-h-5 whitespace-normal!">
                        {t(`problems.${found}`)}
                      </Badge>
                    ))}
                  </span>
                </td>
              </tr>
            ))}
          </Table>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              disabled={upload.readyCount === 0 || upload.isInviting}
              onClick={() => {
                upload.inviteAll();
              }}
            >
              {upload.isInviting ? t('invite.sending') : t('invite.inviteReady', { count: upload.readyCount })}
            </Button>
            <Button
              variant="ghost"
              onClick={() => {
                // This button goes away with the table.
                fileRef.current?.focus();
                upload.clear();
              }}
            >
              {t('invite.clear')}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}
