import { describe, expect, it } from 'vitest';

import { z } from '@/shared/config/zod';

import errors from '../../../messages/en/errors.json';

import { ApiError } from './api-error';
import { Problems } from './problems';

const refused = (code: string, fields: { field: string; rule: string }[] = []) =>
  ApiError.from(undefined, 'r', 422, { code, message: 'm', requestId: 'r', fields });

const ofRule = (rule: string) =>
  Problems.ofFields(refused('INVALID_INPUT', [{ field: 'newPassword', rule }]), ['newPassword'])?.['newPassword'];

/** An `e` with its accent apart, which NFC joins into one character, and one character of two UTF-16 units. */
const APART = 'é'.normalize('NFD');
const FACE = '\u{1F600}';

describe('Problems', () => {
  it('has a sentence for every code, and no code without one', () => {
    expect(new Set([...Problems.codes, 'field', 'wait'])).toEqual(new Set(Object.keys(errors)));
    expect(new Set(Problems.fieldKeys)).toEqual(new Set(Object.keys(errors.field).map((key) => `field.${key}`)));
  });

  it('gives the code of an error, and a fallback for one it does not know', () => {
    expect(Problems.codeOf(refused('LINK_USED'))).toBe('LINK_USED');
    expect(Problems.codeOf('WRONG_PASSWORD')).toBe('WRONG_PASSWORD');
    expect(Problems.codeOf(refused('SOMETHING_NEW'))).toBe('UNKNOWN');
    expect(Problems.codeOf(new TypeError('x'))).toBe('UNKNOWN');
  });

  it("puts the API's field rules on the form's fields, however deep it names them", () => {
    const fields = [
      { field: 'input.label', rule: 'required' },
      { field: 'people[0].email', rule: 'email' },
      { field: 'maxUses', rule: 'max' },
      { field: 'other', rule: 'min' },
      { field: 'validDays', rule: 'gadzooks' },
    ];
    expect(Problems.ofFields(refused('INVALID_INPUT', fields), ['label', 'email', 'maxUses', 'validDays'])).toEqual({
      label: 'field.required',
      email: 'field.email',
      maxUses: 'field.tooLong',
      validDays: 'field.invalid',
    });
  });

  it('says in plain words what is wrong with a password', () => {
    expect(['min', 'max', 'common', 'own_address', 'required'].map((rule) => ofRule(rule))).toEqual([
      'field.passwordShort',
      'field.passwordLong',
      'field.common',
      'field.ownAddress',
      'field.required',
    ]);
  });

  it('counts the characters of a password as they are, spaces included, and after NFC', () => {
    expect(Problems.ofNewPassword('')).toBe('field.required');
    expect(Problems.ofNewPassword('1234567')).toBe('field.passwordShort');
    expect(Problems.ofNewPassword(' '.repeat(8))).toBeUndefined();
    expect(Problems.ofNewPassword(APART.repeat(4))).toBe('field.passwordShort');
    expect(Problems.ofNewPassword(FACE.repeat(128))).toBeUndefined();
    expect(Problems.ofNewPassword('x'.repeat(129))).toBe('field.passwordLong');
  });

  it("puts a schema's message keys on the fields, the first of each", () => {
    const schema = z.object({ name: z.string().min(2, { error: 'field.tooShort' }).regex(/a/, { error: 'x' }) });
    expect(Problems.ofInput(schema, { name: 'b' })).toEqual({ name: 'field.tooShort' });
    expect(Problems.ofInput(schema, { name: 'ab' })).toBeUndefined();
  });

  it('says of a name or a label refused for its format that a character in it cannot be seen', () => {
    const fields = ['input.displayName', 'input.label', 'code', 'search', 'csv'].map((field) => ({
      field,
      rule: 'format',
    }));
    expect(
      Problems.ofFields(refused('INVALID_INPUT', fields), ['displayName', 'label', 'code', 'search', 'csv']),
    ).toEqual({
      displayName: 'field.hidden',
      label: 'field.hidden',
      code: 'field.invalid',
      search: 'field.invalid',
      csv: 'field.invalid',
    });
  });
});
