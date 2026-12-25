import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { type ReactNode, useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import ui from '../../../messages/en/ui.json';

import { PasswordField } from './password-field';

const SECRET = 'correct horse battery';

function inMessages(node: ReactNode) {
  return (
    <NextIntlClientProvider locale="en" messages={{ ui }}>
      {node}
    </NextIntlClientProvider>
  );
}

interface ControlledProps {
  onSubmit?(): void;
}

function Controlled(props: Readonly<ControlledProps>) {
  const [value, setValue] = useState(SECRET);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        props.onSubmit?.();
      }}
    >
      <PasswordField
        label="Password"
        autoComplete="current-password"
        error={undefined}
        value={value}
        onChange={(event) => {
          setValue(event.target.value);
        }}
      />
      <button type="submit">Sign in</button>
      <button
        type="button"
        onClick={() => {
          setValue('');
        }}
      >
        Empty
      </button>
    </form>
  );
}

const field = () => screen.getByLabelText<HTMLInputElement>('Password');
const press = (name: string) => {
  fireEvent.click(screen.getByRole('button', { name }));
};

describe('PasswordField', () => {
  afterEach(cleanup);

  it('is the old password input, with what the caller chose and no help from the browser', () => {
    render(inMessages(<Controlled />));
    expect(field().type).toBe('password');
    expect(field().classList.contains('field')).toBe(true);
    expect(field().getAttribute('autocomplete')).toBe('current-password');
    expect(field().getAttribute('spellcheck')).toBe('false');
    expect(field().getAttribute('autocapitalize')).toBe('off');
  });

  it('shows and hides what was typed with a button that says which it will do', () => {
    render(inMessages(<Controlled />));
    const button = screen.getByRole('button', { name: 'Password: show password' });
    expect(button.getAttribute('type')).toBe('button');
    expect(button.getAttribute('tabindex')).toBeNull();
    press('Password: show password');
    expect(field().type).toBe('text');
    expect(screen.queryByRole('button', { name: 'Password: show password' })).toBeNull();
    press('Password: hide password');
    expect(field().type).toBe('password');
  });

  it('names each button after its field, so that several can be told apart', () => {
    render(
      inMessages(
        <>
          <PasswordField label="Current password" error={undefined} />
          <PasswordField label="Repeat it" error={undefined} />
        </>,
      ),
    );
    expect(screen.getByRole('button', { name: 'Current password: show password' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Repeat it: show password' }));
    expect(screen.getByRole('button', { name: 'Repeat it: hide password' })).toBeTruthy();
  });

  it('does not send the form, and leaves the focus and the cursor in the field', () => {
    const onSubmit = vi.fn();
    render(inMessages(<Controlled onSubmit={onSubmit} />));
    act(() => {
      field().focus();
    });
    field().setSelectionRange(3, 7);
    const button = screen.getByRole('button', { name: 'Password: show password' });
    // A press that is not prevented would take the focus off the field.
    expect(fireEvent.mouseDown(button)).toBe(false);
    fireEvent.click(button);
    expect(onSubmit).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(field());
    expect([field().selectionStart, field().selectionEnd]).toEqual([3, 7]);
  });

  it('hides again when the form is sent', () => {
    render(inMessages(<Controlled />));
    press('Password: show password');
    press('Sign in');
    expect(field().type).toBe('password');
    expect(screen.getByRole('button', { name: 'Password: show password' })).toBeTruthy();
  });

  it('hides again when the field is emptied, by the person or by the page', () => {
    render(inMessages(<Controlled />));
    press('Password: show password');
    fireEvent.change(field(), { target: { value: '' } });
    expect(field().type).toBe('password');
    fireEvent.change(field(), { target: { value: SECRET } });
    press('Password: show password');
    press('Empty');
    expect(field().type).toBe('password');
  });

  it('hides again when a field that keeps its own text is emptied', () => {
    render(inMessages(<PasswordField label="Password" error={undefined} />));
    fireEvent.change(field(), { target: { value: SECRET } });
    press('Password: show password');
    fireEvent.change(field(), { target: { value: '' } });
    expect(field().type).toBe('password');
  });

  it('puts what was typed nowhere but in the input', () => {
    const { container } = render(inMessages(<Controlled />));
    press('Password: show password');
    const clone = container.cloneNode(true);
    if (!(clone instanceof HTMLElement)) throw new TypeError('not an element');
    clone.querySelector('input')?.remove();
    expect(clone.outerHTML).not.toContain(SECRET);
  });

  it('keeps room for the button, and says what is wrong as every field does', () => {
    render(inMessages(<PasswordField label="Password" error="Too short" />));
    expect(field().className).toContain('pr-');
    expect(field().getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByText('Too short').id).toBe(field().getAttribute('aria-describedby'));
  });
});
