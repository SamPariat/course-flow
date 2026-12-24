import { buildSchema } from 'graphql';
import { describe, expect, it } from 'vitest';

import { SavedDocuments } from './documents.ts';
import { OperationTypes } from './operation-types.ts';

const schema = buildSchema(`
  directive @affects(types: [String!]!) on FIELD_DEFINITION
  type Thing { name: String! }
  type Query { things: [Thing!]! }
  type Mutation { drop: Boolean! @affects(types: ["Thing"]) }
`);
const preset = [
  "import type { X } from 'y';",
  '/** kept */',
  'export type ThingsQuery = { things: Array<{ name: string }> };',
  '',
  'export class TypedDocumentString<R, V> extends String {}',
  'export const ThingsDocument = new TypedDocumentString(`query`) as unknown as X;',
].join('\n');
const persisted = {
  'sha256:bb': 'query Things { things { name } }',
  'sha256:aa': 'mutation Drop { drop }',
};
const documents = new SavedDocuments(new OperationTypes(schema));

describe('SavedDocuments', () => {
  it('keys the operations by the bare hash, as the protocol sends it', () => {
    expect(documents.operations(persisted)).toBe(
      `${JSON.stringify({ aa: 'mutation Drop { drop }', bb: 'query Things { things { name } }' }, null, 2)}\n`,
    );
  });

  it('keeps the types and writes each operation without its text, casts or imports', () => {
    const source = documents.source(preset, persisted);
    expect(source).toContain('/** kept */\nexport type ThingsQuery');
    expect(source).toContain("import {\n  DropAnswer,\n  ThingsAnswer,\n} from './answer-schemas.gen';");
    expect(source).not.toMatch(/TypedDocumentString|unknown as|from 'y'|things \{/);
    expect(source).toContain(
      `export const ThingsDocument: SavedQuery<ThingsQuery, ThingsQueryVariables> = {\n  hash: 'bb',\n  name: 'Things',\n  answer: ThingsAnswer,\n  reads: ['Thing'],\n};`,
    );
    expect(source).toContain(
      `export const DropDocument: SavedMutation<DropMutation, DropMutationVariables> = {\n  hash: 'aa',\n  name: 'Drop',\n  answer: DropAnswer,\n  affects: ['Thing'],\n};`,
    );
  });
});
