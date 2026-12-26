import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { z } from '@/shared/config/zod';
import { renderView } from '@/shared/providers/view-harness';
import type { Reply, Request, Respond } from '@/shared/providers/view-model-harness';
import { ConfirmProvider } from '@/shared/ui/confirm';
import { ToastProvider } from '@/shared/ui/toast';

import { messages } from '../../../../messages/en';
import { useSyllabusTrouble } from '../viewmodel/use-syllabus-trouble';

import { type Syllabus, subjects, syllabus, topic } from './answers';
import { SubjectSyllabus } from './subject-syllabus';

const answer = (data: unknown): Reply => ({ status: 200, data: { data } });
const problem = (code: string): Reply => ({
  status: 200,
  data: { errors: [{ message: 'no', extensions: { code, requestId: 'r' } }] },
});

/** What the app itself sent. */
const sentSchema = z.object({ variables: z.object({ baseVersion: z.number() }).loose() });
const variables = (request: Request | undefined) => sentSchema.parse(request?.body).variables;

interface Server {
  canEdit?: boolean;
  current?: Syllabus | null;
  change?(request: Request): Promise<Reply | 'lost'> | Reply | 'lost';
  /** Instead of the answer to reading the syllabus, or merging. */
  read?(): Promise<Reply | undefined>;
  merge?(): Reply;
  undo?(): Reply;
}

const surface = (isOpen: boolean) => (
  <ToastProvider>
    <ConfirmProvider>
      <Trouble />
      {isOpen && <SubjectSyllabus subjectId="os" importHref="/admin/courses/syllabus?subject=os&course=os_2026" />}
    </ConfirmProvider>
  </ToastProvider>
);

/** What the Admin tab would be told. */
function Trouble() {
  return <span data-testid="trouble">{String(useSyllabusTrouble('os'))}</span>;
}
function open({ canEdit = true, current = syllabus(), change, read, merge, undo }: Readonly<Server> = {}) {
  const state = { current };
  const changed = (request: Request) => {
    const { baseVersion } = variables(request);
    state.current = { ...(state.current ?? syllabus()), version: baseVersion + 1 };
    return state.current;
  };
  const respond: Respond = async (request) => {
    switch (request.operation) {
      case 'SyllabusSubjects': {
        return answer(subjects(canEdit));
      }
      case 'ReceivedSyllabi': {
        return answer({ receivedSyllabi: [] });
      }
      case 'Syllabus': {
        return (await read?.()) ?? answer({ syllabus: state.current });
      }
      case 'ChangeSyllabus': {
        return change === undefined ? answer({ changeSyllabus: changed(request) }) : change(request);
      }
      case 'MergeRepeatedTopics': {
        return merge?.() ?? answer({ mergeRepeatedTopics: { ...changed(request), repeats: [] } });
      }
      case 'UndoMerge': {
        return undo?.() ?? answer({ undoMerge: changed(request) });
      }
      case 'RemoveSyllabus': {
        state.current = null;
        return answer({ removeSyllabus: subjects(canEdit).courses[0]?.subject });
      }
      case undefined:
      default: {
        return { status: 404 };
      }
    }
  };
  const view = renderView(surface(true), messages, respond);
  /** As when somebody goes to another page. */
  const leave = () => {
    view.rerenderWith(surface(false));
  };
  /** As when a newer version is read in the background. */
  const reread = async () => {
    await act(async () => {
      await view.container.queries.invalidateQueries();
      // What it read is drawn a moment later.
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
  };
  return {
    ...view,
    state,
    leave,
    reread,
    asked: (name: string) => view.sent.filter(({ operation }) => operation === name),
  };
}

const trouble = () => screen.getByTestId('trouble').textContent;
const wait = async (ms: number) => act(async () => new Promise((resolve) => setTimeout(resolve, ms)));
const theirs = (version: number) => {
  const [first, second] = syllabus().units;
  if (first === undefined || second === undefined) throw new Error('no units');
  return syllabus({
    version,
    units: [{ ...first, topics: [topic('t1', 'Their words'), topic('t2', 'Threads')] }, second],
  });
};

const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });
const edit = async () => {
  fireEvent.click(await screen.findByRole('button', { name: 'Edit syllabus' }));
};
const titles = () => screen.getAllByRole<HTMLInputElement>('textbox', { name: 'Topic title' });
const retype = (index: number, value: string) => {
  const field = titles()[index];
  if (field === undefined) throw new Error('no such field');
  field.focus();
  fireEvent.change(field, { target: { value } });
  fireEvent.blur(field);
};

