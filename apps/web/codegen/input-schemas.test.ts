import { buildSchema } from 'graphql';
import { describe, expect, it } from 'vitest';

import { InputSchemas } from './input-schemas.ts';

const schema = buildSchema(`
  directive @constraint(minLength: Int, maxLength: Int, min: Int, max: Int, format: ConstraintFormat)
    on INPUT_FIELD_DEFINITION | ARGUMENT_DEFINITION
  enum ConstraintFormat { EMAIL TIME_ZONE COLOUR HTTPS_URL }
  enum Colour { RED BLUE }
  scalar UUID
  input ThingInput {
    email: String! @constraint(maxLength: 254, format: EMAIL)
    name: String @constraint(minLength: 1, maxLength: 40)
    zone: String @constraint(format: TIME_ZONE)
    label: String @constraint(minLength: 2)
    uses: Int! @constraint(min: 1, max: 500)
    ids: [ID!]! = []
    person: UUID!
    colour: Colour!
    shade: String @constraint(format: COLOUR)
    link: String @constraint(format: HTTPS_URL)
    on: Boolean!
  }
  input ListInput { things: [ThingInput!]! }
  type Query { find(search: String @constraint(maxLength: 3), first: Int! = 50 @constraint(min: 1)): Boolean }
`);
const source = new InputSchemas(schema).write();

describe('InputSchemas', () => {
  it('writes a schema for each input and each field with arguments, those used by others first', () => {
    expect(source).toContain('export const ThingInputSchema');
    expect(source).toContain('export const FindArgsSchema');
    expect(source.indexOf('const ThingInputSchema')).toBeLessThan(source.indexOf('const ListInputSchema'));
  });

  it('puts message keys, never sentences, on every check', () => {
    const messages = Array.from(source.matchAll(/'(field\.[A-Za-z]+)'/g), (match) => match[1]);
    expect(new Set(messages)).toEqual(
      new Set([
        'field.required',
        'field.invalid',
        'field.email',
        'field.timeZone',
        'field.colour',
        'field.httpsUrl',
        'field.tooShort',
        'field.tooLong',
        'field.tooSmall',
        'field.tooBig',
      ]),
    );
  });
});
