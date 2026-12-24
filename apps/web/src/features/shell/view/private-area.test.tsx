// cspell:ignore Fdashboard
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { renderView } from '@/shared/providers/view-harness';
import type { Request, Respond } from '@/shared/providers/view-model-harness';

import { messages } from '../../../../messages/en';

import { signedIn, signedOut, viewerAnswer } from './answers';
import { PrivateArea } from './private-area';

const at = { path: '/dashboard' };
vi.mock('next/navigation', () => ({ usePathname: () => at.path, useRouter: () => ({ push: vi.fn() }) }));

const draw = (respond: Respond) =>
  renderView(
    <PrivateArea>
      <h1>Secret plan</h1>
    </PrivateArea>,
    messages,
    respond,
  );

const area = () => (
  <PrivateArea>
    <h1>Secret plan</h1>
  </PrivateArea>
);

const as =
  (isOwner: boolean): Respond =>
  (request) =>
    request.url === '/session' ? signedIn : viewerAnswer(isOwner);

const broken = { status: 500, data: { code: 'INTERNAL', message: 'm', requestId: 'r' } };
/** A session that is there, and that cannot be ended. */
const refusedSignOut = (request: Request) => (request.method === 'delete' ? broken : signedIn);

const withNote = () => (
  <PrivateArea>
    <input aria-label="Note" />
  </PrivateArea>
);

