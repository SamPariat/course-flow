import { buildSchema } from 'graphql';
import { describe, expect, it } from 'vitest';

import { AnswerSchemas } from './answer-schemas.ts';

const schema = buildSchema(`
  scalar UUID
  enum Kind { A B }
  interface Named { name: String! }
  type Course implements Named { id: UUID! name: String! }
  type Person { name: String! kind: Kind! nick: String uses: Int! courses: [Course!]! friend: Person }
  type Query { people(first: Int): [Person!]! named: Named }
  type Mutation { drop: UUID! }
`);
const written = (...operations: string[]) => new AnswerSchemas(schema).write(operations);

describe('AnswerSchemas', () => {
  it('writes a schema of what each operation selects, nulls and lists as the schema has them', () => {
    const source = written('query People { people { who: name kind nick uses friend { name } courses { id } } }');
    expect(source).toContain(
      'export const PeopleAnswer = z.object({ people: z.array(z.object({ who: z.string(), ' +
        "kind: z.enum(['A', 'B']), nick: z.string().nullable(), uses: z.int(), " +
        'friend: z.object({ name: z.string() }).nullable(), courses: z.array(z.object({ id: z.string() })) })) });',
    );
  });

  it('writes a fragment once, before what uses it, and merges it with fields beside it', () => {
    const fields = 'fragment CourseFields on Course { id name }';
    const source = written(
      `query One { people { courses { ...CourseFields } } } ${fields}`,
      `query Two { people { courses { ...CourseFields } friend { courses { ...CourseFields id } } } } ${fields}`,
    );
    expect(source.match(/const CourseFields = /g)).toHaveLength(1);
    expect(source.indexOf('const CourseFields')).toBeLessThan(source.indexOf('OneAnswer'));
    expect(source).toContain('courses: z.array(CourseFields)');
    expect(source).toContain('friend: z.object({ courses: z.array(z.object({ id: z.string(), name: z.string() })) })');
  });

  it('writes a mutation that answers with a plain value', () => {
    expect(written('mutation Drop { drop }')).toContain('export const DropAnswer = z.object({ drop: z.string() });');
  });

  it.each([
    ['an interface', 'query N { named { name } }'],
    ['@include', 'query I($n: Boolean!) { people { name @include(if: $n) } }'],
  ])('stops at %s, which it cannot check yet', (_what, operation) => {
    expect(() => written(operation)).toThrow('not supported');
  });
});
