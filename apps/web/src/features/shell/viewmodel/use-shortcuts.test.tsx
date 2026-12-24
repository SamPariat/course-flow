import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Checkbox } from '@/shared/ui/checkbox';
import { Select } from '@/shared/ui/select';

import { useShortcuts } from './use-shortcuts';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

const handlers = { onSearch: vi.fn(), onActions: vi.fn(), onHelp: vi.fn(), onTimer: vi.fn() };

function Page() {
  useShortcuts(handlers);
  return (
    <>
      <button type="button">Elsewhere</button>
      <Select
        aria-label="Zone"
        value="Europe/Paris"
        options={[{ value: 'Europe/Paris', label: 'Europe/Paris' }]}
        onChange={vi.fn()}
      />
      <Checkbox aria-label="Course" checked={false} onChange={vi.fn()} />
    </>
  );
}

describe('the keyboard shortcuts', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('are left alone on a list or a tick box, which were the browser’s own and took the keys', async () => {
    render(<Page />);
    fireEvent.keyDown(screen.getByRole('button', { name: 'Elsewhere' }), { key: '/' });
    expect(handlers.onSearch).toHaveBeenCalledOnce();

    fireEvent.keyDown(screen.getByRole('combobox', { name: 'Zone' }), { key: '/' });
    fireEvent.keyDown(screen.getByRole('checkbox', { name: 'Course' }), { key: '/' });
    fireEvent.keyDown(screen.getByRole('combobox', { name: 'Zone' }), { key: 'Enter' });
    fireEvent.keyDown(await screen.findByRole('option', { name: 'Europe/Paris' }), { key: '/' });
    expect(handlers.onSearch).toHaveBeenCalledOnce();
  });

  it('do nothing while a menu or a window is open, so that no window opens over it', () => {
    for (const role of ['dialog', 'alertdialog', 'menu']) {
      render(
        <>
          <Page />
          <div role={role} />
        </>,
      );
      fireEvent.keyDown(document.body, { key: '/' });
      cleanup();
    }
    expect(handlers.onSearch).not.toHaveBeenCalled();
  });
});
