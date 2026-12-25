import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { viewerAnswer } from '@/features/shell/view/answers';
import type {
  CoursesQuery,
  CreateSignInLinkMutation,
  FeatureFlagsQuery,
  InvitePeopleMutation,
  InvitesQuery,
  PeopleQuery,
  PeopleUploadQuery,
  RemovePersonMutation,
  SetFeatureFlagMutation,
} from '@/shared/graphql/documents.gen';
import { renderView } from '@/shared/providers/view-harness';
import type { Reply, Respond } from '@/shared/providers/view-model-harness';
import { ConfirmProvider } from '@/shared/ui/confirm';

import { messages } from '../../../../messages/en';

import { FlagsPage } from './flags-page';
import { PeoplePage } from './people-page';

vi.mock('next/navigation', () => ({ usePathname: () => '/admin/people', useRouter: () => ({ push: vi.fn() }) }));

const ben: PeopleQuery['people']['nodes'][number] = {
  id: 'person-2',
  email: 'ben@example.com',
  displayName: 'Ben Shah',
  role: 'STUDENT',
  status: 'ACTIVE',
  emailConfirmed: true,
  joinedAt: '2026-10-01T00:00:00Z',
  lastSeenAt: null,
  courses: [],
};

const flag: FeatureFlagsQuery['featureFlags'][number] = {
  name: 'MOCK_TESTS',
  enabled: false,
  updatedAt: null,
  exceptions: [],
};

const made: InvitePeopleMutation['invitePeople'][number] = {
  url: 'https://example.test/join#made-up',
  invite: {
    id: 'invite-1',
    kind: 'PERSONAL',
    state: 'OPEN',
    email: 'cara@example.com',
    displayName: 'Cara Das',
    label: null,
    courses: [],
    uses: 0,
    maxUses: 1,
    createdAt: '2026-12-20T09:00:00Z',
    expiresAt: '2027-01-03T09:00:00Z',
  },
};

// Typed by the contract, so that an answer the API could not give does not compile.
interface Answers {
  readonly InvitePeople: InvitePeopleMutation;
  readonly People: PeopleQuery;
  readonly Courses: CoursesQuery;
  readonly Invites: InvitesQuery;
  readonly FeatureFlags: FeatureFlagsQuery;
  readonly SetFeatureFlag: SetFeatureFlagMutation;
  readonly RemovePerson: RemovePersonMutation;
  readonly CreateSignInLink: CreateSignInLinkMutation;
  readonly PeopleUpload: PeopleUploadQuery;
}

const answers: Answers = {
  InvitePeople: { invitePeople: [made] },
  People: { people: { nodes: [ben], total: 1, endCursor: null } },
  Courses: { courses: [] },
  Invites: { invites: [] },
  FeatureFlags: { featureFlags: [flag] },
  SetFeatureFlag: { setFeatureFlag: flag },
  RemovePerson: { removePerson: ben.id },
  PeopleUpload: { previewPeopleUpload: [] },
  CreateSignInLink: {
    createSignInLink: { url: 'https://example.test/join#made-up', expiresAt: '2027-01-03T09:00:00Z' },
  },
};

const byName: Readonly<Record<string, unknown>> = { ...answers };

/** An answer of a test's own, for the operations it cares about. */
type Override = (request: Parameters<Respond>[0]) => Reply | undefined;

function draw(view: React.ReactNode, isOwner = true, overrides?: Override) {
  const respond: Respond = (request) => {
    if (request.url === '/session') return { status: 200, data: { signedIn: true } };
    const name = request.operation ?? '';
    const own = overrides?.(request);
    if (own !== undefined) return own;
    return name === 'Viewer' ? viewerAnswer(isOwner) : { status: 200, data: { data: byName[name] ?? {} } };
  };
  return renderView(<ConfirmProvider>{view}</ConfirmProvider>, messages, respond);
}