describe('PrivateArea', () => {
  afterEach(cleanup);

  it('shows nothing private while loading, then the page inside the shell', async () => {
    draw(as(false));
    expect(screen.getByRole('heading', { name: 'Loading your data…' })).toBeTruthy();
    expect(screen.queryByText('Secret plan')).toBeNull();
    expect(await screen.findByRole('heading', { name: 'Secret plan' })).toBeTruthy();
    expect(screen.getAllByRole('navigation', { name: 'Sections' })).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'Skip to content' })).toBeTruthy();
  });

  it('sends somebody signed out to sign in, and back here afterwards', async () => {
    const { left } = draw(() => signedOut);
    await waitFor(() => {
      expect(left).toEqual(['/sign-in?next=%2Fdashboard']);
    });
    expect(screen.queryByText('Secret plan')).toBeNull();
  });

  it('asks who is there on going to another page, so that a suspended person leaves at once', async () => {
    const account = { isSuspended: false };
    const { left, rerenderWith } = renderView(area(), messages, (request) => {
      if (request.url === '/session') return signedIn;
      const refusal = { status: 401, data: { code: 'SIGNED_OUT', message: 'm', requestId: 'r' } };
      return account.isSuspended ? refusal : viewerAnswer(false);
    });
    await screen.findByRole('heading', { name: 'Secret plan' });
    account.isSuspended = true;
    at.path = '/subjects';
    rerenderWith(area());
    await waitFor(() => {
      expect(left).toEqual(['/sign-in']);
    });
    at.path = '/dashboard';
  });

  it('offers to try again when the API cannot be reached', async () => {
    const network = { isUp: false };
    draw((request) => {
      const answer = request.url === '/session' ? signedIn : viewerAnswer(false);
      return network.isUp ? answer : 'lost';
    });
    const retry = await screen.findByRole('button', { name: 'Try again' });
    expect(screen.getByRole('heading', { name: 'Could not load your data' })).toBeTruthy();
    network.isUp = true;
    fireEvent.click(retry);
    expect(await screen.findByRole('heading', { name: 'Secret plan' })).toBeTruthy();
  });

  it.each([
    [true, 1],
    [false, 0],
  ])('offers Admin in the menu to the owner: %s', async (isOwner, items) => {
    draw(as(isOwner));
    await screen.findByRole('heading', { name: 'Secret plan' });
    const [menu] = screen.getAllByRole('button', { name: /Menu/ });
    fireEvent.click(menu ?? document.body);
    await screen.findByRole('link', { name: 'Welcome page' });
    expect(screen.queryAllByRole('link', { name: 'Admin' })).toHaveLength(items);
  });

  it('asks before signing out, and draws nothing private afterwards', async () => {
    const { sent, left } = draw((request) => {
      if (request.url !== '/session') return viewerAnswer(false);
      return request.method === 'delete' ? { status: 204, data: null } : signedIn;
    });
    await screen.findByRole('heading', { name: 'Secret plan' });
    fireEvent.click(screen.getAllByRole('button', { name: /Menu/ })[0] ?? document.body);
    fireEvent.click(await screen.findByRole('button', { name: 'Sign out' }));
    const question = await screen.findByRole('alertdialog', { name: 'Sign out?' });
    // The same words as in Settings.
    expect(question.textContent).toContain('To get back in you need your password');
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    });
    expect(question).toBeTruthy();
    await waitFor(() => {
      expect(left).toEqual(['/sign-in']);
    });
    expect(sent.some(({ method, url }) => method === 'delete' && url === '/session')).toBe(true);
    expect(screen.queryByText('Secret plan')).toBeNull();
  });

  it('opens the list of shortcuts with a question mark, and says what is not built yet', async () => {
    draw(as(false));
    await screen.findByRole('heading', { name: 'Secret plan' });
    fireEvent.keyDown(document.body, { key: '?' });
    expect(await screen.findByRole('dialog', { name: 'Keyboard shortcuts' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.keyDown(document.body, { key: 'k', ctrlKey: true });
    expect(await screen.findByRole('dialog', { name: 'Search is being built' })).toBeTruthy();
  });

  it('says when signing out from the menu failed', async () => {
    const { left } = draw((request) => {
      if (request.url !== '/session') return viewerAnswer(false);
      return request.method === 'delete' ? broken : signedIn;
    });
    await screen.findByRole('heading', { name: 'Secret plan' });
    fireEvent.click(screen.getAllByRole('button', { name: /Menu/ })[0] ?? document.body);
    fireEvent.click(await screen.findByRole('button', { name: 'Sign out' }));
    await screen.findByRole('alertdialog');
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    const words = await screen.findAllByText(/Something went wrong on our side/);
    expect(words.length).toBeGreaterThan(0);
    expect(left).toEqual([]);
  });

  it('says when signing out failed while the data could not be loaded', async () => {
    const { left, sent } = draw((request) => (request.url === '/session' ? refusedSignOut(request) : 'lost'));
    const out = await screen.findByRole('button', { name: 'Sign out' });
    fireEvent.click(out);
    fireEvent.click(out);
    await screen.findByText(/Something went wrong on our side/);
    expect(screen.getAllByRole('alert')).toHaveLength(2);
    expect(sent.filter(({ method }) => method === 'delete')).toHaveLength(1);
    expect(left).toEqual([]);
  });

  it('keeps nothing the person before typed when somebody else turns out to be signed in', async () => {
    const account = { id: 'viewer-1' };
    const { rerenderWith, container } = renderView(withNote(), messages, (request) => {
      if (request.url === '/session') return signedIn;
      const answer = viewerAnswer(false);
      answer.data.data.viewer.id = account.id;
      return answer;
    });
    fireEvent.change(await screen.findByLabelText('Note'), { target: { value: 'mine alone' } });
    container.queries.setQueryData(['private'], 'marks');
    account.id = 'viewer-2';
    at.path = '/subjects';
    rerenderWith(withNote());
    await waitFor(() => {
      expect(container.queries.getQueryData(['private'])).toBeUndefined();
    });
    await waitFor(() => {
      expect(screen.getByLabelText<HTMLInputElement>('Note').value).toBe('');
    });
    at.path = '/dashboard';
  });

  it('leaves when signing out from the page that could not load anything', async () => {
    const { left } = draw((request) => (request.method === 'delete' ? { status: 204 } : 'lost'));
    fireEvent.click(await screen.findByRole('button', { name: 'Sign out' }));
    await waitFor(() => {
      expect(left).toHaveLength(1);
    });
    expect(left[0]).toMatch(/^\/sign-in/);
  });
});
