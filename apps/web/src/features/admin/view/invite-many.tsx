'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';

import type { useInvitePeople } from '@/features/people/viewmodel/use-invite-people';
import { Button } from '@/shared/ui/button';
import { Field } from '@/shared/ui/field';
import { TextArea } from '@/shared/ui/text-input';

import { CourseChoices } from './course-choices';
import { ProblemNote } from './problem-note';

interface InviteManyProps {
  readonly invite: ReturnType<typeof useInvitePeople>;
  readonly text: string;
  onText(text: string): void;
}

/** A pasted list of addresses. */
export function InviteMany({ invite, text, onText }: Readonly<InviteManyProps>) {
  const t = useTranslations('admin');
  const [courseIds, setCourseIds] = useState<string[]>([]);
  const wrong = invite.wrongAddresses.join(', ');

  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        invite.inviteList(text, courseIds);
      }}
    >
      <Field label={t('invite.addresses')} hint={t('invite.addressesHint')}>
        {(control) => (
          <TextArea
            {...control}
            rows={5}
            value={text}
            onChange={(event) => {
              onText(event.target.value);
            }}
          />
        )}
      </Field>
      {wrong !== '' && (
        <p role="alert" className="text-[12.5px] break-all text-bad">
          {t('invite.wrong', { list: wrong })}
        </p>
      )}
      <CourseChoices value={courseIds} onChange={setCourseIds} />
      <Button type="submit" variant="primary" disabled={invite.isPending || text.trim() === ''}>
        {invite.isPending ? t('invite.sending') : t('invite.sendMany')}
      </Button>
      <ProblemNote code={invite.errorCode} />
    </form>
  );
}
