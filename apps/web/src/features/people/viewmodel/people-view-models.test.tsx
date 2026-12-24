import { FieldApi } from '@tanstack/react-form';
import { act, cleanup, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { renderViewModel, type Reply, type Request } from '@/shared/providers/view-model-harness';

import { anyAction, course, invite, newInvite, person } from './answers';
import { useClassLink } from './use-class-link';
import { useCourses } from './use-courses';
import { useInvitePeople } from './use-invite-people';
import { useInvites } from './use-invites';
import { usePeopleList } from './use-people-list';
import { usePeopleUpload } from './use-people-upload';
import { usePersonActions } from './use-person-actions';

const data = (result: object): Reply => ({ status: 200, data: { data: result } });
const variables = (request: Request) => JSON.stringify(request.body);

const file = () => new File(['email\na@b.co\n'], 'people.csv');
const invalid = (rule: string): Reply => ({
  status: 200,
  data: { errors: [{ message: 'm', extensions: { code: 'INVALID_INPUT', fields: [{ field: 'csv', rule }] } }] },
});

/** A file that is read only when the test says so, or never. */
function slow() {
  const text = Promise.withResolvers<string>();
  const chosen = Object.assign(new File([], 'slow.csv'), { text: async () => text.promise });
  return { chosen, text };
}
const upload = () => renderViewModel(usePeopleUpload, () => data({ previewPeopleUpload: [] }));

describe('the view models of Admin, People', () => {
  afterEach(cleanup);

  it('lists the courses a person can be given', async () => {
    const { result } = renderViewModel(useCourses, () => data({ courses: [course] }));
    await waitFor(() => {
      expect(result.current.courses).toEqual([course]);
    });
  });

  it('lists people, searches, and loads more', async () => {
    const { result, sent } = renderViewModel(usePeopleList, (request) => {
      const isSecond = variables(request).includes('"after":"next"');
      return data({ people: { nodes: [person(isSecond ? 'b' : 'a')], total: 2, endCursor: isSecond ? null : 'next' } });
    });
    await waitFor(() => {
      expect(result.current.people).toHaveLength(1);
    });
    act(() => {
      result.current.loadMore();
    });
    await waitFor(() => {
      expect(result.current.people.map(({ id }) => id)).toEqual(['a', 'b']);
    });
    expect(result.current).toMatchObject({ total: 2, hasMore: false });
    act(() => {
      result.current.setSearch('x'.repeat(100));
      result.current.setSearch('x'.repeat(101));
    });
    expect(result.current.search).toHaveLength(100);
    await waitFor(() => {
      expect(JSON.stringify(sent.at(-1)?.body)).toContain('x'.repeat(100));
    });
  });

  it('invites one, shows the link once, and checks the address first', async () => {
    const { result, sent, container } = renderViewModel(useInvitePeople, () => data({ invitePeople: [newInvite] }));
    await act(async () => {
      await result.current.form.handleSubmit();
    });
    expect(sent).toHaveLength(0);
    expect(result.current.form.getFieldMeta('email')?.errors).toEqual(['field.email']);
    await act(async () => {
      const email = new FieldApi({ form: result.current.form, name: 'email' });
      email.mount();
      email.handleChange(' a@b.co ');
      await result.current.form.handleSubmit();
    });
    expect(sent[0]?.body).toMatchObject({ variables: { people: [{ email: 'a@b.co', courseIds: [] }] } });
    expect(JSON.stringify(sent[0]?.body)).not.toContain('displayName');
    await waitFor(() => {
      expect(container.newLinks.invites()).toMatchObject([{ url: newInvite.url, email: 'a@b.co' }]);
    });
    expect(result.current.hasInvited).toBe(true);
    act(() => {
      result.current.startAgain();
    });
    await waitFor(() => {
      expect(result.current.hasInvited).toBe(false);
    });
  });

  it('invites a pasted list only when every address is one', async () => {
    const { result, sent } = renderViewModel(useInvitePeople, () => data({ invitePeople: [newInvite] }));
    act(() => {
      result.current.inviteList('a@b.co nope', ['c1']);
    });
    await waitFor(() => {
      expect(result.current.wrongAddresses).toEqual(['nope']);
    });
    expect(sent).toHaveLength(0);
    act(() => {
      result.current.inviteList('a@b.co c@d.co', ['c1']);
    });
    await waitFor(() => {
      expect(sent).toHaveLength(1);
    });
    expect(sent[0]?.body).toMatchObject({
      variables: { people: [{ email: 'a@b.co', courseIds: ['c1'] }, { email: 'c@d.co' }] },
    });
  });

  it('previews a file and invites the lines that can be', async () => {
    const rows = [
      { line: 2, email: 'a@b.co', displayName: null, courses: [course], problems: [] },
      { line: 3, email: '', displayName: null, courses: [], problems: ['EMAIL_MISSING'] },
    ];
    const { result, sent, container } = renderViewModel(usePeopleUpload, (request) =>
      data(request.operation === 'PeopleUpload' ? { previewPeopleUpload: rows } : { invitePeople: [newInvite] }),
    );
    await act(async () => {
      await result.current.choose(new File([''], 'empty.csv'));
    });
    expect(result.current.fileError).toBe('field.required');
    await act(async () => {
      await result.current.choose(new File(['email\na@b.co\n\n'], 'people.csv'));
    });
    await waitFor(() => {
      expect(result.current.rows).toHaveLength(2);
    });
    expect(result.current.readyCount).toBe(1);
    act(() => {
      result.current.inviteAll();
    });
    await waitFor(() => {
      expect(container.newLinks.invites()).toMatchObject([{ url: newInvite.url }]);
    });
    expect(sent[1]?.body).toMatchObject({ variables: { people: [{ email: 'a@b.co', courseIds: ['c1'] }] } });
  });

  it('makes a class link within the limits', async () => {
    const { result, sent } = renderViewModel(useClassLink, ({ url }) =>
      url === '/session' ? { status: 200, data: { signedIn: true } } : data({ createClassLink: newInvite }),
    );
    await act(async () => {
      const uses = new FieldApi({ form: result.current.form, name: 'maxUses' });
      uses.mount();
      uses.handleChange(501);
      await result.current.form.handleSubmit();
    });
    expect(result.current.form.getFieldMeta('label')?.errors).toEqual(['field.required']);
    expect(result.current.form.getFieldMeta('maxUses')?.errors).toEqual(['field.tooBig']);
    expect(sent.filter(({ url }) => url === '/api/graphql')).toHaveLength(0);
  });

  it('makes a personal invite for the address of an unconfirmed person, and keeps its link', async () => {
    const { result, sent, container } = renderViewModel(usePersonActions, () => data({ invitePeople: [newInvite] }));
    act(() => {
      result.current.sendPersonalLink(person('p1'));
      result.current.sendPersonalLink(person('p1'));
    });
    await waitFor(() => {
      expect(container.newLinks.invites()).toMatchObject([{ url: newInvite.url }]);
    });
    await waitFor(() => {
      expect(result.current.pendingId).toBeUndefined();
    });
    expect(sent.map(({ operation }) => operation)).toEqual(['InvitePeople']);
    // No name and no courses: the name may be a stranger's, and the courses are already theirs.
    expect(sent[0]?.body).toMatchObject({ variables: { people: [{ email: 'p1@example.com', courseIds: [] }] } });
    expect(JSON.stringify(sent[0]?.body)).not.toContain('displayName');
  });

  it('revokes an invite and reads the list again', async () => {
    const { result, sent } = renderViewModel(useInvites, (request) =>
      data(request.operation === 'Invites' ? { invites: [invite('i')] } : { revokeInvite: invite('i') }),
    );
    await waitFor(() => {
      expect(result.current.invites).toHaveLength(1);
    });
    act(() => {
      result.current.revoke('i');
    });
    await waitFor(() => {
      expect(sent.map(({ operation }) => operation)).toEqual(['Invites', 'RevokeInvite', 'Invites']);
    });
  });

  it.each([
    ['suspend', 'SuspendPerson'],
    ['restore', 'RestorePerson'],
    ['signOut', 'SignOutPerson'],
    ['remove', 'RemovePerson'],
    ['createSignInLink', 'CreateSignInLink'],
  ] as const)('%s sends %s, and a second click does not', async (action, operation) => {
    const { result, sent } = renderViewModel(usePersonActions, () => data(anyAction));
    act(() => {
      result.current[action](person('p1'));
      result.current[action](person('p1'));
    });
    await waitFor(() => {
      expect(result.current.pendingId).toBeUndefined();
    });
    expect(sent.map((request) => request.operation)).toEqual([operation]);
  });

  it('says why an action was refused', async () => {
    const { result } = renderViewModel(usePersonActions, () => ({
      status: 200,
      data: { errors: [{ message: 'm', extensions: { code: 'CONFLICT' } }] },
    }));
    act(() => {
      result.current.remove(person('p1'));
    });
    await waitFor(() => {
      expect(result.current.errorCode).toBe('CONFLICT');
    });
  });

  it.each(['suspend', 'restore'] as const)(
    'still says that the first of two quick actions failed, the second being %s',
    async (second) => {
      const first = Promise.withResolvers<Reply>();
      const { result } = renderViewModel(usePersonActions, async (request) =>
        variables(request).includes('"p1"') ? first.promise : data(anyAction),
      );
      act(() => {
        result.current.suspend(person('p1'));
      });
      act(() => {
        result.current[second](person('p2'));
      });
      await act(async () => {
        first.resolve({ status: 200, data: { errors: [{ message: 'm', extensions: { code: 'CONFLICT' } }] } });
        await new Promise((resolve) => setTimeout(resolve, 30));
      });
      expect(result.current.errorCode).toBe('CONFLICT');
      act(() => {
        result.current.restore(person('p3'));
      });
      await waitFor(() => {
        expect(result.current.errorCode).toBeUndefined();
      });
    },
  );

  it('asks once the typing stops, not for every letter', async () => {
    const { result, sent } = renderViewModel(usePeopleList, () => data({ people: { nodes: [], total: 0 } }));
    await waitFor(() => {
      expect(sent).toHaveLength(1);
    });
    for (const text of ['s', 'sa', 'sam']) {
      act(() => {
        result.current.setSearch(text);
      });
      await act(async () => new Promise((resolve) => setTimeout(resolve, 60)));
    }
    expect(result.current.search).toBe('sam');
    expect(sent).toHaveLength(1);
    await waitFor(() => {
      expect(sent).toHaveLength(2);
    });
    expect(JSON.stringify(sent[1]?.body)).toContain('"search":"sam"');
  });

  it.each([
    ['max', 'tooMany'],
    ['format', 'noEmail'],
  ])('says why a file was refused for %s', async (rule, refusal) => {
    const { result } = renderViewModel(usePeopleUpload, () => invalid(rule));
    await act(async () => {
      await result.current.choose(file());
    });
    await waitFor(() => {
      expect(result.current.refusal).toBe(refusal);
    });
    expect(result.current.retry).toBeUndefined();
  });

  it.each([
    ['the same file chosen again', async (model: ReturnType<typeof usePeopleUpload>) => model.choose(file())],
    ['Try again', async (model: ReturnType<typeof usePeopleUpload>) => model.retry?.()],
  ])('reads a file that failed again for %s', async (_how, again) => {
    let isUp = false;
    const { result } = renderViewModel(usePeopleUpload, () =>
      isUp ? data({ previewPeopleUpload: [] }) : { status: 500, data: {} },
    );
    await act(async () => {
      await result.current.choose(file());
    });
    await waitFor(() => {
      expect(result.current.errorCode).toBeDefined();
    });
    isUp = true;
    await act(async () => {
      await again(result.current);
    });
    await waitFor(() => {
      expect(result.current.rows).toEqual([]);
    });
    expect(result.current.errorCode).toBeUndefined();
  });

  it('asks again for invites that failed to load', async () => {
    let isUp = false;
    const { result } = renderViewModel(useInvites, () => (isUp ? data({ invites: [] }) : { status: 500, data: {} }));
    await waitFor(() => {
      expect(result.current.retry).toBeDefined();
    });
    isUp = true;
    act(() => {
      result.current.retry?.();
    });
    await waitFor(() => {
      expect(result.current.invites).toEqual([]);
    });
    expect(result.current.retry).toBeUndefined();
  });

  it('shows the file chosen last, however long the one before takes to read', async () => {
    const { result, sent } = upload();
    const first = slow();
    let reading: Promise<void> | undefined;
    act(() => {
      reading = result.current.choose(first.chosen);
    });
    await act(async () => {
      await result.current.choose(file());
    });
    await act(async () => {
      first.text.resolve('email\nslow@b.co\n');
      await reading;
    });
    await waitFor(() => {
      expect(result.current.rows).toEqual([]);
    });
    expect(JSON.stringify(sent)).not.toContain('slow@b.co');
  });

  it('takes the rows before away as soon as another file is chosen', async () => {
    const { result } = upload();
    await act(async () => {
      await result.current.choose(file());
    });
    await waitFor(() => {
      expect(result.current.rows).toEqual([]);
    });
    act(() => {
      void result.current.choose(slow().chosen);
    });
    expect(result.current.rows).toBeUndefined();
  });

  it('says so when a file cannot be read', async () => {
    const { result } = upload();
    const gone = slow();
    await act(async () => {
      gone.text.reject(new DOMException('gone', 'NotReadableError'));
      await result.current.choose(gone.chosen);
    });
    expect(result.current.isUnreadable).toBe(true);
    await act(async () => {
      await result.current.choose(file());
    });
    expect(result.current.isUnreadable).toBe(false);
  });
});
