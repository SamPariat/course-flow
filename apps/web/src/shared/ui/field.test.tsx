import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { Field } from './field';

describe('Field', () => {
  afterEach(cleanup);

  it('ties the label and the hint to its control', () => {
    render(
      <Field label="E-mail" hint="The one you were invited with">
        {(control) => <input {...control} />}
      </Field>,
    );
    const input = screen.getByRole('textbox', { name: 'E-mail' });
    const hint = screen.getByText('The one you were invited with');
    expect(input.getAttribute('aria-describedby')).toBe(hint.id);
  });
});
