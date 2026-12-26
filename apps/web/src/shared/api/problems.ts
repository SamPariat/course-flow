import { isCancel } from 'axios';

import { z } from '@/shared/config/zod';

import { ApiError } from './api-error';

/** Turns what went wrong into keys of `messages/en/errors.json`. Never into sentences. */
// eslint-disable-next-line @typescript-eslint/no-extraneous-class -- everything outside components and hooks is a class, and this one keeps nothing.
export class Problems {
  public static readonly codes = [
    'SIGNED_OUT',
    'NOT_ALLOWED',
    'FOREIGN_ORIGIN',
    'SUSPENDED',
    'FEATURE_OFF',
    'NOT_FOUND',
    'LINK_UNKNOWN',
    'LINK_USED',
    'LINK_EXPIRED',
    'CONFLICT',
    'OWNER_DETAILS_NEEDED',
    'WRONG_PASSWORD',
    'INVALID_INPUT',
    'TOO_LARGE',
    'TOO_MANY_REQUESTS',
    'UNAVAILABLE',
    'INTERNAL',
    'UNREACHABLE',
    'UNEXPECTED_ANSWER',
    'UNKNOWN',
  ] as const;

  public static readonly fieldKeys = [
    'field.required',
    'field.tooShort',
    'field.tooLong',
    'field.tooSmall',
    'field.tooBig',
    'field.email',
    'field.timeZone',
    'field.hidden',
    'field.passwordShort',
    'field.passwordLong',
    'field.common',
    'field.ownAddress',
    'field.colour',
    'field.httpsUrl',
    'field.taken',
    'field.invalid',
  ] as const;

  static readonly #codeSchema = z.enum(Problems.codes).catch('UNKNOWN');
  static readonly #keySchema = z.enum(Problems.fieldKeys).catch('field.invalid');

  /** The API names the rule that failed, in the words of its validator. */
  static readonly #rules: Readonly<Record<string, (typeof Problems.fieldKeys)[number]>> = {
    required: 'field.required',
    min: 'field.tooShort',
    max: 'field.tooLong',
    email: 'field.email',
    timezone: 'field.timeZone',
    common: 'field.common',
    own_address: 'field.ownAddress',
    unique: 'field.taken',
  };

  /** A password has its own words for its length. */
  static readonly #passwords: ReadonlySet<string> = new Set(['password', 'newPassword']);
  static readonly #passwordRules: Readonly<Record<string, (typeof Problems.fieldKeys)[number]>> = {
    min: 'field.passwordShort',
    max: 'field.passwordLong',
  };

  /** What people write in their own words, where `format` means a character in it that cannot be seen. */
  static readonly #written: ReadonlySet<string> = new Set(['displayName', 'label', 'name', 'short', 'title']);

  /** Fields whose `format` has words of its own. */
  static readonly #formats: Readonly<Record<string, (typeof Problems.fieldKeys)[number]>> = {
    colour: 'field.colour',
    url: 'field.httpsUrl',
  };

  static #keyOf(name: string, rule: string): (typeof Problems.fieldKeys)[number] {
    if (rule === 'format' && this.#written.has(name)) return 'field.hidden';
    const format = rule === 'format' ? this.#formats[name] : undefined;
    if (format !== undefined) return format;
    const own = this.#passwords.has(name) ? this.#passwordRules[rule] : undefined;
    return own ?? this.#rules[rule] ?? 'field.invalid';
  }

  public static codeOf(problem: unknown): (typeof Problems.codes)[number] {
    return this.#codeSchema.parse(problem instanceof ApiError ? problem.code : problem);
  }

  /** For a view model's `errorCode`: nothing while nothing has failed. */
  public static codeOfFailure(error: Error | null): ErrorCode | undefined {
    return error === null ? undefined : this.codeOf(error);
  }

  /** What is wrong with a new password before it is sent. Spaces count, and it is measured in the form it is stored in. */
  public static ofNewPassword(password: string): (typeof Problems.fieldKeys)[number] | undefined {
    if (password === '') return 'field.required';
    // eslint-disable-next-line @typescript-eslint/no-misused-spread -- code points are what the API counts.
    const { length } = [...password.normalize('NFC')];
    if (length < 8) return 'field.passwordShort';
    return length > 128 ? 'field.passwordLong' : undefined;
  }

  /** For a form: the fields that were left empty. */
  public static missing(values: Readonly<Record<string, string>>): FieldProblems | undefined {
    const empty = Object.entries(values).filter(([, value]) => value === '');
    return empty.length === 0 ? undefined : Object.fromEntries(empty.map(([name]) => [name, 'field.required']));
  }

  /**
   * Whether the API turned down the password in this field: it is wrong, or the field itself has something against it.
   * A refusal for any other reason, such as being busy, says nothing about the password. `WRONG_PASSWORD` is always
   * about the one the person has, never about a new one.
   */
  public static refusesPassword(error: unknown, field: 'currentPassword' | 'newPassword' | 'password'): boolean {
    const isWrong = field !== 'newPassword' && error instanceof ApiError && error.code === 'WRONG_PASSWORD';
    return isWrong || this.ofFields(error, [field]) !== undefined;
  }

  /** Whether the page gave the request up itself, such as after somebody else signed out. There is nothing to say then. */
  public static isCancelled(error: unknown): boolean {
    return isCancel(error);
  }

  /**
   * Whether a change may have been made although nothing says so: the answer was lost or came too late, or the API
   * failed. Only a clear refusal means that nothing changed.
   */
  public static isUnanswered(error: unknown): boolean {
    if (error === null || isCancel(error)) return false;
    const status = error instanceof ApiError ? error.status : undefined;
    return status === undefined || status < 400 || status >= 500;
  }

  public static retryAfterOf(error: unknown): number | undefined {
    return error instanceof ApiError ? error.retryAfter : undefined;
  }

  /** What a TanStack Form validator answers for these fields. */
  public static onForm(fields: FieldProblems | undefined): { fields: FieldProblems } | undefined {
    return fields === undefined ? undefined : { fields };
  }

  /** What the API refused, for the fields a form has. */
  public static ofFields(error: unknown, names: readonly string[]): FieldProblems | undefined {
    if (!(error instanceof ApiError)) return undefined;
    const found = error.fields.flatMap(({ field, rule }) => {
      const name = field.split('.').at(-1) ?? field;
      return names.includes(name) ? [[name, this.#keyOf(name, rule)] as const] : [];
    });
    return found.length === 0 ? undefined : Object.fromEntries(found);
  }

  /** What a generated schema says about an input, for the fields it names. */
  public static ofInput(schema: z.ZodType, input: unknown): FieldProblems | undefined {
    const result = schema.safeParse(input);
    if (result.success) return undefined;
    const found: Record<string, (typeof Problems.fieldKeys)[number]> = {};
    for (const { path, message } of result.error.issues) {
      const name = path.findLast((part) => typeof part === 'string');
      if (name !== undefined) found[name] ??= this.#keySchema.parse(message);
    }
    return found;
  }
}

export type ErrorCode = (typeof Problems.codes)[number];
export type FieldKey = (typeof Problems.fieldKeys)[number];
export type FieldProblems = Readonly<Record<string, FieldKey>>;
