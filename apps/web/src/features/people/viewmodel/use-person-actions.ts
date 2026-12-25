'use client';

import { useMutation } from '@tanstack/react-query';
import { useRef, useState } from 'react';

import { Problems } from '@/shared/api/problems';
import { useContainer } from '@/shared/providers/container-context';
import { useKeptFailure } from '@/shared/providers/use-kept-failure';

import type { LinkOwner } from '../model/new-links';

/** What the owner can do to one person. Ask before `suspend`, `signOut` and above all `remove`, which is for good. */
export function usePersonActions() {
  type Person = LinkOwner & { readonly displayName: string };
  const { people, newLinks, gate } = useContainer();
  /** Whom each action under way is for: the API is only told the id. */
  const askedRef = useRef(new Map<string, Person>());
  const shutOut = (_answer: unknown, { id }: { readonly id: string }) => {
    const person = askedRef.current.get(id);
    if (person !== undefined) newLinks.shutOut(person);
  };
  const kept = useKeptFailure();
  const link = useMutation({
    ...people.createSignInLink(),
    gcTime: 0,
    onError: kept.keep,
    onSuccess: ({ createSignInLink }, { personId }) => {
      const person = askedRef.current.get(personId);
      if (person !== undefined) newLinks.addSignIn(person, createSignInLink.url, createSignInLink.expiresAt);
    },
  });
  const suspend = useMutation({ ...people.suspend(), onError: kept.keep, onSuccess: shutOut });
  const restore = useMutation({ ...people.restore(), onError: kept.keep });
  const signOut = useMutation({ ...people.signOut(), onError: kept.keep, onSuccess: shutOut });
  const remove = useMutation({ ...people.remove(), onError: kept.keep, onSuccess: shutOut });
  // The API is given an address here, not an id, so whom it is for is kept apart.
  const [invitedId, setInvitedId] = useState<string>();
  const invitedRef = useRef(new Map<string, string>());
  const invite = useMutation({
    ...people.invite(),
    gcTime: 0,
    // As in `useInvitePeople`: by when the answer is here, somebody else may be, and the link is not theirs.
    onMutate: () => ({ askedIn: gate.generation }),
    onError: kept.keep,
    onSuccess: ({ invitePeople }, variables, { askedIn }) => {
      const [sent] = [variables.people].flat();
      const from = sent === undefined ? undefined : invitedRef.current.get(sent.email);
      if (askedIn === gate.generation) newLinks.addInvites(invitePeople, from);
    },
  });
  const all = [link, suspend, restore, signOut, remove, invite];

  /** Forgets how the action before went, so that its refusal is not read as this one's. */
  const start = (run: () => void) => {
    kept.startAfresh();
    for (const action of all) if (!action.isPending) action.reset();
    run();
  };
  const byId = [suspend, restore, signOut, remove]
    .map((action) => (action.isPending ? action.variables.id : undefined))
    .find((id) => id !== undefined);

  const askedId = invite.isPending ? invitedId : byId;

  const about = (person: Person, run: (id: string) => void) => {
    askedRef.current.set(person.id, person);
    start(() => {
      run(person.id);
    });
  };

  return {
    /**
     * A personal invite for the address they have, which confirms it and sets a new password. No name and no courses:
     * the name may be a stranger's, and the courses are theirs already. The link is then in `useNewLinks`.
     */
    sendPersonalLink: (person: Person) => {
      about(person, () => {
        setInvitedId(person.id);
        invitedRef.current.set(person.email, person.id);
        invite.mutate({ people: [{ email: person.email, courseIds: [] }] });
      });
    },
    /** The link is then in `useNewLinks`. */
    createSignInLink: (person: Person) => {
      about(person, (personId) => {
        link.mutate({ personId });
      });
    },
    suspend: (person: Person) => {
      about(person, (id) => {
        suspend.mutate({ id });
      });
    },
    restore: (person: Person) => {
      about(person, (id) => {
        restore.mutate({ id });
      });
    },
    signOut: (person: Person) => {
      about(person, (id) => {
        signOut.mutate({ id });
      });
    },
    remove: (person: Person) => {
      about(person, (id) => {
        remove.mutate({ id });
      });
    },
    pendingId: link.isPending ? link.variables.personId : askedId,
    errorCode: Problems.codeOfFailure(kept.failure),
  };
}
