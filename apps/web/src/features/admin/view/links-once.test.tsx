import { cleanup, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { renderView } from '@/shared/providers/view-harness';

import { messages } from '../../../../messages/en';

import { LinksOnce } from './links-once';

const link = (name: string) => ({
  url: `https://site.test/join#${name}`,
  name,
  email: `${name}@example.com`,
  expiresAt: '2027-01-03T09:00:00Z',
});
const done = () => undefined;

describe('LinksOnce', () => {
  afterEach(cleanup);

  it('takes the focus for a link that appears, and not when one merely goes away', () => {
    const view = renderView(<LinksOnce links={[]} onDone={done} />, messages, () => 'lost');
    view.rerenderWith(<LinksOnce links={[link('ana'), link('ben')]} onDone={done} />);
    const heading = screen.getByRole('heading', { name: 'Links to pass on' });
    expect(document.activeElement).toBe(heading);
    heading.blur();
    view.rerenderWith(<LinksOnce links={[link('ben')]} onDone={done} />);
    expect(document.activeElement).toBe(document.body);
  });
});
