import {
  type FragmentDefinitionNode,
  getNullableType,
  type GraphQLObjectType,
  type GraphQLOutputType,
  type GraphQLSchema,
  isEnumType,
  isListType,
  isNonNullType,
  isObjectType,
  isScalarType,
  Kind,
  parse,
  type SelectionNode,
} from 'graphql';

const HEADER = `// Generated from contracts/graphql and the website's .graphql files by \`mise run gen\`. Do not edit.
// What each operation's answer has to look like, after its selection set.
import { z } from '../config/zod';
`;

const SCALARS: Readonly<Record<string, string>> = {
  String: 'z.string()',
  ID: 'z.string()',
  UUID: 'z.string()',
  DateTime: 'z.string()',
  Int: 'z.int()',
  Float: 'z.number()',
  Boolean: 'z.boolean()',
};

type Fragments = ReadonlyMap<string, FragmentDefinitionNode>;

/** Writes a Zod schema for the answer of every operation, from what it selects. */
export class AnswerSchemas {
  readonly #schema: GraphQLSchema;
  readonly #written = new Set<string>();
  readonly #blocks: string[] = [];

  public constructor(schema: GraphQLSchema) {
    this.#schema = schema;
  }

  /** `operations` are the saved texts, each with the fragments it uses. */
  public write(operations: readonly string[]): string {
    this.#written.clear();
    this.#blocks.length = 0;
    for (const text of operations) this.#operation(text);
    return `${HEADER}\n${this.#blocks.join('\n\n')}\n`;
  }

  #operation(text: string): void {
    const { definitions } = parse(text);
    const fragments = new Map(
      definitions
        .filter((definition) => definition.kind === Kind.FRAGMENT_DEFINITION)
        .map((fragment) => [fragment.name.value, fragment]),
    );
    const operation = definitions.find((definition) => definition.kind === Kind.OPERATION_DEFINITION);
    const name = operation?.name?.value;
    const root = operation === undefined ? undefined : this.#schema.getRootType(operation.operation);
    if (operation === undefined || name === undefined || root === undefined || root === null) {
      throw new Error('every operation needs a name');
    }
    const answer = this.#object(root, operation.selectionSet.selections, fragments);
    this.#blocks.push(`export const ${name}Answer = ${answer};`);
  }

  #object(type: GraphQLObjectType, selections: readonly SelectionNode[], fragments: Fragments): string {
    const [only, ...more] = selections;
    // Nothing but one fragment: the schema of that fragment, written once however often it is used.
    if (only?.kind === Kind.FRAGMENT_SPREAD && more.length === 0) return this.#fragment(only.name.value, fragments);
    const lines = Array.from(this.#fields(type, selections, fragments), ([key, { name, inside }]) => {
      const field = type.getFields()[name];
      if (field === undefined) throw new Error(`${name} is not supported on ${type.name}`);
      return `${key}: ${this.#value(field.type, inside, fragments)}`;
    });
    return `z.object({ ${lines.join(', ')} })`;
  }

  #fragment(name: string, fragments: Fragments): string {
    if (!this.#written.has(name)) {
      const fragment = fragments.get(name);
      const type = this.#schema.getType(fragment?.typeCondition.name.value ?? '');
      if (fragment === undefined || !isObjectType(type)) throw new Error(`fragment ${name} is not supported`);
      const written = this.#object(type, fragment.selectionSet.selections, fragments);
      this.#written.add(name);
      this.#blocks.push(`const ${name} = ${written};`);
    }
    return name;
  }

  /** The fields by the key they answer under, fragments opened and repeats merged. */
  #fields(
    type: GraphQLObjectType,
    selections: readonly SelectionNode[],
    fragments: Fragments,
    found = new Map<string, { name: string; inside: SelectionNode[] }>(),
  ): Map<string, { name: string; inside: SelectionNode[] }> {
    for (const selection of selections) {
      if (selection.directives !== undefined && selection.directives.length > 0) {
        throw new Error('a directive on a selection is not supported');
      }
      if (selection.kind === Kind.FIELD) {
        const key = selection.alias?.value ?? selection.name.value;
        const field = found.get(key) ?? { name: selection.name.value, inside: [] };
        field.inside.push(...(selection.selectionSet?.selections ?? []));
        found.set(key, field);
        continue;
      }
      const part = selection.kind === Kind.INLINE_FRAGMENT ? selection : fragments.get(selection.name.value);
      const on = part?.typeCondition?.name.value ?? type.name;
      if (part === undefined || on !== type.name) throw new Error(`a fragment on ${on} is not supported`);
      this.#fields(type, part.selectionSet.selections, fragments, found);
    }
    return found;
  }

  #value(type: GraphQLOutputType, inside: readonly SelectionNode[], fragments: Fragments): string {
    const written = this.#present(getNullableType(type), inside, fragments);
    return isNonNullType(type) ? written : `${written}.nullable()`;
  }

  #present(type: GraphQLOutputType, inside: readonly SelectionNode[], fragments: Fragments): string {
    if (isListType(type)) return `z.array(${this.#value(type.ofType, inside, fragments)})`;
    if (isObjectType(type)) return this.#object(type, inside, fragments);
    if (isEnumType(type)) {
      return `z.enum([${type
        .getValues()
        .map(({ name }) => `'${name}'`)
        .join(', ')}])`;
    }
    const scalar = isScalarType(type) ? SCALARS[type.name] : undefined;
    if (scalar === undefined) throw new Error(`an answer of type ${String(type)} is not supported`);
    return scalar;
  }
}
