// Writes what is made from contracts/graphql and the website's `.graphql` files. With `--check` it writes nothing and
// fails when a committed file differs.
import { existsSync, globSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';

import { generate } from '@graphql-codegen/cli';
import { preset } from '@graphql-codegen/client-preset';
import { buildASTSchema, concatAST, parse } from 'graphql';
import { z } from 'zod';

import { AnswerSchemas } from './answer-schemas.ts';
import { SavedDocuments } from './documents.ts';
import { InputSchemas } from './input-schemas.ts';
import { OperationTypes } from './operation-types.ts';

const root = path.resolve(import.meta.dirname, '../../..');
const contracts = globSync('contracts/graphql/*.graphqls', { cwd: root }).toSorted((a, b) => a.localeCompare(b));
const output = 'apps/web/src/shared/graphql';
const operationsJson = 'apps/api/internal/adapters/inbound/graphqlapi/operations.json';

process.chdir(root);

const generated: unknown = await generate(
  {
    schema: contracts,
    documents: 'apps/web/src/**/*.graphql',
    silent: true,
    generates: {
      [`${output}/`]: {
        preset,
        presetConfig: { fragmentMasking: false, persistedDocuments: { hashAlgorithm: 'sha256' } },
        config: {
          documentMode: 'string',
          strictScalars: true,
          useTypeImports: true,
          enumType: 'string-literal',
          skipTypename: true,
          scalars: { ID: 'string', UUID: 'string', DateTime: 'string' },
        },
      },
    },
  },
  false,
);

const outputs = z.array(z.object({ filename: z.string(), content: z.string() })).parse(generated);

function contentOf(name: string): string {
  const file = outputs.find(({ filename }) => filename.endsWith(`/${name}`));
  if (file === undefined) throw new Error(`the generator did not write ${name}`);
  return file.content;
}

const persisted = z.record(z.string(), z.string()).parse(JSON.parse(contentOf('persisted-documents.json')));
const schema = buildASTSchema(concatAST(contracts.map((file) => parse(readFileSync(file, 'utf8')))), {
  assumeValidSDL: true,
});
const documents = new SavedDocuments(new OperationTypes(schema));

const files = new Map([
  [`${output}/documents.gen.ts`, documents.source(contentOf('graphql.ts'), persisted)],
  [`${output}/answer-schemas.gen.ts`, new AnswerSchemas(schema).write(Object.values(persisted))],
  [`${output}/input-schemas.gen.ts`, new InputSchemas(schema).write()],
  [operationsJson, documents.operations(persisted)],
]);

const isCheck = process.argv.includes('--check');
const stale = [...files].filter(([file, content]) => !existsSync(file) || readFileSync(file, 'utf8') !== content);
if (isCheck && stale.length > 0) {
  console.error(`Out of date: ${stale.map(([file]) => file).join(', ')}\nRun: mise run gen`);
  process.exitCode = 1;
} else if (!isCheck) {
  for (const [file, content] of stale) {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, content);
  }
}
