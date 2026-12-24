'use client';

import { useTranslations } from 'next-intl';

import { useInvites } from '@/features/people/viewmodel/use-invites';
import { Badge } from '@/shared/ui/badge';
import { Button } from '@/shared/ui/button';
import { useConfirm } from '@/shared/ui/confirm';
import { SectionCard } from '@/shared/ui/section-card';
import { Spinner } from '@/shared/ui/spinner';
import { Table } from '@/shared/ui/table';

import { adminWords } from '../viewmodel/admin-words';

import { ProblemNote } from './problem-note';

export function InviteList() {
  const t = useTranslations('admin');
  const { invites, isLoading, revoke, revokingId, retry, errorCode } = useInvites();
  const shouldGoOn = useConfirm();

  const ask = (id: string, name: string) => {
    void shouldGoOn({
      title: t('ask.revokeTitle', { name }),
      message: t('ask.revokeBody'),
      confirmLabel: t('ask.revokeConfirm'),
      danger: true,
    }).then((isYes) => {
      if (isYes) revoke(id);
    });
  };

  return (
    <SectionCard title={t('invites.title')} isSpaced>
      <ProblemNote code={errorCode} />
      {retry !== undefined && (
        <Button size="sm" onClick={retry}>
          {t('retry')}
        </Button>
      )}
      {isLoading && <Spinner />}
      {invites?.length === 0 && <p className="hint">{t('invites.none')}</p>}
      {invites !== undefined && invites.length > 0 && (
        <Table
          label={t('invites.title')}
          columns={[
            t('invites.who'),
            t('invites.kind'),
            t('invites.state'),
            t('invites.uses'),
            t('invites.expires'),
            t('columns.actions'),
          ]}
        >
          {invites.map((invite) => {
            const name = invite.email ?? invite.label ?? '';
            return (
              <tr key={invite.id}>
                <th scope="row" data-main translate="no" className="font-normal break-all !whitespace-normal">
                  {name}
                </th>
                <td data-label={t('invites.kind')}>{t(`invites.kinds.${invite.kind}`)}</td>
                <td data-label={t('invites.state')}>
                  <Badge tone={invite.state === 'OPEN' ? 'green' : 'neutral'}>
                    {t(`invites.states.${invite.state}`)}
                  </Badge>
                </td>
                <td data-label={t('invites.uses')} className="num">
                  {t('invites.used', { uses: invite.uses, max: invite.maxUses })}
                </td>
                <td data-label={t('invites.expires')} className="num text-zinc-400">
                  <span translate="no">{adminWords.day(invite.expiresAt)}</span>
                </td>
                <td>
                  {invite.state === 'OPEN' && (
                    <Button
                      size="sm"
                      variant="ghost"
                      aria-label={t('invites.revokeFor', { name })}
                      disabled={revokingId === invite.id}
                      onClick={() => {
                        ask(invite.id, name);
                      }}
                    >
                      {t('invites.revoke')}
                    </Button>
                  )}
                </td>
              </tr>
            );
          })}
        </Table>
      )}
    </SectionCard>
  );
}
