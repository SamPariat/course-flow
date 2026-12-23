import { describe, expect, it } from 'vitest';

import { MadeUpLanguage } from './made-up-language';

function translate(message: string) {
  return new MadeUpLanguage().translate({ message })['message'];
}

describe('MadeUpLanguage', () => {
  it('changes every letter and makes the text longer', () => {
    expect(translate('Save it')).toBe('Šåṽé~~ îţ~');
  });

  it('goes into nested messages', () => {
    expect(new MadeUpLanguage().translate({ a: { b: 'Go' } })).toEqual({ a: { b: 'Ĝö~' } });
  });

  it('keeps values, choices and tags working', () => {
    expect(translate('Hi <b>{name}</b>')).toBe('Ĥî~ <b>⟦{name}⟧</b>');
    expect(translate('{count, plural, one {# day} other {# days}}')).toBe('{count,plural,one{# ðåý~} other{# ðåýš~~}}');
  });
});
