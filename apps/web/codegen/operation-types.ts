import {
  getNamedType,
  type GraphQLSchema,
  isAbstractType,
  isObjectType,
  Kind,
  OperationTypeNode,
  parse,
  TypeInfo,
  visit,
  visitWithTypeInfo,
} from 'graphql';

export type TypesOfOperation = { readonly reads: readonly string[] } | { readonly affects: readonly string[] };

/** Which types of the schema an operation reads, or for a mutation, says it `@affects`. The cache rules rest on this. */
export class OperationTypes {
  readonly #schema: GraphQLSchema;

  public constructor(schema: GraphQLSchema) {
    this.#schema = schema;
  }

  public of(text: string): TypesOfOperation {
    const document = parse(text);
    const isMutation = document.definitions.some(
      (definition) =>
        definition.kind === Kind.OPERATION_DEFINITION && definition.operation === OperationTypeNode.MUTATION,
    );
    const info = new TypeInfo(this.#schema);
    const found = new Set<string>();
    visit(
      document,
      visitWithTypeInfo(info, {
        Field: () => {
          const names = isMutation ? this.#affected(info) : this.#read(info);
          for (const name of names) found.add(name);
        },
      }),
    );
    const types = [...found].toSorted((a, b) => a.localeCompare(b));
    return isMutation ? { affects: types } : { reads: types };
  }

  #read(info: TypeInfo): string[] {
    const type = getNamedType(info.getType());
    if (isAbstractType(type)) return [type.name, ...this.#schema.getPossibleTypes(type).map(({ name }) => name)];
    return isObjectType(type) ? [type.name] : [];
  }

  #affected(info: TypeInfo): string[] {
    if (info.getParentType() !== this.#schema.getMutationType()) return [];
    const directive = info.getFieldDef()?.astNode?.directives?.find(({ name }) => name.value === 'affects');
    const list = directive?.arguments?.find(({ name }) => name.value === 'types')?.value;
    if (list?.kind !== Kind.LIST) return [];
    return list.values.map((value) => {
      const name = value.kind === Kind.STRING ? value.value : '';
      if (this.#schema.getType(name) === undefined) throw new Error(`@affects names no type of the schema: ${name}`);
      return name;
    });
  }
}
