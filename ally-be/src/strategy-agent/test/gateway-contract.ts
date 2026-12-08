import { existsSync, readFileSync } from 'fs';
import { join } from 'path';

/**
 * The gateway contract shared with the eval harness (evals/strategy-agent/contract/gateway-tools.json)
 * and the same small JSON Schema subset validator the harness uses
 * (ally-ai/app/core/strategy_eval/contract.py), so both sides read one file one way.
 */
export const CONTRACT_PATH = join(
  __dirname,
  '..',
  '..',
  '..',
  '..',
  'evals',
  'strategy-agent',
  'contract',
  'gateway-tools.json',
);

export const contractAvailable = (): boolean => existsSync(CONTRACT_PATH);

export interface GatewayContract {
  results: Record<string, { schema: Schema }>;
  tools: Record<
    string,
    {
      kind: 'read' | 'write';
      gatewayOnly?: boolean;
      input: Schema;
      output: Schema;
    }
  >;
}

type Schema = Record<string, any>;

let cached: GatewayContract | null = null;
export function loadContract(): GatewayContract {
  cached ??= JSON.parse(readFileSync(CONTRACT_PATH, 'utf8'));
  return cached!;
}

const isType = (value: unknown, name: string): boolean => {
  switch (name) {
    case 'integer':
      return typeof value === 'number' && Number.isInteger(value);
    case 'number':
      return typeof value === 'number' && Number.isFinite(value);
    case 'string':
      return typeof value === 'string';
    case 'boolean':
      return typeof value === 'boolean';
    case 'null':
      return value === null;
    case 'array':
      return Array.isArray(value);
    case 'object':
      return !!value && typeof value === 'object' && !Array.isArray(value);
    default:
      return false;
  }
};

export function validate(schema: Schema, value: unknown, path = '$'): string[] {
  const errors: string[] = [];
  if (schema.type !== undefined) {
    const names: string[] = Array.isArray(schema.type)
      ? schema.type
      : [schema.type];
    if (!names.some((n) => isType(value, n))) {
      return [`${path}: expected ${names.join('|')}, got ${typeof value}`];
    }
  }
  if (schema.enum && !schema.enum.includes(value)) {
    errors.push(`${path}: ${JSON.stringify(value)} is not one of the enum`);
  }
  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum)
      errors.push(`${path}: below ${schema.minimum}`);
    if (schema.maximum !== undefined && value > schema.maximum)
      errors.push(`${path}: above ${schema.maximum}`);
  }
  if (isType(value, 'object')) {
    const props: Record<string, Schema> = schema.properties ?? {};
    for (const key of schema.required ?? []) {
      if (!(key in (value as object))) errors.push(`${path}.${key}: required`);
    }
    for (const [key, item] of Object.entries(value as object)) {
      if (props[key])
        errors.push(...validate(props[key], item, `${path}.${key}`));
      else if (schema.additionalProperties === false)
        errors.push(`${path}.${key}: not allowed`);
    }
  }
  if (Array.isArray(value) && schema.items) {
    value.forEach((item, i) =>
      errors.push(...validate(schema.items, item, `${path}[${i}]`)),
    );
  }
  return errors;
}

/** A result is a refusal, a failure, or the tool's own output; JSON as it crosses the wire. */
export function validateResult(tool: string, value: unknown): string[] {
  const contract = loadContract();
  const wire = JSON.parse(JSON.stringify(value));
  if (wire && typeof wire === 'object' && 'refused' in wire) {
    return validate(contract.results.refusal.schema, wire);
  }
  if (wire && typeof wire === 'object' && wire.ok === false) {
    return validate(contract.results.failure.schema, wire);
  }
  const spec = contract.tools[tool];
  if (!spec) return [`unknown tool ${tool}`];
  return validate(spec.output, wire);
}

export function validateInput(tool: string, value: unknown): string[] {
  const spec = loadContract().tools[tool];
  return spec ? validate(spec.input, value) : [`unknown tool ${tool}`];
}
