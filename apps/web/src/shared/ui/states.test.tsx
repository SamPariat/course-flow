import { cleanup, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it } from 'vitest';

import ui from '../../../messages/en/ui.json';

import { EmptyState } from './empty-state';
import { Tagline } from './logo';
import { PageBeams } from './page-beams';
import { PageHeader } from './page-header';
import { Spinner } from './spinner';

function renderWithMessages(node: ReactNode) {
  render(
    <NextIntlClientProvider locale="en" messages={{ ui }}>
      {node}
    </NextIntlClientProvider>,
  );
}

describe('the small parts', () => {
  afterEach(cleanup);

  it('puts an empty state under a heading of the asked level', () => {
    render(
      <EmptyState title="Nothing here" level={3} action={<a href="#top">Back</a>}>
        Why
      </EmptyState>,
    );
    expect(screen.getByRole('heading', { level: 3, name: 'Nothing here' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Back' })).toBeTruthy();
  });

  it('gives a page its one top heading, with what stands above it', () => {
    render(<PageHeader title="Courses" eyebrow="Catalogue" description="All of them" />);
    expect(screen.getByRole('heading', { level: 1, name: 'Courses' })).toBeTruthy();
    expect(screen.getByText('Catalogue')).toBeTruthy();
  });

  it('names the spinner', () => {
    renderWithMessages(<Spinner />);
    expect(screen.getByRole('status', { name: 'Loading' })).toBeTruthy();
  });

  it('writes the tagline as text', () => {
    renderWithMessages(<Tagline />);
    expect(screen.getByText('plan. learn. track. achieve')).toBeTruthy();
  });

  it('keeps the beams out of the way of screen readers', () => {
    const { container } = render(<PageBeams />);
    expect(container.firstElementChild?.getAttribute('aria-hidden')).toBe('true');
    expect(container.querySelectorAll('path')).toHaveLength(4);
  });
});
