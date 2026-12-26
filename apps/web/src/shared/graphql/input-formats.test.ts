// cspell:words mple -- an address with a space in it.
import { describe, expect, it } from 'vitest';

import { AddMaterialInputSchema, CreateCourseInputSchema } from './input-schemas.gen';

const linkProblem = (url: string) => AddMaterialInputSchema.shape.url.safeParse(url).error?.issues[0]?.message;
const colourProblem = (colour: string) =>
  CreateCourseInputSchema.shape.colour.safeParse(colour).error?.issues[0]?.message;

describe('HTTPS_URL', () => {
  it.each([
    'https://example.com',
    'https://drive.google.com/file/d/abc_1-2/view?usp=sharing#page=2',
    'https://example.com:8443/a%20b',
    'https://[2001:db8::1]/x',
    'https://example.com/?mail=a@b.co',
  ])('takes %s', (url) => {
    expect(linkProblem(url)).toBeUndefined();
  });

  it.each([
    // eslint-disable-next-line unicorn/prefer-https -- what has to be refused.
    'http://example.com',
    'javascript:alert(1)',
    'data:text/html,hi',
    'https:example.com',
    'https:///path',
    'https://',
    'https://user@example.com',
    'https://user:secret@example.com/a',
    String.raw`https://a.com\@b.com`,
    'https://exa mple.com',
    'https://example.com/a b',
    'https://exämple.com',
    'https://example.com/\n',
    ' https://example.com',
    '//example.com',
  ])('refuses %s', (url) => {
    expect(linkProblem(url)).toBe('field.httpsUrl');
  });
});

describe('COLOUR', () => {
  it('is six digits after a #', () => {
    expect(colourProblem('#e76624')).toBeUndefined();
    expect(colourProblem('#E76624')).toBeUndefined();
    for (const wrong of ['e76624', '#e7662', '#e766244', '#e7662g', 'red', '#fff']) {
      expect(colourProblem(wrong)).toBe('field.colour');
    }
  });
});
