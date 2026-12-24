import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { RowMenu } from './row-menu';
import { Segmented } from './segmented';
import { Switch } from './switch';

const options = [
  { value: 'list', label: 'List' },
  { value: 'cards', label: 'Cards' },
] as const;

describe('the choices', () => {
  afterEach(cleanup);

  it('offers one of a few as a named radio group', () => {
    const onChange = vi.fn();
    render(<Segmented label="View" value="list" options={options} onChange={onChange} />);
    expect(screen.getByRole('radiogroup', { name: 'View' })).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'List' }).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(screen.getByRole('radio', { name: 'Cards' }));
    expect(onChange).toHaveBeenCalledWith('cards');
  });

  it('names a switch and says whether it is on', () => {
    const onChange = vi.fn();
    render(<Switch label="Mock tests" checked={false} onChange={onChange} />);
    const control = screen.getByRole('switch', { name: 'Mock tests' });
    expect(control.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(control);
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it('opens a menu from the keyboard and runs the chosen action', async () => {
    const onSelect = vi.fn();
    render(<RowMenu label="Actions for Ana" items={[{ label: 'Remove', onSelect, danger: true }]} />);
    const button = screen.getByRole('button', { name: 'Actions for Ana' });
    act(() => {
      button.focus();
    });
    fireEvent.keyDown(button, { key: 'Enter' });
    const item = await screen.findByRole('menuitem', { name: 'Remove' });
    fireEvent.click(item);
    await waitFor(() => {
      expect(onSelect).toHaveBeenCalledOnce();
    });
    expect(screen.queryByRole('menu')).toBeNull();
  });

  it('does not open a menu for a key that is held down', () => {
    render(<RowMenu label="Actions for Ana" items={[{ label: 'Remove', onSelect: vi.fn() }]} />);
    fireEvent.keyDown(screen.getByRole('button', { name: 'Actions for Ana' }), { key: 'Enter', repeat: true });
    expect(screen.queryByRole('menu')).toBeNull();
  });
});