/** Whether closing the browser tab would be asked about. */
const asksBeforeClosing = () => {
  const event = new Event('beforeunload', { cancelable: true });
  dispatchEvent(event);
  return event.defaultPrevented;
};

afterEach(cleanup);

describe('SubjectSyllabus', () => {
  it('shows units and, one unit at a time, their topics', async () => {
    open();
    const first = await screen.findByRole('button', { name: /Unit 1: Processes/u });
    expect(first.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText('Process states').closest('[translate="no"]')).not.toBeNull();
    expect(screen.queryByText('Paging')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Unit 2: Memory/u }));
    expect(screen.getByText('Paging')).toBeDefined();
    expect(screen.getByText('Changes reach everyone who has this subject.')).toBeDefined();
  });

  it('gives whoever may only read the tree and the reason, and no way to change it', async () => {
    open({ canEdit: false });
    await screen.findByText('Process states');
    expect(screen.getByText(/material switch in every course/u)).toBeDefined();
    expect(screen.queryByRole('button', { name: 'Edit syllabus' })).toBeNull();
    expect(screen.queryByRole('tab', { name: 'Source' })).toBeNull();
  });

  it('sends quick changes one after the other, each with the version before', async () => {
    const page = open();
    await edit();
    retype(0, 'States');
    retype(1, 'Kernel threads');
    fireEvent.click(screen.getAllByRole('button', { name: 'Move topic down' })[0] ?? document.body);
    await waitFor(() => {
      expect(page.asked('ChangeSyllabus')).toHaveLength(3);
    });
    expect(page.asked('ChangeSyllabus').map((request) => variables(request))).toMatchObject([
      { baseVersion: 3, change: { updateTopic: { id: 't1', title: 'States' } } },
      { baseVersion: 4, change: { updateTopic: { id: 't2', title: 'Kernel threads' } } },
      { baseVersion: 5, change: { moveTopic: { id: 't1', direction: 'DOWN' } } },
    ]);
  });

  it('keeps what was typed after a conflict, and offers the newer version', async () => {
    const page = open({
      change: () => {
        page.state.current = syllabus({ version: 8 });
        return problem('CONFLICT');
      },
    });
    await edit();
    retype(0, 'My words');
    expect(await screen.findByText(/Somebody else changed this syllabus/u)).toBeDefined();
    retype(1, 'More of mine');
    expect(titles()[0]?.value).toBe('My words');
    expect(screen.getByRole('list', { name: 'Not saved' }).textContent).toContain('My words');
    expect(screen.getByRole('list', { name: 'Not saved' }).textContent).toContain('More of mine');
    expect(page.asked('ChangeSyllabus')).toHaveLength(1);
    fireEvent.click(button('Load the newer version'));
    await waitFor(() => {
      expect(titles()[0]?.value).toBe('Process states');
    });
    expect(screen.queryByText(/Somebody else changed/u)).toBeNull();
  });

  it('asks for the present state after a lost answer before trying again', async () => {
    let isLost = true;
    const page = open({
      change: () => {
        const reply = isLost ? ('lost' as const) : answer({ changeSyllabus: syllabus({ version: 4 }) });
        isLost = false;
        return reply;
      },
    });
    await edit();
    retype(0, 'States');
    const again = await screen.findByRole('button', { name: 'Try again' });
    expect(page.asked('Syllabus').length).toBeGreaterThan(1);
    fireEvent.click(again);
    await waitFor(() => {
      expect(page.asked('ChangeSyllabus')).toHaveLength(2);
    });
  });

  it('asks before deleting a topic, and moves the focus to the next one', async () => {
    const page = open({
      change: () => {
        const [first, second] = syllabus().units;
        if (first === undefined || second === undefined) throw new Error('no units');
        page.state.current = syllabus({ version: 4, units: [{ ...first, topics: [topic('t2', 'Threads')] }, second] });
        return answer({ changeSyllabus: page.state.current });
      },
    });
    await edit();
    const remove = screen.getAllByRole('button', { name: 'Delete topic' })[0];
    remove?.focus();
    fireEvent.click(remove ?? document.body);
    const dialog = await screen.findByRole('alertdialog', { name: 'Delete this topic?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
    await waitFor(() => {
      expect(titles()).toHaveLength(2);
    });
    await waitFor(() => {
      expect(document.activeElement).toBe(titles()[0]);
    });
  });

  it('starts an empty syllabus by hand at version 0', async () => {
    const page = open({ current: null });
    fireEvent.click(await screen.findByRole('button', { name: 'Enter units by hand' }));
    fireEvent.click(button('Add unit'));
    fireEvent.change(screen.getByRole('textbox', { name: 'Label, e.g. Unit 1' }), { target: { value: ' Unit  1 ' } });
    fireEvent.click(button('Add'));
    await waitFor(() => {
      expect(page.asked('ChangeSyllabus')).toHaveLength(1);
    });
    expect(variables(page.asked('ChangeSyllabus')[0])).toEqual({
      subjectId: 'os',
      baseVersion: 0,
      change: { addUnit: { label: 'Unit 1', title: '' } },
    });
    // The form stays for the next unit, also now that there is a syllabus.
    expect(await screen.findByRole('tab', { name: 'Source' })).toBeDefined();
    expect(screen.getByRole('textbox', { name: 'Label, e.g. Unit 1' })).toBeDefined();
  });

  it('merges repeated topics, with an Undo from the version the merge gave', async () => {
    const page = open({
      current: syllabus({ repeats: [{ keep: { id: 't1', name: 'Process states' } }] }),
    });
    expect(
      await screen.findByText('Process states', { selector: '[aria-label="Repeated topics"] [translate="no"]' }),
    ).toBeDefined();
    fireEvent.click(button('Merge them, keeping ticks and notes'));
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    // The button that was pressed is gone, so the focus is on what it changed.
    await waitFor(() => {
      expect(document.activeElement).not.toBe(document.body);
    });
    expect(document.activeElement?.firstElementChild?.getAttribute('aria-label')).toBe('Units');
    await waitFor(() => {
      expect(page.asked('UndoMerge')).toHaveLength(1);
    });
    expect(variables(page.asked('UndoMerge')[0])).toMatchObject({
      baseVersion: 4,
    });
  });

  it('says where it came from, and asks before removing it', async () => {
    const page = open();
    await screen.findByText('Process states');
    const source = screen.getByRole('tab', { name: 'Source' });
    act(() => {
      source.focus();
    });
    fireEvent.mouseDown(source);
    expect(await screen.findByText('Pasted syllabus text')).toBeDefined();
    expect(screen.getByText(/^Unit 1\s+Processes\s+Threads$/u)).toBeDefined();
    expect(screen.getByRole('link', { name: 'Replace syllabus' }).getAttribute('href')).toContain(
      '/admin/courses/syllabus?subject=os',
    );
    fireEvent.click(button('Remove syllabus'));
    const dialog = await screen.findByRole('alertdialog', { name: 'Remove the OS syllabus?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Remove syllabus' }));
    const empty = await screen.findByRole('heading', { name: 'Syllabus not uploaded yet' });
    await waitFor(() => {
      expect(document.activeElement?.contains(empty)).toBe(true);
    });
    expect(variables(page.asked('RemoveSyllabus')[0])).toMatchObject({
      baseVersion: 3,
    });
  });

  it('lets a refused change go, keeps its words in the field and says why', async () => {
    let isRefused = true;
    const page = open({
      change: (request) => {
        if (!isRefused) return answer({ changeSyllabus: syllabus({ version: variables(request).baseVersion + 1 }) });
        isRefused = false;
        return problem('INVALID_INPUT');
      },
    });
    await edit();
    retype(0, 'Refused words');
    retype(1, 'Good words');
    await waitFor(() => {
      expect(page.asked('ChangeSyllabus')).toHaveLength(2);
    });
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(screen.getByRole('list', { name: 'Not saved' }).textContent).toContain('Refused words');
    expect(titles()[0]?.value).toBe('Refused words');
    // The field hears of the refusal a moment after the next change has gone.
    await waitFor(() => {
      expect(titles()[0]?.getAttribute('aria-invalid')).toBe('true');
    });
    expect(trouble()).toBe('true');
    // Left as it is, it is not sent again; corrected, it is.
    titles()[0]?.focus();
    titles()[0]?.blur();
    expect(page.asked('ChangeSyllabus')).toHaveLength(2);
    retype(0, 'Corrected');
    await waitFor(() => {
      expect(page.asked('ChangeSyllabus')).toHaveLength(3);
    });
    fireEvent.click(button('Dismiss'));
    expect(trouble()).toBe('false');
  });

  it('keeps the word about unsaved changes in view, and tells the tab', async () => {
    open({ change: () => problem('CONFLICT') });
    await edit();
    expect(trouble()).toBe('false');
    retype(0, 'My words');
    const banner = await screen.findByRole('alert');
    expect(banner.className).toContain('sticky');
    expect(trouble()).toBe('true');
  });

  it('treats words that changed while a field was typed in as a conflict', async () => {
    const page = open();
    await edit();
    const field = titles()[0];
    field?.focus();
    fireEvent.change(field ?? document.body, { target: { value: 'My words' } });
    page.state.current = theirs(4);
    await page.reread();
    field?.blur();
    expect(await screen.findByText(/Somebody else changed this syllabus/u)).toBeDefined();
    await wait(50);
    expect(page.asked('ChangeSyllabus')).toHaveLength(0);
    fireEvent.click(button('Load the newer version'));
    await waitFor(() => {
      expect(titles()[0]?.value).toBe('Their words');
    });
    // What has to be typed again is still there.
    expect(screen.getByRole('list', { name: 'Your words' }).textContent).toContain('My words');
  });

  it('takes the answer to a change as what there is, without reading again or waiting for it', async () => {
    let isStuck = false;
    const stuck = Promise.withResolvers<Reply>();
    const page = open({ read: async () => (isStuck ? stuck.promise : undefined) });
    await edit();
    const reads = page.asked('Syllabus').length;
    isStuck = true;
    retype(0, 'one');
    retype(1, 'two');
    await waitFor(() => {
      expect(page.asked('ChangeSyllabus')).toHaveLength(2);
    });
    expect(page.asked('Syllabus')).toHaveLength(reads);
  });

  it('does not take the focus back to an arrow once that change is through', async () => {
    open();
    await edit();
    const down = screen.getAllByRole('button', { name: 'Move topic down' })[0];
    down?.focus();
    fireEvent.click(down ?? document.body);
    await wait(100);
    // Somebody goes on to another field, and then clicks an empty place.
    const field = titles()[2];
    field?.focus();
    fireEvent.change(field ?? document.body, { target: { value: 'Pages' } });
    field?.blur();
    expect(document.activeElement).toBe(document.body);
    await wait(100);
    expect(document.activeElement).toBe(document.body);
  });

  it('says that there is a newer version after a conflict on merging, not to reload', async () => {
    const page = open({
      current: syllabus({ repeats: [{ keep: { id: 't1', name: 'Process states' } }] }),
      merge: () => problem('CONFLICT'),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Merge them, keeping ticks and notes' }));
    expect(await screen.findByText(/You now see the newer version/u)).toBeDefined();
    expect(screen.queryByText(/Reload the page/u)).toBeNull();
    expect(page.asked('MergeRepeatedTopics')).toHaveLength(1);
  });

  it('says that an Undo failed, also after the page was left', async () => {
    const page = open({
      current: syllabus({ repeats: [{ keep: { id: 't1', name: 'Process states' } }] }),
      undo: () => problem('CONFLICT'),
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Merge them, keeping ticks and notes' }));
    const undo = await screen.findByRole('button', { name: 'Undo' });
    page.leave();
    fireEvent.click(undo);
    expect(await screen.findByText(/Could not undo/u)).toBeDefined();
  });

  it('asks before unsaved changes are left behind', async () => {
    open({ change: () => problem('CONFLICT') });
    await edit();
    expect(asksBeforeClosing()).toBe(false);
    retype(0, 'My words');
    await screen.findByRole('alert');
    expect(asksBeforeClosing()).toBe(true);
  });

  it('does not say that a change was not saved when nobody can tell', async () => {
    const page = open({
      change: () => {
        page.state.current = syllabus({ version: 6 });
        return 'lost';
      },
    });
    await edit();
    retype(0, 'My words');
    const banner = await screen.findByText(/Your change may have been saved/u);
    expect(banner.closest('[role="alert"]')?.textContent).not.toMatch(/not (been )?saved/iu);
    fireEvent.click(button('Load the newer version'));
    const kept = await screen.findByRole('list', { name: 'Your words' });
    expect(kept.closest('[role="alert"]')?.textContent).not.toMatch(/not (been )?saved/iu);
  });

  it('moves a topic to another unit from the shared list, filled once it is reached for', async () => {
    const page = open();
    await edit();
    const [list] = screen.getAllByRole('combobox', { name: 'Move topic to another unit' });
    if (list === undefined) throw new Error('no list');
    expect(list.tagName).toBe('BUTTON');
    expect(list.textContent).toBe('Move to…');
    // Nothing of the other units is in the page before that.
    expect(document.querySelectorAll('option')).toHaveLength(0);
    act(() => {
      list.focus();
    });
    fireEvent.keyDown(list, { key: 'Enter' });
    const unit = await screen.findByRole('option', { name: 'Unit 2' });
    expect(screen.getAllByRole('option')).toHaveLength(1);
    act(() => {
      unit.focus();
    });
    fireEvent.keyDown(unit, { key: 'Enter' });
    await waitFor(() => {
      expect(page.asked('ChangeSyllabus')).toHaveLength(1);
    });
    expect(variables(page.asked('ChangeSyllabus')[0])).toMatchObject({
      change: { moveTopicToUnit: { id: 't1', unitId: 'u2' } },
    });
  });
});

const agree = async (title: string, label: string) => {
  const dialog = await screen.findByRole('alertdialog', { name: title });
  fireEvent.click(within(dialog).getByRole('button', { name: label }));
};
/** A button as the keyboard presses it: it has the focus. */
const press = (name: string) => {
  button(name).focus();
  fireEvent.click(button(name));
};
const focused = async (find: () => Element) => {
  await waitFor(() => {
    expect(document.activeElement).toBe(find());
  });
};

describe('where the focus goes', () => {
  it('is on what took the place of a button that went away', async () => {
    open();
    await screen.findByRole('button', { name: 'Edit syllabus' });
    press('Edit syllabus');
    await focused(() => button('Done editing'));
    press('Done editing');
    await focused(() => button('Edit syllabus'));
  });

  it('is in the editor after it was started by hand', async () => {
    open({ current: null });
    await screen.findByRole('button', { name: 'Enter units by hand' });
    press('Enter units by hand');
    await focused(() => button('Add unit'));
  });

  it('is on a neighbour after a unit was deleted, however fast the answer is', async () => {
    const view = open();
    await edit();
    const [remove] = screen.getAllByRole('button', { name: 'Delete unit' });
    remove?.focus();
    if (remove !== undefined) fireEvent.click(remove);
    // The answer changes nothing by itself here: the syllabus that is read afterwards has one unit less.
    view.state.current = syllabus({ version: 4, units: syllabus().units.slice(1) });
    await agree('Delete Unit 1?', 'Delete unit');
    await view.reread();
    await focused(() => screen.getByRole('textbox', { name: 'Unit label' }));
  });

  it('is in the empty state after the syllabus was removed', async () => {
    open();
    const source = await screen.findByRole('tab', { name: 'Source' });
    source.focus();
    fireEvent.keyDown(source, { key: 'Enter' });
    await screen.findByRole('button', { name: 'Remove syllabus' });
    press('Remove syllabus');
    await agree('Remove the OS syllabus?', 'Remove syllabus');
    await focused(() => screen.getByText('Syllabus not uploaded yet').closest('[tabindex="-1"]') ?? document.body);
  });

  it('stays in a field that was saved with Enter', async () => {
    const view = open();
    await edit();
    const [field] = titles();
    field?.focus();
    if (field !== undefined) {
      fireEvent.change(field, { target: { value: 'Other words' } });
      fireEvent.keyDown(field, { key: 'Enter' });
    }
    await waitFor(() => {
      expect(view.asked('ChangeSyllabus')).toHaveLength(1);
    });
    expect(document.activeElement).toBe(field);
  });
});

describe('a field typed again while its first save is on the way', () => {
  it('sends both, one after the other, with no talk of somebody else', async () => {
    const first = Promise.withResolvers<Reply>();
    let asked = 0;
    const view = open({
      change: async (request) => {
        asked += 1;
        if (asked === 1) return first.promise;
        const { baseVersion } = variables(request);
        return answer({ changeSyllabus: syllabus({ version: baseVersion + 1 }) });
      },
    });
    await edit();
    const [field] = titles();
    if (field === undefined) throw new Error('no such field');
    field.focus();
    for (const words of ['Once', 'Twice', 'Three times']) {
      fireEvent.change(field, { target: { value: words } });
      fireEvent.keyDown(field, { key: 'Enter' });
    }
    await act(async () => {
      first.resolve(answer({ changeSyllabus: syllabus({ version: 4 }) }));
      await first.promise;
    });
    await waitFor(() => {
      expect(view.asked('ChangeSyllabus')).toHaveLength(3);
    });
    expect(view.asked('ChangeSyllabus').map((request) => variables(request).baseVersion)).toEqual([3, 4, 5]);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});

const units = (each: number) =>
  syllabus().units.map((unit, u) => ({
    ...unit,
    topics: Array.from({ length: each }, (_, at) => topic(`t${String(u)}-${String(at)}`, `Topic ${String(at)}`)),
  }));

describe('the editor of a very long syllabus', () => {
  type Told = (entries: readonly { readonly isIntersecting: boolean }[]) => void;
  const seen: Told[] = [];
  class Watcher {
    readonly #tell: Told;
    public constructor(tell: Told) {
      this.#tell = tell;
    }
    public observe() {
      seen.push(this.#tell);
    }
    public readonly disconnect = vi.fn();
  }
  afterEach(() => {
    vi.unstubAllGlobals();
    seen.length = 0;
  });

  it('draws the topics of a unit only once it is come near', async () => {
    vi.stubGlobal('IntersectionObserver', Watcher);
    open({ current: syllabus({ units: units(200) }) });
    await edit();
    expect(titles()).toHaveLength(200);
    const [tell] = seen;
    if (tell === undefined) throw new Error('nothing is watched');
    act(() => {
      tell([{ isIntersecting: true }]);
    });
    expect(titles()).toHaveLength(400);
  });

  it('draws a syllabus of usual length whole', async () => {
    vi.stubGlobal('IntersectionObserver', Watcher);
    open({ current: syllabus({ units: units(20) }) });
    await edit();
    expect(titles()).toHaveLength(40);
  });
});
