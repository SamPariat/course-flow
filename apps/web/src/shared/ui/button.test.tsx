import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Button, buttonClass, IconButton } from './button';

describe('Button', () => {
  afterEach(cleanup);

  it('does not submit a form unless asked to', () => {
    render(<Button>Save</Button>);
    expect(screen.getByRole('button', { name: 'Save' }).getAttribute('type')).toBe('button');
  });

  it("keeps the old app's classes, character for character", () => {
    expect(buttonClass('secondary', 'md')).toBe(
      'inline-flex items-center justify-center gap-1.5 font-medium whitespace-nowrap select-none ' +
        'transition-[background-color,border-color,color,transform] duration-150 active:scale-[0.98] ' +
        'disabled:pointer-events-none disabled:opacity-50 md:min-h-7 max-md:min-h-11 h-9 rounded-full px-4 text-[13px] ' +
        'border border-zinc-700 bg-raised text-zinc-100 hover:border-zinc-500 hover:bg-zinc-800 ',
    );
  });

  it('names an icon button and runs its action', () => {
    const onClick = vi.fn();
    render(<IconButton label="Close" onClick={onClick} />);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.getByRole('button').getAttribute('title')).toBe('Close');
    expect(onClick).toHaveBeenCalledOnce();
  });
});
