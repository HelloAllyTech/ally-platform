/**
 * RO1 A (M12-2): the strict form of a JSON schema, as strict structured output takes
 * it (OpenAI's, and OpenRouter's for OpenAI's and Azure's providers). ally-ai's
 * `app/core/llm/strict_schema.py` is the same rule for its calls; both are checked
 * against the same `strictProblems` rules.
 *
 * - Every object: `additionalProperties: false`, every property in `required`.
 * - A property that wasn't required becomes nullable (`anyOf` with null).
 * - Keywords strict mode doesn't take are removed; a bound is kept as words in the
 *   description (the caller's own parsing still enforces it).
 * - A free-form map, tuple items or `not` throw: the guard finds them in CI.
 */

type Json = Record<string, any>;

const BOUNDS: Record<string, string> = {
  minLength: 'at least {} characters',
  maxLength: 'at most {} characters',
  minimum: 'at least {}',
  maximum: 'at most {}',
  exclusiveMinimum: 'more than {}',
  exclusiveMaximum: 'less than {}',
  multipleOf: 'a multiple of {}',
  minItems: 'at least {} items',
  maxItems: 'at most {} items',
  pattern: 'matching {}',
  format: 'format {}',
};
const DROPPED = [
  'default',
  'examples',
  'uniqueItems',
  'minProperties',
  'maxProperties',
  'readOnly',
  'writeOnly',
  'deprecated',
];
const UNSUPPORTED = [
  'not',
  'prefixItems',
  'patternProperties',
  'if',
  'then',
  'else',
];

/** Keys strict mode accepts on one schema node. */
export const STRICT_KEYS = new Set([
  'type',
  'properties',
  'required',
  'additionalProperties',
  'items',
  'enum',
  'const',
  'anyOf',
  '$ref',
  '$defs',
  'definitions',
  'description',
  'title',
]);

export class StrictSchemaError extends Error {
  constructor(
    readonly path: string,
    readonly reason: string,
  ) {
    super(`${path || '<root>'}: ${reason}`);
  }
}

const isObjectType = (type: unknown) =>
  type === 'object' || (Array.isArray(type) && type.includes('object'));

const isNullable = (node: Json): boolean =>
  node.type === 'null' ||
  (Array.isArray(node.type) && node.type.includes('null')) ||
  (Array.isArray(node.anyOf) &&
    node.anyOf.some((b: Json) => b?.type === 'null'));

const nullable = (node: Json): Json => {
  if (isNullable(node)) return node;
  const { description, ...inner } = node;
  return {
    anyOf: [inner, { type: 'null' }],
    ...(description ? { description } : {}),
  };
};

function convert(input: unknown, root: Json, path: string): any {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return input;
  let node: Json = { ...(input as Json) };
  for (const key of UNSUPPORTED) {
    if (key in node)
      throw new StrictSchemaError(
        path,
        `'${key}' isn't supported in strict mode`,
      );
  }
  const notes: string[] = [];
  for (const [key, words] of Object.entries(BOUNDS)) {
    if (key in node) {
      notes.push(words.replace('{}', String(node[key])));
      delete node[key];
    }
  }
  for (const key of DROPPED) delete node[key];
  if (notes.length) {
    const joined = notes.join('; ');
    node.description = node.description
      ? `${node.description} (${joined})`
      : joined;
  }
  if ('allOf' in node) {
    const parts = node.allOf;
    delete node.allOf;
    if (!Array.isArray(parts) || parts.length !== 1) {
      throw new StrictSchemaError(path, 'allOf with more than one schema');
    }
    node = { ...parts[0], ...node };
  }
  if ('$ref' in node && Object.keys(node).length > 1) {
    const { $ref, ...siblings } = node;
    const name = String($ref).replace(/^#\/(\$defs|definitions)\//, '');
    const target = (root.$defs ?? {})[name] ?? (root.definitions ?? {})[name];
    if (!target) throw new StrictSchemaError(path, `unresolvable $ref ${$ref}`);
    return convert({ ...structuredClone(target), ...siblings }, root, path);
  }
  if ('oneOf' in node) {
    node.anyOf = node.oneOf;
    delete node.oneOf;
  }
  if (Array.isArray(node.anyOf)) {
    node.anyOf = node.anyOf.map((b: unknown, i: number) =>
      convert(b, root, `${path}.anyOf[${i}]`),
    );
  }
  if (isObjectType(node.type) || 'properties' in node) {
    const props: Json = node.properties ?? {};
    const extra = node.additionalProperties;
    if (!Object.keys(props).length && extra !== undefined && extra !== false) {
      throw new StrictSchemaError(
        path,
        'a free-form map (additionalProperties) has no strict form',
      );
    }
    const required = new Set<string>(node.required ?? []);
    const out: Json = {};
    for (const [name, child] of Object.entries(props)) {
      const converted = convert(child, root, `${path}.${name}`);
      out[name] = required.has(name) ? converted : nullable(converted);
    }
    node.properties = out;
    node.required = Object.keys(out);
    node.additionalProperties = false;
    node.type ??= 'object';
  }
  if ('items' in node) {
    if (Array.isArray(node.items))
      throw new StrictSchemaError(path, 'tuple items have no strict form');
    node.items = convert(node.items, root, `${path}[]`);
  }
  const unknown = Object.keys(node).filter((k) => !STRICT_KEYS.has(k));
  if (unknown.length)
    throw new StrictSchemaError(
      path,
      `unknown keywords ${unknown.sort().join(', ')}`,
    );
  return node;
}

/** The strict form of a JSON schema. Pure: the input isn't changed. */
export function toStrictJsonSchema(schema: Json): Json {
  const root = structuredClone(schema);
  const { $defs, definitions, ...body } = root;
  const out = convert(body, root, '');
  const defs = { ...(definitions ?? {}), ...($defs ?? {}) };
  if (Object.keys(defs).length) {
    out.$defs = Object.fromEntries(
      Object.entries(defs).map(([name, d]) => [
        name,
        convert(d, root, `$defs.${name}`),
      ]),
    );
  }
  return out;
}

/** Strict mode's rules on a converted schema (the guard). Empty when accepted. */
export function strictProblems(schema: Json): string[] {
  const problems: string[] = [];
  const walk = (node: unknown, path: string): void => {
    if (Array.isArray(node)) {
      node.forEach((item, i) => walk(item, `${path}[${i}]`));
      return;
    }
    if (!node || typeof node !== 'object') return;
    const n = node as Json;
    const unknown = Object.keys(n).filter((k) => !STRICT_KEYS.has(k));
    if (unknown.length)
      problems.push(`${path}: unsupported ${unknown.join(', ')}`);
    if ('$ref' in n && Object.keys(n).length > 1)
      problems.push(`${path}: $ref with siblings`);
    if (isObjectType(n.type)) {
      if (n.additionalProperties !== false)
        problems.push(`${path}: additionalProperties must be false`);
      const props = Object.keys(n.properties ?? {}).sort();
      const required = [...(n.required ?? [])].sort();
      if (props.join() !== required.join())
        problems.push(`${path}: every property must be required`);
    }
    for (const key of ['properties', '$defs', 'definitions']) {
      for (const [name, child] of Object.entries(n[key] ?? {}))
        walk(child, `${path}.${name}`);
    }
    for (const key of ['items', 'anyOf'])
      if (key in n) walk(n[key], `${path}.${key}`);
  };
  walk(schema, '');
  return problems;
}
