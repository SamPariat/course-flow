'use client';

import { AdminArea } from './admin-area';
import { InviteList } from './invite-list';
import { InvitePanel } from './invite-panel';
import { PeopleList } from './people-list';

export function PeoplePage() {
  return (
    <AdminArea need="managePeople">
      <div className="space-y-4">
        <PeopleList />
        <InvitePanel />
        <InviteList />
      </div>
    </AdminArea>
  );
}
