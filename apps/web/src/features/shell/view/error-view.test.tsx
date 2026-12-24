import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Logger } from '@/shared/logging/logger';
import { renderView } from '@/shared/providers/view-harness';

import { messages } from '../../../../messages/en';

import { ErrorView } from './error-view';

const draw = (error: Error, retry = vi.fn()) =>
  renderView(<ErrorView error={error} retry={retry} />, messages, () => 'lost');

describe('ErrorView', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('says what the old app said, and offers to try again or to leave', () => {
    const retry = vi.fn();
    draw(new Error('The list is not there.'), retry);
    const alert = screen.getByRole('alert');
    expect(alert.textContent).toContain('Something went wrong on this page');
    // It stands where the page's own heading would.
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Something went wrong on this page');
    expect(alert.textContent).toContain('Your saved data is not affected. The list is not there.');
    expect(screen.getByRole('link', { name: 'Go to dashboard' }).getAttribute('href')).toBe('/dashboard');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(retry).toHaveBeenCalledOnce();
  });

  it('reports the error once', () => {
    const thrown = vi.spyOn(Logger.prototype, 'thrown');
    const error = new Error('broken');
    draw(error);
    expect(thrown.mock.calls).toEqual([['render_failed', error]]);
  });
});
