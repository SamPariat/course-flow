// First: DOMPurify keeps what it finds of the DOM when it is loaded.
import './sound-dom.test-support';

import { cleanup, render, waitFor } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, describe, expect, it } from 'vitest';

import { messages } from '../../../../messages/en';

import { Markdown } from './markdown';

const draw = (node: React.ReactNode) =>
  render(
    <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
      {node}
    </NextIntlClientProvider>,
  );

const twoNotes = (first: string) => (
  <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
    <Markdown text={first} />
    <Markdown text="second" />
  </NextIntlClientProvider>
);

describe('Markdown', () => {
  afterEach(cleanup);

  it('draws a note, with its maths once KaTeX is there', async () => {
    const { container } = draw(<Markdown text="**bold** and $x^2$" />);
    expect(container.querySelector(':scope .md strong')?.textContent).toBe('bold');
    await waitFor(() => {
      expect(container.querySelector('.katex')).not.toBeNull();
    });
  });

  it('is content, and keeps somebody else’s note inside its own box', () => {
    const [theirs, own] = [<Markdown key="a" text="a" />, <Markdown key="b" text="b" isOwn />].map((node) =>
      draw(node).container.querySelector('.md'),
    );
    expect(theirs?.getAttribute('translate')).toBe('no');
    expect(theirs?.className).toContain('overflow:clip');
    expect(own?.className).not.toContain('overflow:clip');
  });

  it('names a picture from another site in the interface’s words', () => {
    const { container } = draw(<Markdown text={'![a graph](https://t.test/g.png)\n\n![](https://u.test/h.png)'} />);
    expect([...container.querySelectorAll('[role="button"]')].map((button) => button.textContent)).toEqual([
      'Show “a graph” from t.test',
      'Show picture from u.test',
    ]);
  });

  it('draws the new text when it changes, in two notes at once', () => {
    const { container, rerender } = render(twoNotes('first'));
    rerender(twoNotes('changed'));
    expect([...container.querySelectorAll('.md')].map((note) => note.textContent.trim())).toEqual([
      'changed',
      'second',
    ]);
  });
});
