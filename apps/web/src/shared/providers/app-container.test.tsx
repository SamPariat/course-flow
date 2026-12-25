import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { useSession } from '@/features/session/viewmodel/use-session';
import { TabNews } from '@/shared/api/tab-news';

import { type Respond, testApp } from './view-model-harness';

/** Channels of one browser: what one posts, the others hear. */
function browser() {
  const open = new Set<EventTarget>();
  const posted: unknown[] = [];
  const connect = () => {
    const channel = Object.assign(new EventTarget(), {
      postMessage: (data: unknown) => {
        posted.push(data);
        for (const other of open) if (other !== channel) other.dispatchEvent(new MessageEvent('message', { data }));
      },
      close: () => {
        open.delete(channel);
      },
    });
    open.add(channel);
    return channel;
  };
  return Object.assign(connect, { posted });
}

const person = (id: string) => ({
  id,
  displayName: id,
  email: `${id}@example.com`,
  role: 'STUDENT',
  timeZone: 'UTC',
  dayEndsHour: 4,
  features: [],
  can: { openAdmin: false, managePeople: false, manageFlags: false, manageCourses: false, createCourses: false },
});

/** One cookie for the whole browser, so every tab gets the same answer. */
const cookie: { who: string | undefined } = { who: 'ana' };
const api: Respond = ({ url, method }) => {
  if (url !== '/session') return { status: 200, data: { data: { viewer: person(cookie.who ?? '') } } };
  if (method === 'delete') cookie.who = undefined;
  return method === 'get' ? { status: 200, data: { signedIn: cookie.who !== undefined } } : { status: 204 };
};

function Who() {
  const { status, viewer } = useSession();
  return <p>{viewer?.displayName ?? status}</p>;
}

function tab(open: ReturnType<typeof browser>) {
  const app = testApp(api, { tabs: new TabNews(open) });
  const stop = app.container.follow();
  const view = render(<Who />, { wrapper: app.Wrapper });
  return {
    ...app,
    stop,
    view,
    shows: async (text: string) =>
      waitFor(() => {
        expect(view.container.textContent).toBe(text);
      }),
  };
}

const settle = async () => act(async () => new Promise((resolve) => setTimeout(resolve, 30)));

describe('AppContainer, following who is signed in', () => {
  afterEach(() => {
    cleanup();
    cookie.who = 'ana';
  });

  it('notices in one tab that another signed out', async () => {
    const open = browser();
    const first = tab(open);
    const second = tab(open);
    await first.shows('ana');
    await second.shows('ana');
    await act(async () => {
      await first.container.sessions.signOut();
      first.container.gate.signedOut();
    });
    await second.shows('signed-out');
  });

  it('notices in one tab that somebody else signed in in another', async () => {
    const open = browser();
    const first = tab(open);
    await first.shows('ana');
    first.container.queries.setQueryData(['private'], 'her marks');
    cookie.who = 'bo';
    act(() => {
      tab(open).container.gate.signedIn();
    });
    await first.shows('bo');
    expect(first.container.queries.getQueryData(['private'])).toBeUndefined();
  });

  it('asks again who is there when the browser shows a page as it was left', async () => {
    const app = tab(browser());
    await app.shows('ana');
    cookie.who = 'bo';
    act(() => {
      dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }));
    });
    await app.shows('bo');
    app.stop();
    expect(screen.queryByText('ana')).toBeNull();
  });

  it('asks only who is there when another tab is opened', async () => {
    const open = browser();
    const first = tab(open);
    await first.shows('ana');
    const asked = first.sent.length;
    const second = tab(open);
    await second.shows('ana');
    await settle();
    expect(first.sent.slice(asked).map(({ operation }) => operation)).toEqual(['Viewer']);
  });

  it('notices somebody else found signed in when a page loads', async () => {
    const open = browser();
    const first = tab(open);
    await first.shows('ana');
    first.container.queries.setQueryData(['private'], 'her marks');
    cookie.who = 'bo';
    tab(open);
    await first.shows('bo');
    expect(first.container.queries.getQueryData(['private'])).toBeUndefined();
  });

  it('does not tell in turn what it was told', async () => {
    const open = browser();
    const first = tab(open);
    const second = tab(open);
    await first.shows('ana');
    await second.shows('ana');
    await settle();
    expect(open.posted).toEqual(['here']);
  });
});
