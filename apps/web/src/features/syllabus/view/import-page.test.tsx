import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { z } from '@/shared/config/zod';
import { renderView } from '@/shared/providers/view-harness';
import type { Reply, Request, Respond } from '@/shared/providers/view-model-harness';
import { ConfirmProvider } from '@/shared/ui/confirm';
import { ToastProvider } from '@/shared/ui/toast';

import { messages } from '../../../../messages/en';

import { draft, received, subjects, syllabus } from './answers';
import { SyllabusImportPage } from './import-page';

const router = { push: vi.fn(), replace: vi.fn() };
const address = { search: 'subject=os&course=os_2026' };
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  useSearchParams: () => new URLSearchParams(address.search),
}));

const answer = (data: unknown): Reply => ({ status: 200, data: { data } });
const problem = (code: string): Reply => ({
  status: 200,
  data: { errors: [{ message: 'no', extensions: { code, requestId: 'r' } }] },
});

/** What the app itself sent. */
const sentSchema = z.object({ variables: z.record(z.string(), z.unknown()) });
const variables = (request: Request | undefined) => sentSchema.parse(request?.body).variables;

interface Server {
  canEdit?: boolean;
  docs?: (typeof received)[];
  current?: ReturnType<typeof syllabus> | null;
  preview?(text: string): Promise<Reply> | Reply;
  imported?(): Promise<Reply> | Reply | 'lost';
  /** Instead of the answer to asking for the documents. */
  documents?(): Reply | 'lost' | undefined;
}

function open({ canEdit = true, docs = [], current = null, preview, imported, documents }: Readonly<Server> = {}) {
  const state = { current };
  const respond: Respond = async (request) => {
    switch (request.operation) {
      case 'SyllabusSubjects': {
        return answer(subjects(canEdit));
      }
      case 'ReceivedSyllabi': {
        return documents?.() ?? answer({ receivedSyllabi: docs });
      }
      case 'Syllabus': {
        return answer({ syllabus: state.current });
      }
      case 'PreviewSyllabus': {
        const { text } = z.object({ text: z.string() }).parse(variables(request));
        return preview === undefined ? answer(draft(text)) : preview(text);
      }
      case 'ImportSyllabus': {
        return imported === undefined ? answer({ importSyllabus: syllabus({ version: 4 }) }) : imported();
      }
      case undefined:
      default: {
        return { status: 404 };
      }
    }
  };
  const surface = (
    <ToastProvider>
      <ConfirmProvider>
        <SyllabusImportPage />
      </ConfirmProvider>
    </ToastProvider>
  );
  const view = renderView(surface, messages, respond);
  /** Away as the Back button goes, which asks nothing. */
  const leave = () => {
    view.rerenderWith(<ToastProvider>{null}</ToastProvider>);
  };
  const comeBack = () => {
    view.rerenderWith(surface);
  };
  return {
    ...view,
    leave,
    comeBack,
    state,
    asked: (name: string) => view.sent.filter(({ operation }) => operation === name),
  };
}

const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });
const type = (text: string) => {
  fireEvent.change(screen.getByRole('textbox', { name: 'Syllabus text' }), { target: { value: text } });
};

/** Whether closing the browser tab would be asked about. */
const asksBeforeClosing = () => {
  const event = new Event('beforeunload', { cancelable: true });
  dispatchEvent(event);
  return event.defaultPrevented;
};

afterEach(() => {
  cleanup();
  router.push.mockReset();
  address.search = 'subject=os&course=os_2026';
});

/** Types a text and imports it. */
const send = async () => {
  await screen.findByRole('textbox', { name: 'Syllabus text' });
  type('Scheduling');
  await screen.findByText('1 unit, 1 topic and 0 subtopics.', { selector: 'p' });
  fireEvent.click(button('Import syllabus'));
};

