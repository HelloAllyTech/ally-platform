import { COPILOT_CORE } from '../copilot-core.constants';

/**
 * The core's data fence over every gateway answer. The builder's own settings (an org's phone
 * or email included) are theirs to read, so only secrets are scrubbed; end users' rows never reach
 * an AF1 tool. Answers are bounded, so a model never reads an unbounded object.
 */
const SECRET =
  /\b(?:sk|pk|rk|ghp|gho|github_pat|xox[abp]|AKIA|AIza)[-_A-Za-z0-9]{12,}\b/g;
const BEARER = /\bBearer\s+[A-Za-z0-9._~+/=-]{16,}/gi;
const PRIVATE_KEY = /-----BEGIN [\s\S]*?-----END [A-Z ]*-----/g;

const scrub = (text: string) =>
  text
    .replace(PRIVATE_KEY, '[secret]')
    .replace(SECRET, '[secret]')
    .replace(BEARER, '[secret]');

function deep<T>(value: T): T {
  if (typeof value === 'string') return scrub(value) as T;
  if (value instanceof Date) return value.toISOString() as T;
  if (Array.isArray(value)) return value.map(deep) as T;
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([k, v]) => [
        k,
        deep(v),
      ]),
    ) as T;
  }
  return value;
}

export function copilotFence(
  answer: Record<string, unknown>,
): Record<string, unknown> {
  const fenced = deep(answer);
  const text = JSON.stringify(fenced);
  return text.length <= COPILOT_CORE.MAX_RESULT_CHARS
    ? fenced
    : { truncated: true, text: text.slice(0, COPILOT_CORE.MAX_RESULT_CHARS) };
}
