import {
  type ConstDirectiveNode,
  type GraphQLArgument,
  type GraphQLInputField,
  type GraphQLInputObjectType,
  type GraphQLInputType,
  type GraphQLSchema,
  isEnumType,
  isInputObjectType,
  isListType,
  isNonNullType,
  isScalarType,
  Kind,
} from 'graphql';

type Value = GraphQLArgument | GraphQLInputField;

const HEADER = `// Generated from contracts/graphql by \`mise run gen\`. Do not edit.
// The message of every check is a key under \`errors\` in the message files.
import { z } from '../config/zod';

/** Lengths are counted in characters, as the API counts them. */
const isAtLeast = (most: number) => (text: string) => [...text].length >= most;
const isAtMost = (most: number) => (text: string) => [...text].length <= most;
const isTimeZone = (name: string) => {
  try {
    return new Intl.DateTimeFormat('en', { timeZone: name }).resolvedOptions().timeZone !== '';
  } catch {
    return false;
  }
};
const isColour = (text: string) => /^#[\\da-f]{6}$/i.test(text);
/** Printable ASCII, https, a host, and no name or password in it. */
const isHttpsUrl = (text: string) =>
  /^[!-~]+$/.test(text) && /^https:\\/\\/[^/?#@\\\\]+(?:[/?#]|$)/i.test(text) && URL.canParse(text);
`;

/** Writes a Zod schema for every input, and for the arguments of every root field, from `@constraint`. */
export class InputSchemas {
  readonly #schema: GraphQLSchema;
  readonly #written = new Set<string>();
  readonly #blocks: string[] = [];

  public constructor(schema: GraphQLSchema) {
    this.#schema = schema;
  }

  public write(): string {
    const inputs = Object.values(this.#schema.getTypeMap()).filter((type) => isInputObjectType(type));
    for (const input of inputs) this.#input(input);
    for (const root of [this.#schema.getQueryType(), this.#schema.getMutationType()]) {
      const fields = Object.values(root?.getFields() ?? {});
      for (const field of fields) {
        if (field.args.length === 0) continue;
        this.#object(`${field.name.charAt(0).toUpperCase()}${field.name.slice(1)}ArgsSchema`, field.args);
      }
    }
    return `${HEADER}\n${this.#blocks.join('\n\n')}\n`;
  }

  #input(input: GraphQLInputObjectType): string {
    const name = `${input.name}Schema`;
    if (!this.#written.has(name)) {
      this.#written.add(name);
      this.#object(name, Object.values(input.getFields()));
    }
    return name;
  }

  #object(name: string, values: readonly Value[]): void {
    const lines = values.map((value) => `  ${value.name}: ${this.#value(value)},`);
    this.#blocks.push(`export const ${name} = z.object({\n${lines.join('\n')}\n});`);
  }

  #value(value: Value): string {
    const directive = value.astNode?.directives?.find((node) => node.name.value === 'constraint');
    const isRequired = isNonNullType(value.type);
    const written = this.#type(isNonNullType(value.type) ? value.type.ofType : value.type, directive);
    if (value.defaultValue !== undefined) return `${written}.optional()`;
    return isRequired ? written : `${written}.nullish()`;
  }

  #type(type: GraphQLInputType, directive: ConstDirectiveNode | undefined): string {
    if (isNonNullType(type)) return this.#type(type.ofType, directive);
    if (isListType(type)) return `z.array(${this.#type(type.ofType, directive)}, { error: 'field.invalid' })`;
    if (isInputObjectType(type)) return this.#input(type);
    if (isEnumType(type)) {
      const names = type.getValues().map((value) => `'${value.name}'`);
      return `z.enum([${names.join(', ')}], { error: 'field.required' })`;
    }
    if (!isScalarType(type)) throw new Error('unknown kind of input');
    const limits = this.#limits(directive);
    if (type.name === 'Int') return this.#int(limits);
    if (type.name === 'Boolean') return "z.boolean({ error: 'field.required' })";
    if (type.name === 'UUID') return "z.uuid({ error: 'field.invalid' })";
    return this.#text(limits);
  }

  #int(limits: ReadonlyMap<string, string>): string {
    const min = limits.get('min');
    const max = limits.get('max');
    return [
      "z.int({ error: 'field.required' })",
      min === undefined ? '' : `.min(${min}, { error: 'field.tooSmall' })`,
      max === undefined ? '' : `.max(${max}, { error: 'field.tooBig' })`,
    ].join('');
  }

  #text(limits: ReadonlyMap<string, string>): string {
    const format = limits.get('format');
    const min = limits.get('minLength');
    const max = limits.get('maxLength');
    const tooShort = min === '1' ? 'field.required' : 'field.tooShort';
    return [
      format === 'EMAIL' ? "z.email({ error: 'field.email' })" : "z.string({ error: 'field.required' })",
      min === undefined ? '' : `.refine(isAtLeast(${min}), { error: '${tooShort}' })`,
      max === undefined ? '' : `.refine(isAtMost(${max}), { error: 'field.tooLong' })`,
      format === 'TIME_ZONE' ? ".refine(isTimeZone, { error: 'field.timeZone' })" : '',
      format === 'COLOUR' ? ".refine(isColour, { error: 'field.colour' })" : '',
      format === 'HTTPS_URL' ? ".refine(isHttpsUrl, { error: 'field.httpsUrl' })" : '',
    ].join('');
  }

  #limits(directive: ConstDirectiveNode | undefined): ReadonlyMap<string, string> {
    return new Map(
      directive?.arguments?.map(({ name, value }) => {
        if (value.kind !== Kind.INT && value.kind !== Kind.ENUM) throw new Error('unreadable @constraint');
        return [name.value, value.value];
      }),
    );
  }
}
