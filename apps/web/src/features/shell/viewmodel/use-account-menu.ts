'use client';

import { useSession } from '@/features/session/viewmodel/use-session';
import { useSignOut } from '@/features/session/viewmodel/use-sign-out';

import { Person } from '../model/person';

/** What the profile menu shows about the person signed in, and what it offers. */
export function useAccountMenu() {
  const { viewer } = useSession();
  const signing = useSignOut();
  const person = viewer === undefined ? undefined : new Person(viewer.email);

  return {
    email: person?.email ?? '',
    name: person?.shortName ?? '',
    initials: person?.initials ?? '',
    /** The API checks again on every admin page. */
    mayOpenAdmin: viewer?.can.openAdmin === true,
    signOut: () => {
      signing.signOut();
    },
    isSigningOut: signing.isPending,
    /** Why signing out did not happen. The person is then still signed in. */
    signOutErrorCode: signing.errorCode,
  };
}