const openMenu = async () => {
  fireEvent.pointerDown(await screen.findByRole('button', { name: 'Actions for Ben Shah' }), {
    button: 0,
    ctrlKey: false,
    pointerType: 'mouse',
  });
  await screen.findByRole('menu');
};
const unconfirmed: Override = ({ operation }) =>
  operation === 'People'
    ? {
        status: 200,
        data: { data: { people: { nodes: [{ ...ben, emailConfirmed: false }], total: 1, endCursor: null } } },
      }
    : undefined;
const whatItMeans = 'Not confirmed: what this means for Ben Shah';

describe('Admin', () => {
  afterEach(cleanup);

  it('is a page that does not exist for somebody who may not be there, and asks for nobody', async () => {
    const { sent } = draw(<PeoplePage />, false);
    expect(await screen.findByRole('link', { name: 'Go to dashboard' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Admin' })).toBeNull();
    expect(sent.map((request) => request.operation)).not.toContain('People');
  });

  it('lists people and asks, by name, before removing one', async () => {
    const { sent } = draw(<PeoplePage />);
    fireEvent.pointerDown(await screen.findByRole('button', { name: 'Actions for Ben Shah' }), {
      button: 0,
      ctrlKey: false,
      pointerType: 'mouse',
    });
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Remove' }));
    const question = await screen.findByRole('alertdialog', { name: 'Remove Ben Shah?' });
    expect(sent.map((request) => request.operation)).not.toContain('RemovePerson');
    fireEvent.click(within(question).getByRole('button', { name: 'Remove' }));
    await waitFor(() => {
      expect(sent.map((request) => request.operation)).toContain('RemovePerson');
    });
  });

  it('says that somebody signed out everywhere gets back in with their password', async () => {
    const { sent } = draw(<PeoplePage />);
    await openMenu();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Sign out everywhere' }));
    const question = await screen.findByRole('alertdialog', { name: 'Sign Ben Shah out everywhere?' });
    expect(question.textContent).toContain('They can sign in again with their password.');
    expect(question.textContent).not.toContain('Google');
    expect(sent.map((request) => request.operation)).not.toContain('SignOutPerson');
  });

  it('marks an address nobody confirmed, and explains the mark when it is pressed', async () => {
    draw(<PeoplePage />, true, unconfirmed);
    const mark = await screen.findByRole('button', { name: whatItMeans });
    expect(mark.textContent).toBe('Not confirmed');
    expect(mark.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByText(/class link and typed this address/)).toBeNull();
    fireEvent.click(mark);
    expect(mark.getAttribute('aria-expanded')).toBe('true');
    const explanation = await screen.findByRole('dialog', { name: 'Not confirmed' });
    expect(mark.getAttribute('aria-controls')).toBe(explanation.id);
    expect(explanation.textContent).toContain('class link and typed this address');
    expect(explanation.textContent).toContain('sets a new password and signs out whoever is using the account');
    // The row's header is read with every cell of the row, so the explanation is no part of it.
    expect(screen.getByRole('rowheader').textContent).not.toContain('class link');
    await waitFor(() => {
      expect(document.activeElement).toBe(explanation);
    });
    fireEvent.keyDown(explanation, { key: 'Escape' });
    await waitFor(() => {
      expect(document.activeElement).toBe(mark);
    });
  });

  it('gives the focus back to the row once a personal link made there is put away', async () => {
    draw(<PeoplePage />, true, unconfirmed);
    await openMenu();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Send a personal link' }));
    const done = await screen.findByRole('button', { name: 'Done' });
    done.focus();
    fireEvent.click(done);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Actions for Ben Shah' }));
  });

  it('leaves a confirmed address without the mark, and offers no personal link for it', async () => {
    draw(<PeoplePage />);
    await openMenu();
    expect(screen.queryByRole('menuitem', { name: 'Send a personal link' })).toBeNull();
    expect(screen.queryByText('Not confirmed')).toBeNull();
  });

  it('makes a personal invite for an unconfirmed person, and shows its link as other new links are', async () => {
    const { sent } = draw(<PeoplePage />, true, unconfirmed);
    await openMenu();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Send a personal link' }));
    const heading = await screen.findByRole('heading', { name: 'Links to pass on' });
    expect(screen.getByDisplayValue(made.url)).toBeTruthy();
    await waitFor(() => {
      expect(document.activeElement).toBe(heading);
    });
    expect(sent.find((request) => request.operation === 'InvitePeople')?.body).toMatchObject({
      variables: { people: [{ email: 'ben@example.com', courseIds: [] }] },
    });
  });

  it('says of a link for a forgotten password what opening it does', async () => {
    draw(<PeoplePage />);
    await openMenu();
    fireEvent.click(screen.getByRole('menuitem', { name: 'Make a new-password link' }));
    await screen.findByRole('heading', { name: 'Links to pass on' });
    expect(
      screen.getByText('For a forgotten password: opening it sets a new password and signs out their other devices.'),
    ).toBeTruthy();
  });

  it('offers a class link without Google, and says that nobody confirms the addresses', async () => {
    draw(<PeoplePage />);
    fireEvent.click(await screen.findByRole('radio', { name: 'Class link' }));
    expect(
      screen.getByText('Everybody with the link can join with an address they type. Nobody confirms it.'),
    ).toBeTruthy();
  });

  it('takes the focus to a sign-in link once it is made, so that it is seen and read out', async () => {
    draw(<PeoplePage />);
    fireEvent.pointerDown(await screen.findByRole('button', { name: 'Actions for Ben Shah' }), {
      button: 0,
      ctrlKey: false,
      pointerType: 'mouse',
    });
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Make a new-password link' }));
    const heading = await screen.findByRole('heading', { name: 'Links to pass on' });
    await waitFor(() => {
      expect(document.activeElement).toBe(heading);
    });
  });

  it('keeps links that were not copied yet when the way of inviting changes, until Done', async () => {
    draw(<PeoplePage />);
    fireEvent.change(await screen.findByLabelText('E-mail address'), { target: { value: 'cara@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Make the invite' }));
    await screen.findByDisplayValue(made.url);
    fireEvent.click(screen.getByRole('radio', { name: 'Several' }));
    expect(screen.getByDisplayValue(made.url)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    await waitFor(() => {
      expect(screen.queryByDisplayValue(made.url)).toBeNull();
    });
  });

  it.each([
    ['one person', 'One person', 'E-mail address', 'Make the invite'],
    ['a class link', 'Class link', 'How many people may use it', 'Make the class link'],
  ])('takes the focus to what is wrong for %s, and reads the reason with it', async (_name, way, label, send) => {
    draw(<PeoplePage />);
    fireEvent.click(await screen.findByRole('radio', { name: way }));
    const linkFor = screen.queryByLabelText('What the link is for');
    if (linkFor !== null) fireEvent.change(linkFor, { target: { value: 'Autumn class' } });
    const input = screen.getByLabelText<HTMLInputElement>(label);
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: send }));
    await waitFor(() => {
      expect(document.activeElement).toBe(input);
    });
    expect(input.getAttribute('aria-invalid')).toBe('true');
    const described = input.getAttribute('aria-describedby');
    const reason = [...document.querySelectorAll('p')].find((paragraph) => paragraph.id === described);
    expect(reason?.textContent).not.toBe('');
  });

  it('turns a feature on', async () => {
    const { sent } = draw(<FlagsPage />);
    fireEvent.click(await screen.findByRole('switch', { name: 'Mock tests for everybody' }));
    await waitFor(() => {
      expect(sent.map((request) => request.operation)).toContain('SetFeatureFlag');
    });
  });

  it('leaves the focus on the choice of person once an exception is added, as the button is then disabled', async () => {
    draw(<FlagsPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Add exception to Mock tests' }));
    const person = screen.getByRole('combobox', { name: 'Person' });
    fireEvent.keyDown(person, { key: 'Enter' });
    fireEvent.keyDown(await screen.findByRole('option', { name: /Ben Shah/ }), { key: 'Enter' });
    // The list hands the focus back a moment after it closes.
    await waitFor(() => {
      expect(document.activeElement).toBe(person);
    });
    const add = screen.getByRole('button', { name: 'Add exception' });
    add.focus();
    fireEvent.click(add);
    await waitFor(() => {
      expect(document.activeElement).toBe(person);
    });
  });

  it('keeps the focus close by after new links are put away', async () => {
    draw(<PeoplePage />);
    const address = await screen.findByLabelText('E-mail address');
    fireEvent.change(address, { target: { value: 'cara@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Make the invite' }));
    const done = await screen.findByRole('button', { name: 'Done' });
    done.focus();
    fireEvent.click(done);
    expect(screen.queryByRole('button', { name: 'Done' })).toBeNull();
    // A box around the form would have no name and no outline.
    expect(document.activeElement).toBe(address);
  });

  it('keeps the focus on the file field after another file is asked for', async () => {
    draw(<PeoplePage />);
    fireEvent.click(await screen.findByRole('radio', { name: 'From a CSV file' }));
    const field = screen.getByLabelText('CSV file');
    fireEvent.change(field, { target: { files: [new File(['email\n'], 'people.csv')] } });
    const other = await screen.findByRole('button', { name: 'Choose another file' });
    other.focus();
    fireEvent.click(other);
    expect(document.activeElement).toBe(field);
  });

  it('says so when the browser refuses to copy, and leaves the link to copy by hand', async () => {
    const write = vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'));
    draw(<PeoplePage />);
    const address = await screen.findByLabelText('E-mail address');
    fireEvent.change(address, { target: { value: 'cara@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Make the invite' }));
    const copy = await screen.findByRole('button', { name: 'Copy the link for Cara Das' });
    fireEvent.click(copy);
    const said = await screen.findByRole('alert');
    expect(said.textContent).toContain('did not allow copying');
    expect(screen.getByDisplayValue(made.url)).toBeTruthy();
    write.mockResolvedValue();
    fireEvent.click(copy);
    await waitFor(() => {
      expect(screen.queryByRole('alert')).toBeNull();
    });
    expect(copy.textContent).toBe('Copied');
    write.mockRestore();
  });

  it('does not take a failure away with the links, when Done is pressed', async () => {
    let asked = 0;
    draw(<PeoplePage />, true, ({ operation }) => {
      if (operation !== 'InvitePeople') return;
      asked += 1;
      const refused = { errors: [{ message: 'm', extensions: { code: 'CONFLICT' } }] };
      return { status: 200, data: asked === 1 ? { data: answers.InvitePeople } : refused };
    });
    const address = await screen.findByLabelText('E-mail address');
    const invite = () => {
      fireEvent.change(address, { target: { value: 'cara@example.com' } });
      fireEvent.click(screen.getByRole('button', { name: 'Make the invite' }));
    };
    invite();
    await screen.findByDisplayValue(made.url);
    invite();
    const said = await screen.findByRole('alert');
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(screen.queryByDisplayValue(made.url)).toBeNull();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.getByRole('alert')).toBe(said);
  });

  it('puts the focus on the search field after sign-in links are put away with nobody listed', async () => {
    draw(<PeoplePage />, true, ({ operation, body }) => {
      if (operation !== 'People' || JSON.stringify(body).includes('"search":null')) return;
      return { status: 200, data: { data: { people: { nodes: [], total: 0, endCursor: null } } } };
    });
    fireEvent.pointerDown(await screen.findByRole('button', { name: 'Actions for Ben Shah' }), {
      button: 0,
      ctrlKey: false,
      pointerType: 'mouse',
    });
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Make a new-password link' }));
    await screen.findByRole('heading', { name: 'Links to pass on' });
    const search = screen.getByRole('textbox', { name: 'Search by name or e-mail' });
    fireEvent.change(search, { target: { value: 'nobody' } });
    await screen.findByText('Nobody matches that search.');
    const done = screen.getByRole('button', { name: 'Done' });
    done.focus();
    fireEvent.click(done);
    expect(document.activeElement).toBe(search);
  });
});
