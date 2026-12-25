'use client';

import { useTranslations } from 'next-intl';
import { type ReactNode, useRef, useState } from 'react';

import { useClassLink } from '@/features/people/viewmodel/use-class-link';
import { useInvitePeople } from '@/features/people/viewmodel/use-invite-people';
import { useNewLinks } from '@/features/people/viewmodel/use-new-links';
import { usePeopleUpload } from '@/features/people/viewmodel/use-people-upload';
import { SectionCard } from '@/shared/ui/section-card';
import { Segmented } from '@/shared/ui/segmented';

import { InviteClass } from './invite-class';
import { InviteFile } from './invite-file';
import { InviteMany } from './invite-many';
import { InviteOne } from './invite-one';
import { LinksOnce } from './links-once';

const ROWS = '[data-actions-of]';
const FIELDS = 'input, textarea';

/**
 * The ways to let somebody in. What each way was told is kept here, not in its panel, so that changing to another one
 * does not lose track of what is still on its way.
 */
export function InvitePanel() {
  type How = 'class' | 'file' | 'many' | 'one';
  const t = useTranslations('admin');
  const one = useInvitePeople();
  const many = useInvitePeople();
  const upload = usePeopleUpload();
  const classLink = useClassLink();
  const { invites, doneInvites } = useNewLinks();
  const [how, setHow] = useState<How>('one');
  const [addresses, setAddresses] = useState('');
  const panelRef = useRef<HTMLDivElement>(null);
  const ways: readonly How[] = classLink.isOffered ? ['one', 'many', 'file', 'class'] : ['one', 'many', 'file'];
  const panels: Record<How, ReactNode> = {
    one: <InviteOne invite={one} />,
    many: <InviteMany invite={many} text={addresses} onText={setAddresses} />,
    file: <InviteFile upload={upload} />,
    class: <InviteClass classLink={classLink} />,
  };
  return (
    <SectionCard title={t('invite.title')} isSpaced>
      <Segmented<How>
        label={t('invite.how')}
        value={how}
        options={ways.map((way) => ({ value: way, label: t(`invite.${way}`) }))}
        onChange={setHow}
      />
      <LinksOnce
        links={invites}
        onDone={() => {
          // The button that has the focus goes away with the links: back to the row they were made from, or else to the
          // first field of the form.
          const from = invites.every((link) => link.fromPersonId !== undefined)
            ? invites.at(-1)?.fromPersonId
            : undefined;
          const row = [...document.querySelectorAll<HTMLElement>(ROWS)].find(
            (cell) => cell.dataset['actionsOf'] === from,
          );
          const next = row?.querySelector('button') ?? panelRef.current?.querySelector<HTMLElement>(FIELDS);
          next?.focus();
          doneInvites();
          if (one.hasInvited) one.startAgain();
          if (many.hasInvited) {
            setAddresses('');
            many.startAgain();
          }
          if (upload.hasInvited) upload.clear();
        }}
      />
      <div ref={panelRef}>{panels[how]}</div>
    </SectionCard>
  );
}
