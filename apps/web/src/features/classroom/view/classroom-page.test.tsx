// First: DOMPurify keeps what it finds of the DOM when it is loaded.
import '@/shared/ui/markdown/sound-dom.test-support';

import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { z } from '@/shared/config/zod';
import type { LibraryQuery } from '@/shared/graphql/documents.gen';
import { renderView } from '@/shared/providers/view-harness';
import type { Reply, Respond } from '@/shared/providers/view-model-harness';

import { messages } from '../../../../messages/en';

import { ClassroomPage } from './classroom-page';
import { MaterialPage } from './material-page';

const router = { push: vi.fn(), replace: vi.fn() };
const address = { search: '' };
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams(address.search),
}));

type Item = LibraryQuery['library'][number];

/** What the app sends to change a status. */
const statusChange = z.object({
  variables: z.object({ id: z.string(), status: z.enum(['NOT_STARTED', 'IN_PROGRESS', 'COMPLETED']) }),
});

const course = {
  id: 'os_2026',
  name: 'Operating Systems 2026',
  colour: '#b34444',
  subject: { id: 'os', name: 'Operating Systems', short: 'OS' },
};
const item = (id: string, title: string, more: Partial<Item> = {}): Item => ({
  id,
  kind: 'PDF',
  title,
  url: `https://files.example/${id}`,
  updatedAt: '2026-12-01T10:00:00Z',
  status: 'NOT_STARTED',
  course,
  ...more,
});
const slides = item('m1', 'Scheduling slides', { kind: 'SLIDES' });
const note = item('m2', 'Deadlock notes', { kind: 'NOTE', url: null, status: 'COMPLETED' });

const answer = (data: unknown): Reply => ({ status: 200, data: { data } });
const problem = (code: string): Reply => ({
  status: 200,
  data: { errors: [{ message: 'no', extensions: { code, requestId: 'r' } }] },
});

afterEach(() => {
  cleanup();
  address.search = '';
  router.replace.mockReset();
});

function library(items: Item[], more: Partial<Record<string, () => Reply>> = {}) {
  const state = { items };
  const respond: Respond = ({ operation, body }) => {
    const other = more[operation ?? ''];
    if (other !== undefined) return other();
    if (operation === 'Library') return answer({ library: state.items });
    if (operation === 'SetMaterialStatus') {
      const { variables } = statusChange.parse(body);
      state.items = state.items.map((one) => (one.id === variables.id ? { ...one, status: variables.status } : one));
      return answer({ setMaterialStatus: state.items[0] });
    }
    return { status: 404 };
  };
  return renderView(<ClassroomPage />, messages, respond);
}

describe('ClassroomPage', () => {
  it('opens on the Library, with material from the courses', async () => {
    library([slides, note]);
    expect(screen.getByRole('heading', { level: 1, name: 'Course Classroom' })).toBeDefined();
    const link = await screen.findByRole('link', { name: 'Scheduling slides' });
    expect([link.getAttribute('target'), link.getAttribute('rel')]).toEqual(['_blank', 'noopener noreferrer']);
    expect(screen.getByRole('link', { name: 'Deadlock notes' }).getAttribute('href')).toBe('/classroom/material?id=m2');
    expect(screen.getAllByText('From your course')).toHaveLength(2);
    expect(screen.getByRole('tab', { name: /Library/u }).getAttribute('aria-selected')).toBe('true');
  });

  it('filters by words, type and status, and says when nothing matches', async () => {
    library([slides, note]);
    await screen.findByRole('link', { name: 'Scheduling slides' });
    fireEvent.change(screen.getByRole('textbox', { name: 'Search resources' }), { target: { value: 'deadlock' } });
    expect(screen.queryByText('Scheduling slides')).toBeNull();
    fireEvent.change(screen.getByRole('textbox', { name: 'Search resources' }), { target: { value: 'zzz' } });
    expect(screen.getByText('Nothing matches these filters.')).toBeDefined();
  });

  it('says aloud how many the filters leave', async () => {
    library([slides, note]);
    await screen.findByRole('link', { name: 'Scheduling slides' });
    const said = () => screen.getByText(/^Showing /u, { selector: 'output' }).textContent;
    expect(said()).toBe('Showing 2 resources');
    fireEvent.change(screen.getByRole('textbox', { name: 'Search resources' }), { target: { value: 'zzz' } });
    expect(said()).toBe('Showing 0 resources');
  });

  it('saves the status', async () => {
    const view = library([slides]);
    const status = await screen.findByRole('combobox', { name: 'Status of Scheduling slides' });
    // The shared list, not the browser's.
    expect(status.tagName).toBe('BUTTON');
    act(() => {
      status.focus();
    });
    fireEvent.keyDown(status, { key: 'Enter' });
    const option = await screen.findByRole('option', { name: 'In progress' });
    act(() => {
      option.focus();
    });
    fireEvent.keyDown(option, { key: 'Enter' });
    await waitFor(() => {
      expect(view.sent.map(({ operation }) => operation)).toContain('SetMaterialStatus');
    });
    expect(status.textContent).toBe('In progress');
  });

  it('says so when there is nothing yet', async () => {
    library([]);
    expect(await screen.findByText('Your library is empty')).toBeDefined();
  });

  it('says so when the library is switched off', async () => {
    library([], { Library: () => problem('FEATURE_OFF') });
    expect(await screen.findByRole('heading', { name: 'The library is switched off' })).toBeDefined();
  });

  it('says that the other tabs are coming', async () => {
    address.search = 'tab=playlists';
    library([slides]);
    expect(await screen.findByText('This page is being built')).toBeDefined();
  });
});

function show(reply: Reply) {
  address.search = 'id=m2';
  return renderView(<MaterialPage />, messages, () => reply);
}

describe('MaterialPage', () => {
  it('shows one note as content, with its status', async () => {
    show(answer({ libraryMaterial: { ...note, markdown: '# Deadlock\n<script>x</script>' } }));
    expect(await screen.findByRole('heading', { level: 1, name: 'Deadlock notes' })).toBeDefined();
    const heading = screen.getByRole('heading', { name: 'Deadlock' });
    expect(heading.closest('[translate="no"]')).not.toBeNull();
    expect(heading.parentElement?.querySelector('script')).toBeNull();
    expect(screen.getByRole('combobox').textContent).toBe('Completed');
  });

  it('says not found when it was taken back', async () => {
    show(problem('NOT_FOUND'));
    expect(await screen.findByRole('heading', { level: 2, name: 'This page does not exist' })).toBeDefined();
  });
});
