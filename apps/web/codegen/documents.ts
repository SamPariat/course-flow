import { Kind, parse } from 'graphql';

import type { OperationTypes } from './operation-types.ts';

const HEADER = `// Generated from contracts/graphql and the website's .graphql files by \`mise run gen\`. Do not edit.
import type { SavedMutation, SavedQuery } from './saved-operation';
`;

/** Turns what the client preset wrote into the files the website and the API keep. */
export class SavedDocuments {
  readonly #types: OperationTypes;

  public constructor(types: OperationTypes) {
    this.#types = types;
  }

  /** The API's list of the operations it knows: hash to text. */
  public operations(persisted: Readonly<Record<string, string>>): string {
    const known = this.#sorted(persisted).map(([hash, text]) => [hash, text]);
    return `${JSON.stringify(Object.fromEntries(known), null, 2)}\n`;
  }

  /** The website's side: the preset's types, and for each operation its hash and cache types, without the text. */
  public source(preset: string, persisted: Readonly<Record<string, string>>): string {
    const types = preset
      .slice(0, preset.indexOf('export class TypedDocumentString'))
      .split('\n')
      .filter((line) => !line.startsWith('import ') && !line.startsWith('/* eslint'))
      .join('\n')
      .trim();
    const operations = this.#sorted(persisted).map(([hash, text]) => this.#operation(hash, text));
    const answers = operations
      .map((block) => /answer: (\w+),/.exec(block)?.[1] ?? '')
      .toSorted((a, b) => a.localeCompare(b));
    const names = answers.map((answer) => `  ${answer},`).join('\n');
    const imports = `import {\n${names}\n} from './answer-schemas.gen';\n`;
    return `${HEADER}${imports}\n${types}\n\n${operations.join('\n\n')}\n`;
  }

  #sorted(persisted: Readonly<Record<string, string>>): [string, string][] {
    return Object.entries(persisted)
      .map(([hash, text]): [string, string] => [hash.replace('sha256:', ''), text])
      .toSorted(([a], [b]) => a.localeCompare(b));
  }

  #operation(hash: string, text: string): string {
    const definition = parse(text).definitions.find(({ kind }) => kind === Kind.OPERATION_DEFINITION);
    const name = definition?.kind === Kind.OPERATION_DEFINITION ? definition.name?.value : undefined;
    if (name === undefined) throw new Error('every operation needs a name');
    const types = this.#types.of(text);
    const [kind, list] = 'reads' in types ? (['Query', types.reads] as const) : (['Mutation', types.affects] as const);
    const field = kind === 'Query' ? 'reads' : 'affects';
    const names = list.map((type) => `'${type}'`).join(', ');
    return [
      `export const ${name}Document: Saved${kind}<${name}${kind}, ${name}${kind}Variables> = {`,
      `  hash: '${hash}',`,
      `  name: '${name}',`,
      `  answer: ${name}Answer,`,
      `  ${field}: [${names}],`,
      '};',
    ].join('\n');
  }
}
