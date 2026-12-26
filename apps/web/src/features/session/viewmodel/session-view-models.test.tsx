import { FieldApi } from '@tanstack/react-form';
import { act, cleanup, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { renderViewModel, type Reply, type Respond } from '@/shared/providers/view-model-harness';

import { useChangePassword } from './use-change-password';
import { useDeleteAccount } from './use-delete-account';
import { useDeviceLink } from './use-device-link';
import { useInvite } from './use-invite';
import { useOwnerSignIn } from './use-owner-sign-in';
import { useProfile } from './use-profile';
import { useRedeemDeviceCode } from './use-redeem-device-code';
import { useSession } from './use-session';
import { useSignOut } from './use-sign-out';

const viewer = {
  id: '1',
  displayName: 'Sam',
  email: 'sam@example.com',
  role: 'STUDENT',
  timeZone: 'UTC',
  dayEndsHour: 4,
  features: [],
  can: { openAdmin: false, managePeople: false, manageFlags: false, manageCourses: false, createCourses: false },
};
/** As a mounted input does it, which also lets go of the refusal the field had. */
function type(field: { mount(): unknown; handleChange(value: string): void }, value: string) {
  field.mount();
  field.handleChange(value);
}

const ok = (data: unknown): Reply => ({ status: 200, data });
const none: Reply = { status: 204 };
const refused = (status: number, code: string, fields: object[] = []): Reply => ({
  status,
  data: { code, message: 'for developers', requestId: 'r', fields },
});
const signedOutAnswer: Reply = {
  status: 401,
  data: { errors: [{ message: 'm', extensions: { code: 'SIGNED_OUT' } }] },
};
const signedIn: Respond = ({ url, operation }) => {
  if (url === '/session') return ok({ signedIn: true });
  if (operation === 'Viewer') return ok({ data: { viewer } });
  return none;
};

/** An account whose changes are answered when the test says so, as two quick ones on a slow line are. */
async function held() {
  let saved = viewer;
  const waiting: ((works: boolean) => void)[] = [];
  const app = renderViewModel(useProfile, async (request) => {
    if (request.operation !== 'UpdateProfile') {
      return request.operation === 'Viewer' ? ok({ data: { viewer: saved } }) : signedIn(request);
    }
    const works = await new Promise<boolean>((resolve) => {
      waiting.push(resolve);
    });
    if (!works) return 'lost';
    const name = JSON.stringify(request.body).includes('displayName') ? 'Sami' : saved.displayName;
    const hour = JSON.stringify(request.body).includes('dayEndsHour') ? 2 : saved.dayEndsHour;
    saved = { ...saved, displayName: name, dayEndsHour: hour };
    return ok({ data: { updateProfile: saved } });
  });
  await waitFor(() => {
    expect(app.result.current.form.state.values.displayName).toBe('Sam');
  });
  const change = async (field: 'displayName' | 'dayEndsHour', value: string | number) =>
    act(async () => {
      app.result.current.form.setFieldValue(field, value);
      app.result.current.save();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
  const answer = async (works: boolean) => {
    await waitFor(() => {
      expect(waiting).not.toHaveLength(0);
    });
    await act(async () => {
      waiting.shift()?.(works);
      await new Promise((resolve) => setTimeout(resolve, 30));
    });
  };
  const inputs = () =>
    app.sent
      .filter(({ operation }) => operation === 'UpdateProfile')
      .map(({ body }) => JSON.stringify(body).replace(/^.*"input":(\{[^}]*\}).*$/u, '$1'));
  const saveAgain = async () =>
    act(async () => {
      app.result.current.save();
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
  return { ...app, change, answer, inputs, saveAgain };
}

describe('the view models of signing in', () => {
  afterEach(cleanup);

  describe('useSession', () => {
    it('waits, then knows who is signed in', async () => {
      const { result } = renderViewModel(useSession, signedIn);
      expect(result.current.status).toBe('waking');
      await waitFor(() => {
        expect(result.current.status).toBe('signed-in');
      });
      expect(result.current.viewer?.displayName).toBe('Sam');
    });

    it('says signed out without asking for anything private', async () => {
      const { result, sent } = renderViewModel(useSession, () => ok({ signedIn: false }));
      await waitFor(() => {
        expect(result.current.status).toBe('signed-out');
      });
      expect(sent).toHaveLength(1);
    });

    it('says when the API cannot be reached, and tries again when asked', async () => {
      let isUp = false;
      const { result } = renderViewModel(useSession, async (request) => (isUp ? signedIn(request) : 'lost'));
      await waitFor(() => {
        expect(result.current.status).toBe('unreachable');
      });
      isUp = true;
      act(() => {
        result.current.retry();
      });
      await waitFor(() => {
        expect(result.current.status).toBe('signed-in');
      });
    });

    it('signs out once when a request is refused in the middle of use, and does not loop', async () => {
      let isEnded = false;
      const { result, sent, container } = renderViewModel(useSession, async (request) => {
        if (!isEnded) return signedIn(request);
        return request.url === '/session' ? ok({ signedIn: false }) : signedOutAnswer;
      });
      await waitFor(() => {
        expect(result.current.status).toBe('signed-in');
      });
      container.queries.setQueryData(['private'], 'marks');
      isEnded = true;
      await act(async () => {
        await container.queries.refetchQueries({ predicate: (query) => query.queryKey[0] === 'graphql' });
      });
      await waitFor(() => {
        expect(result.current.status).toBe('signed-out');
      });
      expect(result.current.viewer).toBeUndefined();
      expect(container.queries.getQueryData(['private'])).toBeUndefined();
      const asked = sent.length;
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(sent).toHaveLength(asked);
    });
  });

  describe('useInvite', () => {
    const personal = ok({ kind: 'personal', displayName: 'Sam', email: 'sam@example.com' });

    it('looks once, keeps the token out of the keys, and accepts with the name and password typed', async () => {
      const { result, sent, container } = renderViewModel(
        useInvite,
        ({ url }) => (url === '/invites/look' ? personal : none),
        { hash: '#very-secret' },
      );
      await waitFor(() => {
        expect(result.current.invite?.kind).toBe('personal');
      });
      const keys = container.queries.getQueryCache().getAll();
      expect(JSON.stringify(keys.map((query) => query.queryKey))).not.toContain('very-secret');
      expect(result.current.form.state.values.displayName).toBe('Sam');
      await act(async () => {
        result.current.form.setFieldValue('password', 'long enough');
        await result.current.form.handleSubmit();
      });
      expect(sent.map(({ url }) => url)).toEqual(['/invites/look', '/invites/accept']);
      expect(sent[1]?.body).toMatchObject({ token: 'very-secret', displayName: 'Sam', password: 'long enough' });
      expect(result.current.form.state.values.password).toBe('');
      await waitFor(() => {
        expect(result.current.isAccepted).toBe(true);
      });
    });

    it('refuses an empty name before sending', async () => {
      const { result, sent } = renderViewModel(useInvite, () => personal, { hash: '#t' });
      await waitFor(() => {
        expect(result.current.status).toBe('ready');
      });
      await act(async () => {
        result.current.form.setFieldValue('displayName', '  ');
        result.current.form.setFieldValue('password', 'long enough');
        await result.current.form.handleSubmit();
      });
      expect(sent).toHaveLength(1);
      expect(result.current.form.getFieldMeta('displayName')?.errors).toEqual(['field.required']);
    });

    it("puts the API's refusal of a field on the form", async () => {
      const { result } = renderViewModel(
        useInvite,
        ({ url }) =>
          url === '/invites/look' ? personal : refused(422, 'INVALID_INPUT', [{ field: 'displayName', rule: 'max' }]),
        { hash: '#t' },
      );
      await waitFor(() => {
        expect(result.current.status).toBe('ready');
      });
      await act(async () => {
        result.current.form.setFieldValue('password', 'long enough');
        await result.current.form.handleSubmit();
      });
      expect(result.current.form.getFieldMeta('displayName')?.errors).toEqual(['field.tooLong']);
      await waitFor(() => {
        expect(result.current.errorCode).toBe('INVALID_INPUT');
      });
    });

    it('says why a link does not work, and that there is none', async () => {
      const used = renderViewModel(useInvite, () => refused(410, 'LINK_USED'), { hash: '#t' });
      await waitFor(() => {
        expect(used.result.current).toMatchObject({ status: 'failed', errorCode: 'LINK_USED' });
      });
      const bare = renderViewModel(useInvite, () => none);
      await waitFor(() => {
        expect(bare.result.current.status).toBe('no-link');
      });
      expect(bare.sent).toHaveLength(0);
    });
  });

  describe('useRedeemDeviceCode', () => {
    it('takes the code from the QR address and redeems it once for two clicks', async () => {
      const { result, sent } = renderViewModel(useRedeemDeviceCode, () => none, { hash: '#ABCD-EFGH' });
      await waitFor(() => {
        expect(result.current.form.state.values.code).toBe('ABCD-EFGH');
      });
      await act(async () => {
        await Promise.all([result.current.form.handleSubmit(), result.current.form.handleSubmit()]);
      });
      expect(sent).toHaveLength(1);
      await waitFor(() => {
        expect(result.current.isDone).toBe(true);
      });
    });
  });

  describe('useDeviceLink', () => {
    it.each([
      ['right', '2026-01-01T10:00:00Z'],
      ['an hour behind', '2026-01-01T09:00:00Z'],
      ['an hour ahead', '2026-01-01T11:00:00Z'],
    ])('counts down from what the API says when the clock is %s', async (_, now) => {
      vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date(now) });
      let codes = 0;
      const { result } = renderViewModel(useDeviceLink, () => ({
        status: 201,
        data: { code: `CODE-000${String(++codes)}`, expiresAt: '2026-01-01T10:05:00Z', secondsLeft: 300 },
      }));
      act(() => {
        result.current.create();
      });
      await waitFor(() => {
        expect(result.current.code).toBe('CODE-0001');
      });
      expect(result.current.url).toMatch(/\/device#CODE-0001$/);
      expect(result.current.secondsLeft).toBe(300);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(301_000);
      });
      expect(result.current).toMatchObject({ secondsLeft: 0, isExpired: true });
      vi.useRealTimers();
    });
  });

  describe('useOwnerSignIn', () => {
    it('asks for the details only when the API does', async () => {
      const { result, sent } = renderViewModel(useOwnerSignIn, ({ body }) =>
        JSON.stringify(body).includes('email') ? none : refused(409, 'OWNER_DETAILS_NEEDED'),
      );
      act(() => {
        type(new FieldApi({ form: result.current.form, name: 'code' }), 'a-setup-code-of-16');
        type(new FieldApi({ form: result.current.form, name: 'password' }), 'long enough');
      });
      await act(async () => {
        await result.current.form.handleSubmit();
      });
      expect(result.current).toMatchObject({ step: 'details', errorCode: undefined });
      act(() => {
        type(new FieldApi({ form: result.current.form, name: 'email' }), 'nobody');
        type(new FieldApi({ form: result.current.form, name: 'displayName' }), 'Sam');
      });
      await act(async () => {
        await result.current.form.handleSubmit();
      });
      expect(result.current.form.getFieldMeta('email')?.errors).toEqual(['field.email']);
      act(() => {
        type(new FieldApi({ form: result.current.form, name: 'email' }), 'sam@example.com');
      });
      await act(async () => {
        await result.current.form.handleSubmit();
      });
      await waitFor(() => {
        expect(result.current.isDone).toBe(true);
      });
      expect(sent).toHaveLength(2);
    });
  });

  describe('useChangePassword', () => {
    it('says nothing when somebody else signed out while it was under way', async () => {
      const answer = Promise.withResolvers<Reply>();
      const news = { changed: vi.fn(), notSent: vi.fn(), failed: vi.fn(), unanswered: vi.fn() };
      const { result, sent, container } = renderViewModel(
        () => useChangePassword(news),
        async () => answer.promise,
      );
      act(() => {
        type(new FieldApi({ form: result.current.form, name: 'currentPassword' }), 'the old one');
        type(new FieldApi({ form: result.current.form, name: 'newPassword' }), 'the new one');
        type(new FieldApi({ form: result.current.form, name: 'repeated' }), 'the new one');
      });
      let submitted: Promise<void> | undefined;
      act(() => {
        submitted = result.current.form.handleSubmit();
      });
      await waitFor(() => {
        expect(sent).toHaveLength(1);
      });
      await act(async () => {
        container.gate.signedOut();
        answer.resolve(none);
        await submitted;
      });
      expect(news.failed).not.toHaveBeenCalled();
      expect(news.changed).not.toHaveBeenCalled();
      expect(news.unanswered).not.toHaveBeenCalled();
    });
  });

  describe('signing out and deleting', () => {
    it.each([
      ['signOut', '/session'],
      ['signOutEverywhere', '/sessions'],
    ] as const)('%s drops everything', async (action, url) => {
      const { result, sent, container } = renderViewModel(useSignOut, () => none);
      container.queries.setQueryData(['private'], 'marks');
      act(() => {
        result.current[action]();
      });
      await waitFor(() => {
        expect(container.queries.getQueryData(['private'])).toBeUndefined();
      });
      expect(sent).toMatchObject([{ method: 'delete', url }]);
      expect(container.gate.isSignedOut).toBe(true);
    });

    it('stays signed in when the sign-out did not arrive', async () => {
      const { result, container } = renderViewModel(useSignOut, () => 'lost');
      act(() => {
        result.current.signOut();
      });
      await waitFor(() => {
        expect(result.current.errorCode).toBe('UNREACHABLE');
      });
      expect(container.gate.isSignedOut).toBe(false);
    });

    it('deletes the account only with a password', async () => {
      const { result, sent, container } = renderViewModel(useDeleteAccount, () => none);
      await act(async () => {
        await result.current.form.handleSubmit();
      });
      expect(sent).toHaveLength(0);
      await act(async () => {
        type(new FieldApi({ form: result.current.form, name: 'password' }), 'secret one');
        type(new FieldApi({ form: result.current.form, name: 'word' }), 'delete');
        await result.current.form.handleSubmit();
      });
      expect(sent).toMatchObject([{ url: '/account', body: { password: 'secret one' } }]);
      expect(container.gate.isSignedOut).toBe(true);
    });
  });

  describe('useProfile', () => {
    it('saves what changed and asks for the viewer again', async () => {
      const { result, sent } = renderViewModel(useProfile, async (request) =>
        request.operation === 'UpdateProfile' ? ok({ data: { updateProfile: viewer } }) : signedIn(request),
      );
      await waitFor(() => {
        expect(result.current.form.state.values.displayName).toBe('Sam');
      });
      await act(async () => {
        result.current.form.setFieldValue('displayName', 'Sami');
        await result.current.form.handleSubmit();
      });
      const graphql = sent.filter(({ url }) => url === '/api/graphql');
      expect(graphql.map(({ operation }) => operation)).toEqual(['Viewer', 'UpdateProfile', 'Viewer']);
      expect(graphql[1]?.body).toMatchObject({ variables: { input: { displayName: 'Sami' } } });
      await waitFor(() => {
        expect(result.current.isSaved).toBe(true);
      });
    });

    it('sends only what was changed, so a stale tab cannot put old values back', async () => {
      // Another tab renames the person after this one has read the account.
      let saved = viewer;
      const { result, sent, container } = renderViewModel(useProfile, async (request) => {
        if (request.operation === 'UpdateProfile') return ok({ data: { updateProfile: saved } });
        return request.operation === 'Viewer' ? ok({ data: { viewer: saved } }) : signedIn(request);
      });
      await waitFor(() => {
        expect(result.current.form.state.values.displayName).toBe('Sam');
      });
      act(() => {
        result.current.form.setFieldValue('dayEndsHour', 2);
        result.current.save();
      });
      await waitFor(() => {
        expect(result.current.isSaved).toBe(true);
      });
      const changes = () => sent.filter(({ operation }) => operation === 'UpdateProfile').map(({ body }) => body);
      expect(changes()).toEqual([expect.objectContaining({ variables: { input: { dayEndsHour: 2 } } })]);

      // Read again: what nobody touched shows the new value, and is not taken for a change.
      saved = { ...viewer, displayName: 'Renamed elsewhere', dayEndsHour: 2 };
      await act(async () => {
        await container.queries.invalidateQueries();
      });
      await waitFor(() => {
        expect(result.current.form.state.values.displayName).toBe('Renamed elsewhere');
      });
      act(() => {
        result.current.save();
      });
      await act(async () => new Promise((resolve) => setTimeout(resolve, 30)));
      expect(changes()).toHaveLength(1);
    });

    it('keeps what is being typed when the account is read again, and sends a failed change again', async () => {
      let saved = viewer;
      let isUp = false;
      const { result, sent, container } = renderViewModel(useProfile, async (request) => {
        if (request.operation === 'UpdateProfile') return isUp ? ok({ data: { updateProfile: saved } }) : 'lost';
        return request.operation === 'Viewer' ? ok({ data: { viewer: saved } }) : signedIn(request);
      });
      await waitFor(() => {
        expect(result.current.form.state.values.displayName).toBe('Sam');
      });
      act(() => {
        result.current.form.setFieldValue('displayName', 'Sami');
      });
      saved = { ...viewer, timeZone: 'Europe/Paris' };
      await act(async () => {
        await container.queries.invalidateQueries();
      });
      await waitFor(() => {
        expect(result.current.form.state.values.timeZone).toBe('Europe/Paris');
      });
      expect(result.current.form.state.values.displayName).toBe('Sami');
      const changes = () => sent.filter(({ operation }) => operation === 'UpdateProfile');
      act(() => {
        result.current.save();
      });
      await waitFor(() => {
        expect(result.current.errorCode).toBe('UNREACHABLE');
      });
      isUp = true;
      act(() => {
        result.current.save();
      });
      await waitFor(() => {
        expect(changes()).toHaveLength(2);
      });
      expect(changes()[1]?.body).toMatchObject({ variables: { input: { displayName: 'Sami' } } });
      expect(JSON.stringify(changes()[1]?.body)).not.toContain('timeZone');
    });

    it('sends a failed change again when a later one worked, and does not say Saved', async () => {
      const app = await held();
      await app.change('displayName', 'Sami');
      await app.change('dayEndsHour', 2);
      await app.answer(false);
      await app.answer(true);
      expect(app.result.current.isSaved).toBe(false);
      expect(app.result.current.errorCode).toBe('UNREACHABLE');
      await app.saveAgain();
      expect(app.inputs()).toEqual(['{"displayName":"Sami"}', '{"dayEndsHour":2}', '{"displayName":"Sami"}']);
      await app.answer(true);
      expect(app.result.current.isSaved).toBe(true);
      expect(app.result.current.errorCode).toBeUndefined();
    });

    it('sends both again when both failed', async () => {
      const app = await held();
      await app.change('displayName', 'Sami');
      await app.change('dayEndsHour', 2);
      await app.answer(false);
      await app.answer(false);
      expect(app.result.current.isSaved).toBe(false);
      await app.saveAgain();
      expect(app.inputs().at(-1)).toBe('{"displayName":"Sami","dayEndsHour":2}');
      await app.answer(true);
      expect(app.result.current.isSaved).toBe(true);
    });

    it('does not put a change under way back while the one before it is read again', async () => {
      const app = await held();
      await app.change('displayName', 'Sami');
      await app.change('dayEndsHour', 2);
      await app.answer(true);
      expect(app.result.current.form.state.values.dayEndsHour).toBe(2);
      expect(app.result.current.isSaving).toBe(true);
      expect(app.result.current.isSaved).toBe(false);
      await app.answer(true);
      expect(app.result.current.form.state.values.dayEndsHour).toBe(2);
      expect(app.result.current.isSaving).toBe(false);
      expect(app.result.current.isSaved).toBe(true);
      await app.saveAgain();
      expect(app.inputs()).toHaveLength(2);
    });
  });
});
