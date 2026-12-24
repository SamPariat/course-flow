import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { type Request, testApp } from '@/shared/providers/view-model-harness';

import { NewLinks } from '../model/new-links';

import { anyAction, invite, newInvite, person } from './answers';
import { useClassLink } from './use-class-link';
import { useInvitePeople } from './use-invite-people';
import { useInvites } from './use-invites';
import { useNewLinks } from './use-new-links';
import { usePeopleUpload } from './use-people-upload';
import { usePersonActions } from './use-person-actions';

const other = { ...anyAction, invites: [], invitePeople: [newInvite] };

/** An invite for each address asked for, each with a link of its own. */
function answering() {
  let made = 0;
  return (request: Request) => {
    if (request.operation === 'InvitePeople') {
      made += 1;
      const id = `invite-${String(made)}`;
      const email = `${id}@example.com`;
      const fresh = { url: `https://site.test/join#${id}`, invite: { ...invite(id), email } };
      return { status: 200, data: { data: { invitePeople: [fresh] } } };
    }
    return {
      status: 200,
      data: { data: request.operation === 'RevokeInvite' ? { revokeInvite: invite('i') } : other },
    };
  };
}

function useAll() {
  return { invite: useInvitePeople(), invites: useInvites(), actions: usePersonActions(), links: useNewLinks() };
}

const settle = async () => act(async () => new Promise((resolve) => setTimeout(resolve, 30)));

function open() {
  const app = testApp(answering());
  const mount = () => renderHook(useAll, { wrapper: app.Wrapper });
  let view = mount();
  /** The page is left and opened again, as by a visit to Admin, Features. */
  const leaveAndReturn = () => {
    view.unmount();
    view = mount();
  };
  const now = () => view.result.current;
  const urls = () => [...now().links.invites, ...now().links.signIns].map(({ url }) => url);
  const inviteList = async (text: string) => {
    const before = urls().length;
    act(() => {
      now().invite.inviteList(text, []);
    });
    await waitFor(() => {
      expect(urls()).toHaveLength(before + 1);
    });
  };
  const signInLink = async (id: string) => {
    act(() => {
      now().actions.createSignInLink(person(id));
    });
    await waitFor(() => {
      expect(now().links.signIns.map((link) => link.name)).toContain(id);
    });
  };
  return { ...app, leaveAndReturn, now, urls, inviteList, signInLink };
}

