import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { Logo } from './logo';
import { LOGO_COURSE, LOGO_LETTERS, LOGO_TAGLINE } from './logo-paths';

const ids = (markup: string) => Array.from(markup.matchAll(/ id="([^"]+)"/gu), ([, id]) => id);
const used = (markup: string) => Array.from(markup.matchAll(/url\(#([^)]+)\)/gu), ([, id]) => id);

// What the old app's own test asked of its logo: legacy/tests/unit/logo.test.ts.
describe('the logo', () => {
  it('keeps the shapes of the letters, in silver and red', () => {
    const markup = renderToStaticMarkup(<Logo />);
    expect(markup).toContain(`d="${LOGO_LETTERS}"`);
    expect(markup).toContain(`d="${LOGO_COURSE}"`);
    const silver = /<linearGradient id="[^"]*-silver"[^>]*>(?<stops>.*?)<\/linearGradient>/u.exec(markup)?.groups?.[
      'stops'
    ];
    expect(Array.from((silver ?? '').matchAll(/stop-color="([^"]+)"/gu), ([, colour]) => colour)).toEqual([
      '#fffcf4',
      '#ece1db',
      '#d3cbc6',
      '#f3ece6',
      '#cdc4be',
      '#b9b0ab',
    ]);
  });

  it('uses only gradients of its own, so hiding one logo never empties another', () => {
    const markup = renderToStaticMarkup(
      <>
        <Logo />
        <Logo />
      </>,
    );
    expect(ids(markup).length).toBeGreaterThan(16);
    expect(new Set(ids(markup)).size).toBe(ids(markup).length);
    expect(ids(markup)).toEqual(expect.arrayContaining(used(markup)));
  });

  it('is flat and dark on a light background', () => {
    const markup = renderToStaticMarkup(<Logo tone="light" />);
    expect(markup).not.toContain('Gradient');
    expect(markup).toContain('fill="#1e1b1a"');
    expect(markup).toContain('fill="#963333"');
  });

  it('has its tagline when asked for', () => {
    expect(renderToStaticMarkup(<Logo tagline />)).toContain(`d="${LOGO_TAGLINE}"`);
    expect(renderToStaticMarkup(<Logo />)).not.toContain(`d="${LOGO_TAGLINE}"`);
  });

  it('has a name for screen readers, or is hidden where something around it has one', () => {
    expect(renderToStaticMarkup(<Logo />)).toContain('role="img" aria-label="CourseFlow"');
    expect(renderToStaticMarkup(<Logo title={null} />)).toContain('aria-hidden="true"');
  });
});
