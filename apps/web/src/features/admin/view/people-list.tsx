'use client';

import { useTranslations } from 'next-intl';
import { useRef } from 'react';

import { useNewLinks } from '@/features/people/viewmodel/use-new-links';
import { usePeopleList } from '@/features/people/viewmodel/use-people-list';
import { usePersonActions } from '@/features/people/viewmodel/use-person-actions';
import { Badge } from '@/shared/ui/badge';
import { Button } from '@/shared/ui/button';
import { useConfirm } from '@/shared/ui/confirm';
import { RowMenu, type RowMenuItem } from '@/shared/ui/row-menu';
import { SearchField } from '@/shared/ui/search-field';
import { SectionCard } from '@/shared/ui/section-card';
import { Spinner } from '@/shared/ui/spinner';
import { Table } from '@/shared/ui/table';

import { adminWords } from '../viewmodel/admin-words';
import { useAdminAccess } from '../viewmodel/use-admin-access';

import { LinksOnce } from './links-once';
import { ProblemNote } from './problem-note';
import { UnconfirmedMark } from './unconfirmed-mark';

const COLUMNS = ['person', 'role', 'status', 'courses', 'lastSeen', 'actions'] as const;

/** Everybody with an account, and what the owner can do to each. */
export function PeopleList() {
  type Person = ReturnType<typeof usePeopleList>['people'][number];
  type Ask = 'remove' | 'signOut' | 'suspend';
  const t = useTranslations('admin');
  const list = usePeopleList();
  const actions = usePersonActions();
  const shouldGoOn = useConfirm();
  const { viewerId } = useAdminAccess('managePeople');
  const { signIns, doneSignIns } = useNewLinks();
  const searchRef = useRef<HTMLInputElement>(null);

  const ask = (what: Ask, person: Person, run: () => void) => {
    const name = person.displayName;
    const words = {
      signOut: {
        title: t('ask.signOutTitle', { name }),
        message: t('ask.signOutBody'),
        confirmLabel: t('ask.signOutConfirm'),
      },
      suspend: {
        title: t('ask.suspendTitle', { name }),
        message: t('ask.suspendBody'),
        confirmLabel: t('ask.suspendConfirm'),
      },
      remove: {
        title: t('ask.removeTitle', { name }),
        message: t('ask.removeBody'),
        confirmLabel: t('ask.removeConfirm'),
      },
    };
    void shouldGoOn({
      ...words[what],
      danger: true,
    }).then((isYes) => {
      if (isYes) run();
    });
  };

  const itemsFor = (person: Person): RowMenuItem[] => {
    const signInLink = {
      label: t('signInLink'),
      onSelect: () => {
        actions.createSignInLink(person);
      },
    };
    const personalLink = {
      label: t('personalLink'),
      onSelect: () => {
        actions.sendPersonalLink(person);
      },
    };
    const links = person.emailConfirmed ? [signInLink] : [personalLink, signInLink];
    // The API refuses the others on yourself, so they are not offered.
    if (person.id === viewerId) return links;
    const isSuspended = person.status === 'SUSPENDED';
    return [
      ...links,
      {
        label: t('signOut'),
        onSelect: () => {
          ask('signOut', person, () => {
            actions.signOut(person);
          });
        },
      },
      {
        label: isSuspended ? t('restore') : t('suspend'),
        onSelect: () => {
          if (isSuspended) actions.restore(person);
          else {
            ask('suspend', person, () => {
              actions.suspend(person);
            });
          }
        },
      },
      {
        label: t('remove'),
        danger: true,
        onSelect: () => {
          ask('remove', person, () => {
            actions.remove(person);
          });
        },
      },
    ];
  };

  return (
    <SectionCard title={t('people')} isSpaced>
      <div className="flex flex-wrap items-center gap-2">
        <SearchField
          ref={searchRef}
          label={t('search')}
          value={list.search}
          onChange={(text) => {
            list.setSearch(text);
          }}
        />
        {list.total !== undefined && (
          <p role="status" className="hint">
            {t('count', { count: list.total })}
          </p>
        )}
      </div>
      <ProblemNote code={actions.errorCode} />
      {list.errorCode !== undefined && (
        <div className="flex flex-wrap items-center gap-2">
          <ProblemNote code={list.errorCode} />
          <Button
            size="sm"
            onClick={() => {
              list.retry();
            }}
          >
            {t('retry')}
          </Button>
        </div>
      )}
      {list.isLoading && <Spinner />}
      {!list.isLoading && list.errorCode === undefined && list.people.length === 0 && (
        <p className="hint">{t('noMatch')}</p>
      )}
      {list.people.length > 0 && (
        <Table label={t('people')} columns={COLUMNS.map((column) => t(`columns.${column}`))}>
          {list.people.map((person) => (
            <tr key={person.id}>
              <th scope="row" data-main className="!h-auto py-1 font-normal !whitespace-normal">
                <span className="block min-w-0">
                  <span translate="no" className="block text-[13px] wrap-anywhere text-zinc-100">
                    {person.displayName}
                  </span>
                  <span className="flex flex-wrap items-center gap-x-2">
                    <span translate="no" className="text-[12px] break-all text-zinc-500">
                      {person.email}
                    </span>
                    {!person.emailConfirmed && <UnconfirmedMark name={person.displayName} />}
                  </span>
                </span>
                {person.id === viewerId && <Badge className="ml-2">{t('you')}</Badge>}
              </th>
              <td data-label={t('columns.role')}>{t(`roles.${person.role}`)}</td>
              <td data-label={t('columns.status')}>
                <Badge tone={person.status === 'ACTIVE' ? 'green' : 'red'}>{t(`statuses.${person.status}`)}</Badge>
              </td>
              <td data-label={t('columns.courses')}>
                {person.courses.length === 0 ? (
                  t('noCourses')
                ) : (
                  <span translate="no">{person.courses.map((course) => course.name).join(', ')}</span>
                )}
              </td>
              <td data-label={t('columns.lastSeen')} className="num text-zinc-400">
                {person.lastSeenAt === null ? (
                  t('never')
                ) : (
                  // Written the browser's way, as the old app writes dates, not from the message files.
                  <span translate="no">{adminWords.day(person.lastSeenAt)}</span>
                )}
              </td>
              <td data-actions-of={person.id}>
                <RowMenu
                  label={t('actionsFor', { name: person.displayName })}
                  items={itemsFor(person).map((item) => ({ ...item, disabled: actions.pendingId === person.id }))}
                />
              </td>
            </tr>
          ))}
        </Table>
      )}
      {list.hasMore && (
        <Button
          disabled={list.isLoadingMore}
          onClick={() => {
            list.loadMore();
          }}
        >
          {list.isLoadingMore ? t('loading') : t('more')}
        </Button>
      )}
      <LinksOnce
        links={signIns}
        note={t('links.passwordNote')}
        onDone={() => {
          // The button that has the focus goes away with the links. The search field is there whoever is listed.
          searchRef.current?.focus();
          doneSignIns();
        }}
      />
    </SectionCard>
  );
}