describe('new links', () => {
  afterEach(cleanup);

  it('stay until Done, through the next invite, other actions and a visit elsewhere', async () => {
    const screen = open();
    await screen.inviteList('a@b.co');
    await screen.signInLink('p1');
    await screen.inviteList('c@d.co');
    act(() => {
      screen.now().actions.restore(person('p1'));
      screen.now().actions.signOut(person('p2'));
    });
    await settle();
    expect(screen.urls()).toHaveLength(3);
    screen.leaveAndReturn();
    expect(screen.urls()).toHaveLength(3);
    act(() => {
      screen.now().links.doneInvites();
    });
    expect(screen.urls()).toEqual(['https://site.test/join#l']);
    act(() => {
      screen.now().links.doneSignIns();
    });
    expect(screen.urls()).toEqual([]);
  });

  it.each(['signOut', 'suspend', 'remove'] as const)('lose a sign-in link to %s of its person', async (action) => {
    const screen = open();
    await screen.signInLink('p1');
    act(() => {
      screen.now().actions[action](person('p1'));
    });
    await waitFor(() => {
      expect(screen.urls()).toEqual([]);
    });
  });

  it('lose an invite to revoking it, and to its address being signed out', async () => {
    const screen = open();
    await screen.inviteList('a@b.co');
    await screen.inviteList('c@d.co');
    act(() => {
      screen.now().invites.revoke('invite-1');
    });
    await waitFor(() => {
      expect(screen.urls()).toEqual(['https://site.test/join#invite-2']);
    });
    act(() => {
      screen.now().actions.suspend({ ...person('p9'), email: 'Invite-2@example.com' });
    });
    await waitFor(() => {
      expect(screen.urls()).toEqual([]);
    });
  });

  it('are forgotten when the person signs out', async () => {
    const screen = open();
    await screen.inviteList('a@b.co');
    act(() => {
      screen.container.gate.signedOut();
    });
    expect(screen.urls()).toEqual([]);
  });

  const freshInvite = { url: 'https://site.test/join#late', invite: invite('late') };
  const row = { line: 2, email: 'a@b.co', displayName: null, courses: [], problems: [] };
  const answers = {
    invites: [],
    invitePeople: [freshInvite],
    createClassLink: freshInvite,
    previewPeopleUpload: [row],
  };

  it.each(['one person', 'a file', 'a class link'])(
    'are not added for %s once somebody else is there, though the answer had come',
    async (way) => {
      // The list is read again before the change counts as made, and the person can change while that is on its way.
      let lists = 0;
      let isHeld = false;
      const held = Promise.withResolvers<boolean>();
      const app = testApp(async (request) => {
        if (request.operation === 'Invites') {
          lists += 1;
          if (lists === 2) {
            isHeld = true;
            await held.promise;
          }
        }
        return { status: 200, data: { data: answers, signedIn: true } };
      });
      const { result } = renderHook(
        () => ({
          list: useInvites(),
          one: useInvitePeople(),
          file: usePeopleUpload(),
          classLink: useClassLink(),
        }),
        { wrapper: app.Wrapper },
      );
      await waitFor(() => {
        expect(result.current.list.invites).toBeDefined();
      });
      if (way === 'one person') {
        act(() => {
          result.current.one.inviteList('a@b.co', []);
        });
      } else if (way === 'a file') {
        await act(async () => {
          await result.current.file.choose(new File(['email\na@b.co\n'], 'people.csv'));
        });
        await waitFor(() => {
          expect(result.current.file.readyCount).toBe(1);
        });
        act(() => {
          result.current.file.inviteAll();
        });
      } else {
        act(() => {
          result.current.classLink.form.setFieldValue('label', 'Autumn');
          void result.current.classLink.form.handleSubmit();
        });
      }
      await waitFor(() => {
        expect(isHeld).toBe(true);
      });
      act(() => {
        app.container.gate.signedIn();
      });
      await act(async () => {
        held.resolve(true);
        await new Promise((resolve) => setTimeout(resolve, 30));
      });
      expect(app.container.newLinks.invites()).toEqual([]);
    },
  );

  it('are listed once when a second click was answered with the same invite', () => {
    const links = new NewLinks();
    const twice = { url: 'https://site.test/join#c', invite: { ...invite('class'), email: null, label: 'Autumn' } };
    links.addInvites([twice]);
    links.addInvites([twice]);
    expect(links.invites()).toHaveLength(1);
  });

  const newer = (id: string, email: string) => ({
    url: `https://site.test/join#${id}`,
    invite: { ...invite(id), email },
  });

  it('keep only the newest invite for an address, however it is written', () => {
    const links = new NewLinks();
    links.addInvites([newer('old', 'a@b.co'), newer('other', 'c@d.co')]);
    links.addInvites([newer('new', 'A@b.co')]);
    expect(links.invites().map(({ url }) => url)).toEqual([
      'https://site.test/join#other',
      'https://site.test/join#new',
    ]);
  });

  it('keep only the newest sign-in link of a person', () => {
    const links = new NewLinks();
    links.addSignIn(person('p1'), 'https://site.test/join#old', '2027-01-01T00:00:00Z');
    links.addSignIn(person('p2'), 'https://site.test/join#other', '2027-01-01T00:00:00Z');
    links.addSignIn(person('p1'), 'https://site.test/join#new', '2027-01-01T00:00:00Z');
    expect(links.signIns().map(({ url }) => url)).toEqual([
      'https://site.test/join#other',
      'https://site.test/join#new',
    ]);
  });

  it('keep a class link, which is for no address', async () => {
    const made = { url: 'https://site.test/join#c', invite: { ...invite('class'), email: null, label: 'Autumn' } };
    const app = testApp(() => ({
      status: 200,
      data: { data: { createClassLink: made }, signedIn: true },
    }));
    const { result } = renderHook(useClassLink, { wrapper: app.Wrapper });
    await act(async () => {
      result.current.form.setFieldValue('label', 'Autumn');
      await result.current.form.handleSubmit();
    });
    expect(app.container.newLinks.invites()).toMatchObject([{ url: made.url, name: 'Autumn' }]);
  });

  it.each([
    ['somebody else is found to be here', ['ana', 'bo'], false],
    ['somebody signs in', ['ana'], true],
  ])('are forgotten when %s', (_when, people, isSigningIn) => {
    const { container } = testApp(() => 'lost');
    const [first = '', ...others] = people;
    container.gate.identify(first);
    container.newLinks.addInvites([newer('a', 'a@b.co')]);
    for (const next of others) container.gate.identify(next);
    if (isSigningIn) container.gate.signedIn();
    expect(container.newLinks.invites()).toEqual([]);
  });
});