describe('SyllabusImportPage', () => {
  it('shows how the typed text is read, and imports it with the version there is', async () => {
    const page = open();
    await screen.findByRole('heading', { name: 'Import the OS syllabus' });
    expect(screen.getByText('The structure appears here as you paste.')).toBeDefined();
    expect(button('Import syllabus').disabled).toBe(true);

    type('Scheduling');
    expect(button('Import syllabus').disabled).toBe(true);
    await screen.findByText('1 unit, 1 topic and 0 subtopics.', { selector: 'p' });
    expect(screen.getByText('Not imported (1)')).toBeDefined();
    expect(screen.getByText('Readings, outcomes or similar: not course content')).toBeDefined();
    expect(screen.getByText(/The text has no “Unit” headings/u)).toBeDefined();

    fireEvent.click(button('Import syllabus'));
    await waitFor(() => {
      expect(router.push).toHaveBeenCalledWith('/admin/courses/view?id=os_2026&tab=syllabus');
    });
    expect(variables(page.asked('ImportSyllabus')[0])).toEqual({
      input: { subjectId: 'os', baseVersion: 0, text: 'Scheduling', mode: 'AUTO' },
    });
    expect(await screen.findByText('Imported 2 units and 3 topics')).toBeDefined();
  });

  it('never shows the answer to an older text, and asks only once typing stops', async () => {
    const late = Promise.withResolvers<boolean>();
    const page = open({
      preview: async (text) => {
        if (text === 'first') await late.promise;
        return answer(draft(`read ${text}`));
      },
    });
    await screen.findByRole('textbox', { name: 'Syllabus text' });
    type('fir');
    type('first');
    await waitFor(() => {
      expect(page.asked('PreviewSyllabus')).not.toHaveLength(0);
    });
    expect(page.asked('PreviewSyllabus')).toHaveLength(1);
    type('second');
    await screen.findByText('read second');
    await act(async () => {
      late.resolve(true);
      await late.promise;
    });
    expect(screen.queryByText('read first')).toBeNull();
    type('second and more');
    expect(screen.queryByText('read second')).toBeNull();
    expect(button('Import syllabus').disabled).toBe(true);
  });

  it('refuses a text that is too long without sending it', async () => {
    const page = open();
    await screen.findByRole('textbox', { name: 'Syllabus text' });
    type('a'.repeat(200_001));
    expect(screen.getByText('This text is too long for a syllabus (over 200,000 characters).')).toBeDefined();
    await act(async () => new Promise((resolve) => setTimeout(resolve, 400)));
    expect(page.asked('PreviewSyllabus')).toHaveLength(0);
    expect(button('Import syllabus').disabled).toBe(true);
  });

  it('reads a text file, and refuses one that is too large or not text', async () => {
    open();
    await screen.findByRole('textbox', { name: 'Syllabus text' });
    // A new field for each file, so that the same one can be chosen again.
    const give = (file: File) => {
      fireEvent.change(screen.getByLabelText('Text file'), { target: { files: [file] } });
    };
    give(new File(['x'.repeat(2_000_001)], 'big.txt', { type: 'text/plain' }));
    expect(await screen.findByText('This file is too large for a syllabus (over 2 MB).')).toBeDefined();
    give(new File(['x'], 'plan.pdf', { type: 'application/pdf' }));
    expect(await screen.findByText(/^Only text files/u)).toBeDefined();
    give(new File(['Scheduling'], 'os.txt', { type: 'text/plain' }));
    await waitFor(() => {
      expect(screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Syllabus text' }).value).toBe('Scheduling');
    });
    expect(screen.getByText('os.txt')).toBeDefined();
  });

  it('asks before replacing, and keeps the text when somebody else changed the syllabus', async () => {
    const page = open({
      current: syllabus(),
      imported: () => {
        page.state.current = syllabus({ version: 5 });
        return problem('CONFLICT');
      },
    });
    await screen.findByRole('heading', { name: 'Replace the OS syllabus' });
    type('Scheduling');
    await screen.findByText('1 unit, 1 topic and 0 subtopics.', { selector: 'p' });
    fireEvent.click(button('Replace syllabus'));
    expect(await screen.findByRole('alertdialog', { name: 'Replace the current OS syllabus?' })).toBeDefined();
    fireEvent.click(button('Replace'));
    expect(await screen.findByText(/Somebody else changed this syllabus/u)).toBeDefined();
    expect(screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Syllabus text' }).value).toBe('Scheduling');
    expect(button('Replace syllabus').disabled).toBe(true);
    fireEvent.click(button('Load the newer version'));
    await waitFor(() => {
      expect(button('Replace syllabus').disabled).toBe(false);
    });
  });

  it('offers the received documents first', async () => {
    const page = open({ docs: [received] });
    expect(await screen.findByText('UNIT I Processes')).toBeDefined();
    expect(screen.getByRole('radio').closest('label')?.textContent).toContain('Course plan');
    expect(screen.getByText('A book of the course')).toBeDefined();
    fireEvent.click(button('Import syllabus'));
    await waitFor(() => {
      expect(page.asked('ImportSyllabus')).toHaveLength(1);
    });
  });

  it('tells whoever may not edit why, and asks for no documents', async () => {
    const page = open({ canEdit: false });
    expect(await screen.findByText(/material switch in every course/u)).toBeDefined();
    expect(page.asked('ReceivedSyllabi')).toHaveLength(0);
  });

  it('says there is no such page for a subject the person has no course of', async () => {
    address.search = 'subject=nothing';
    open();
    expect(await screen.findByRole('heading', { level: 2, name: 'This page does not exist' })).toBeDefined();
  });

  it('keeps the form when reading the documents again fails', async () => {
    let isDown = false;
    const page = open({ documents: () => (isDown ? 'lost' : undefined) });
    await screen.findByRole('textbox', { name: 'Syllabus text' });
    type('A long text');
    isDown = true;
    await act(async () => {
      await page.container.queries.invalidateQueries();
    });
    await act(async () => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Syllabus text' }).value).toBe('A long text');
  });

  it('asks for the documents again when there are none to show', async () => {
    let isDown = true;
    open({ documents: () => (isDown ? problem('UNAVAILABLE') : undefined) });
    const again = await screen.findByRole('button', { name: 'Try again' });
    isDown = false;
    fireEvent.click(again);
    expect(await screen.findByRole('textbox', { name: 'Syllabus text' })).toBeDefined();
  });

  it('goes on when the answer was lost and the import is there', async () => {
    const page = open({
      imported: () => {
        page.state.current = syllabus({ version: 1, rawText: 'Scheduling' });
        return 'lost';
      },
    });
    await send();
    await waitFor(() => {
      expect(router.push).toHaveBeenCalledWith('/admin/courses/view?id=os_2026&tab=syllabus');
    });
  });

  it('claims neither way when the answer was lost and something else is there', async () => {
    const page = open({
      imported: () => {
        page.state.current = syllabus({ version: 2, rawText: 'Other words' });
        return 'lost';
      },
    });
    await send();
    expect(await screen.findByText(/it may have been saved/u)).toBeDefined();
    expect(screen.queryByText(/Somebody else changed/u)).toBeNull();
    expect(screen.queryByText(/nothing was saved/u)).toBeNull();
  });

  it('takes a refusal for one, although it comes with status 200', async () => {
    const page = open({
      imported: () => {
        page.state.current = syllabus({ version: 2 });
        return problem('INVALID_INPUT');
      },
    });
    await send();
    await waitFor(() => {
      expect(page.asked('ImportSyllabus')).toHaveLength(1);
    });
    await act(async () => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(screen.queryByText(/it may have been saved/u)).toBeNull();
  });

  it('leaves whoever went elsewhere where they are when the import finishes', async () => {
    const late = Promise.withResolvers<Reply>();
    const page = open({ imported: async () => late.promise });
    await send();
    await waitFor(() => {
      expect(page.asked('ImportSyllabus')).toHaveLength(1);
    });
    page.rerenderWith(<ToastProvider>{null}</ToastProvider>);
    await act(async () => {
      late.resolve(answer({ importSyllabus: syllabus({ version: 4 }) }));
      await late.promise;
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(router.push).not.toHaveBeenCalled();
  });

  it('refuses a file that is not text behind a text name', async () => {
    open();
    await screen.findByRole('textbox', { name: 'Syllabus text' });
    const pdf = new File([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x00, 0xff, 0xfe, 0x8f])], 'os.txt', {
      type: 'text/plain',
    });
    fireEvent.change(screen.getByLabelText('Text file'), { target: { files: [pdf] } });
    expect(await screen.findByText(/^Only text files/u)).toBeDefined();
    expect(screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Syllabus text' }).value).toBe('');
  });

  it('keeps the later of two files chosen quickly', async () => {
    open();
    await screen.findByRole('textbox', { name: 'Syllabus text' });
    const slow = Promise.withResolvers<ArrayBuffer>();
    const first = new File(['first'], 'a.txt', { type: 'text/plain' });
    vi.spyOn(first, 'arrayBuffer').mockReturnValue(slow.promise);
    const give = (file: File) => {
      fireEvent.change(screen.getByLabelText('Text file'), { target: { files: [file] } });
    };
    give(first);
    give(new File(['second'], 'b.txt', { type: 'text/plain' }));
    await screen.findByText('b.txt');
    await act(async () => {
      slow.resolve(new TextEncoder().encode('first').buffer);
      await slow.promise;
    });
    expect(screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'Syllabus text' }).value).toBe('second');
  });

  it('announces that the text is being read, and then what was found', async () => {
    open();
    await screen.findByRole('textbox', { name: 'Syllabus text' });
    const announced = () => screen.getByTestId('read').textContent;
    type('Scheduling');
    expect(announced()).toBe('Reading the text…');
    await waitFor(() => {
      expect(announced()).toBe('1 unit, 1 topic and 0 subtopics.');
    });
  });

  it('asks before a pasted text is left behind', async () => {
    open();
    await screen.findByRole('textbox', { name: 'Syllabus text' });
    expect(asksBeforeClosing()).toBe(false);
    type('A long text');
    expect(asksBeforeClosing()).toBe(true);
    fireEvent.click(screen.getByRole('link', { name: 'Cancel' }));
    expect(await screen.findByRole('alertdialog', { name: 'Leave without saving?' })).toBeDefined();
  });

  it('opens the JSON format from a button, closed at first', async () => {
    open();
    const format = await screen.findByRole('button', { name: 'JSON format' });
    expect(format.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText(/"units"/u)).toBeNull();
    fireEvent.click(format);
    expect(format.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText(/"units"/u)).toBeDefined();
  });
});

const box = async () => screen.findByRole<HTMLTextAreaElement>('textbox', { name: 'Syllabus text' });

describe('the text of an import that was left', () => {
  it('is there again, and counted as not saved', async () => {
    const page = open({ docs: [received] });
    fireEvent.keyDown(await screen.findByRole('tab', { name: /Paste/u }), { key: 'Enter' });
    await box();
    type('Half a syllabus');
    page.leave();
    expect(page.container.importDrafts.isEmpty).toBe(false);
    page.comeBack();
    const again = await box();
    expect(again.value).toBe('Half a syllabus');
  });

  it('is forgotten once it is imported', async () => {
    const page = open();
    await send();
    await waitFor(() => {
      expect(router.push).toHaveBeenCalled();
    });
    expect(page.container.importDrafts.isEmpty).toBe(true);
  });

  it('is forgotten once it is given up', async () => {
    const page = open();
    await box();
    type('Half a syllabus');
    fireEvent.click(screen.getByRole('link', { name: 'Cancel' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Leave' }));
    await waitFor(() => {
      expect(page.container.importDrafts.isEmpty).toBe(true);
    });
  });

  it('is forgotten once it is emptied', async () => {
    const page = open();
    await box();
    type('Half');
    type('');
    expect(page.container.importDrafts.isEmpty).toBe(true);
  });

  it('is not kept for whoever comes next', async () => {
    const page = open();
    await box();
    type('Half a syllabus');
    page.leave();
    page.container.gate.signedOut();
    expect(page.container.importDrafts.isEmpty).toBe(true);
  });
});
