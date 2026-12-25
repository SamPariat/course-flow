import { act, cleanup, render, screen } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it } from 'vitest';

import { TextField } from './text-field';

describe('TextField', () => {
  afterEach(cleanup);

  it('announces what is wrong when the field already has the focus, which reads nothing again', () => {
    const { rerender } = render(<TextField label="Name" error={undefined} />);
    act(() => {
      screen.getByRole('textbox').focus();
    });
    // The region has to be there before the text is, or nothing is heard.
    const region = document.querySelector('[aria-live="polite"]');
    expect(region?.textContent).toBe('');
    rerender(<TextField label="Name" error="Too long" />);
    expect(screen.getByText('Too long').parentElement).toBe(region);
  });

  it('leaves it to the description when the focus moves to the field, so it is heard once', () => {
    // As first drawn, before the focus arrives: quiet, so only the field's description says it.
    expect(renderToStaticMarkup(<TextField label="Name" error="Too long" />)).toContain('aria-live="off"');
    render(<TextField label="Name" error="Too long" />);
    expect(document.activeElement).toBe(screen.getByRole('textbox'));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('keeps what the caller does on focus and blur', () => {
    const heard: string[] = [];
    render(
      <TextField
        label="Name"
        error={undefined}
        onFocus={() => {
          heard.push('focus');
        }}
        onBlur={() => {
          heard.push('blur');
        }}
      />,
    );
    act(() => {
      screen.getByRole('textbox').focus();
      screen.getByRole('textbox').blur();
    });
    expect(heard).toEqual(['focus', 'blur']);
  });
});
