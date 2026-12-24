/** Whole answers of the API: one that lacks a field is refused, in a test as in use. */
export const course = { id: 'c1', name: 'Operating Systems', colour: '#b34444', visibility: 'ASSIGNED' };

export function person(id: string) {
  return {
    id,
    displayName: id,
    email: `${id}@example.com`,
    role: 'STUDENT',
    status: 'ACTIVE',
    emailConfirmed: true,
    joinedAt: '2026-10-01T00:00:00Z',
    lastSeenAt: null,
    courses: [],
  };
}

export function invite(id: string) {
  return {
    id,
    kind: 'PERSONAL',
    state: 'OPEN',
    email: 'a@b.co',
    displayName: null,
    label: null,
    courses: [],
    uses: 0,
    maxUses: 1,
    createdAt: '2026-10-01T00:00:00Z',
    expiresAt: '2027-01-01T00:00:00Z',
  };
}

export const newInvite = { url: 'https://site.test/join#t', invite: invite('i') };

/** What any of the things the owner can do to somebody answers with. */
export const anyAction = {
  suspendPerson: person('p1'),
  restorePerson: person('p1'),
  signOutPerson: person('p1'),
  removePerson: 'p1',
  createSignInLink: { url: 'https://site.test/join#l', expiresAt: '2027-01-01T00:00:00Z' },
};
