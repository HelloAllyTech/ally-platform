import { readdirSync, readFileSync, statSync } from 'fs';
import { join, relative } from 'path';
import {
  StrictSchemaError,
  strictProblems,
  toStrictJsonSchema,
} from '../strict-schema.util';

/**
 * RO1 A (M12-2): every output schema ally-be sends to a model has a strict form.
 * The guard finds each exported `*_OUTPUT_SCHEMA` in the source and checks it, so a
 * new job with a schema strict mode can't take fails here, not in production.
 */
const SRC = join(__dirname, '..', '..', '..');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) {
      return name === 'node_modules' || name === 'test'
        ? []
        : sourceFiles(path);
    }
    return path.endsWith('.ts') && !path.endsWith('.spec.ts') ? [path] : [];
  });
}

function outputSchemas(): Array<{ name: string; schema: Record<string, any> }> {
  const found: Array<{ name: string; schema: Record<string, any> }> = [];
  for (const file of sourceFiles(SRC)) {
    const text = readFileSync(file, 'utf8');
    for (const match of text.matchAll(/export const (\w+_OUTPUT_SCHEMA)\b/g)) {
      const mod = require(file);
      found.push({
        name: `${relative(SRC, file)}:${match[1]}`,
        schema: mod[match[1]],
      });
    }
  }
  return found;
}

describe('strict structured output (RO1 A)', () => {
  const schemas = outputSchemas();

  it('finds the output schemas ally-be sends', () => {
    expect(schemas.length).toBeGreaterThanOrEqual(8);
  });

  it.each(schemas.map((s) => [s.name, s.schema] as const))(
    '%s has a strict form',
    (_name, schema) => {
      expect(strictProblems(toStrictJsonSchema(schema))).toEqual([]);
    },
  );

  it('closes every object, requires every property and makes optional ones nullable', () => {
    const out = toStrictJsonSchema({
      type: 'object',
      properties: {
        answer: { type: 'string', maxLength: 50 },
        score: { type: 'integer', minimum: 0, default: 0 },
        inner: { type: 'object', properties: { note: { type: 'string' } } },
      },
      required: ['answer'],
    });
    expect(strictProblems(out)).toEqual([]);
    expect(out.required).toEqual(['answer', 'score', 'inner']);
    expect(out.properties.score.anyOf).toContainEqual({ type: 'null' });
    expect(out.properties.answer.description).toBe('at most 50 characters');
    expect(JSON.stringify(out)).not.toContain('default');
  });

  it('leaves its input alone', () => {
    const input = { type: 'object', properties: { a: { type: 'string' } } };
    const before = JSON.stringify(input);
    toStrictJsonSchema(input);
    expect(JSON.stringify(input)).toBe(before);
  });

  it('refuses a free-form map', () => {
    expect(() =>
      toStrictJsonSchema({
        type: 'object',
        additionalProperties: { type: 'integer' },
      }),
    ).toThrow(StrictSchemaError);
  });

  it('reports a schema strict mode would refuse', () => {
    expect(
      strictProblems({ type: 'object', properties: { a: { type: 'string' } } }),
    ).toEqual(
      expect.arrayContaining([
        ': additionalProperties must be false',
        ': every property must be required',
      ]),
    );
  });
});
