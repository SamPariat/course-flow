'use client';

import { AdminArea } from './admin-area';
import { InviteList } from './invite-list';
import { InvitePanel } from './invite-panel';
import { PeopleList } from './people-list';

export function PeoplePage({ section }: { readonly section?: '/admin/people' }) {
  return (
    <AdminArea need="managePeople" {...(section !== undefined && { section })}>
      <div className="space-y-4">
        <PeopleList />
        <InvitePanel />
        <InviteList />
      </div>
    </AdminArea>
  );
}
