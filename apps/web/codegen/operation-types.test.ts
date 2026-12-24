import { buildSchema } from 'graphql';
import { describe, expect, it } from 'vitest';

import { OperationTypes } from './operation-types.ts';

const schema = buildSchema(`
  directive @affects(types: [String!]!) on FIELD_DEFINITION
  interface Named { name: String! }
  type Course implements Named { name: String! }
  type Person implements Named { name: String! courses: [Course!]! }
  type Flag { people: [Person!]! }
  type Query { flags: [Flag!]! named: Named }
  type Mutation { rename: Person! @affects(types: ["Person", "Flag"]) quiet: Boolean! }
`);
const types = new OperationTypes(schema);

describe('OperationTypes', () => {
  it('lists every type a query reads, however deeply, fragments included', () => {
    const query = 'query Flags { flags { people { ...P } } } fragment P on Person { courses { name } }';
    expect(types.of(query)).toEqual({ reads: ['Course', 'Flag', 'Person'] });
  });

  it('counts every type behind an interface', () => {
    expect(types.of('query N { named { name } }')).toEqual({ reads: ['Course', 'Named', 'Person'] });
  });

  it('lists what a mutation affects, not what it reads', () => {
    expect(types.of('mutation R { rename { name } quiet }')).toEqual({ affects: ['Flag', 'Person'] });
  });

  it('refuses a mutation that affects a type the schema lacks', () => {
    const wrong = buildSchema(`
      directive @affects(types: [String!]!) on FIELD_DEFINITION
      type Query { a: Boolean }
      type Mutation { b: Boolean @affects(types: ["Nobody"]) }
    `);
    expect(() => new OperationTypes(wrong).of('mutation B { b }')).toThrow('Nobody');
  });
});
