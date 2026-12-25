import {
  PRODUCT_HUB_LIMITS,
  type ProductHubAnswerer,
  type ProductHubEvidenceRule,
} from '../constants/product-hub.constants';
import { byPerson, type CheckWho } from '../pieces/agent-written.rules';
import {
  assertKey,
  cleanText,
  keyFromLabel,
  ProductHubRuleError,
} from '../service/product-hub-settings.rules';

/**
 * Settings › Opportunities (12-23), as pure rules: what a save may hold, and which
 * criteria set each manual check goes in. The person editing sees one flat list; underneath, a
 * check stays on the piece it came from (its interview agent, its PRD section), and a new one goes
 * on the Opportunity case.
 */
const fail = (message: string): never => {
  throw new ProductHubRuleError(message);
};

export interface CheckInput {
  key?: string | null;
  label: string;
  check: string;
  who?: CheckWho;
  required: boolean;
  /** 12-25: who answers this check only, instead of the idea's owner: a role or a person. */
  askRoleId?: string | null;
  askUserId?: number | null;
}

/** A check as it is stored in a criteria set. */
export interface StoredCheck {
  key: string;
  label: string;
  check: string;
  who: CheckWho | null;
  required: boolean;
  answeredBy: ProductHubAnswerer;
  expertiseTagId: string | null;
  evidenceRule: ProductHubEvidenceRule;
  askRoleId?: string | null;
  askUserId?: number | null;
}

/** Where a check was first defined: its piece, and what counts as met. A rewording keeps both. */
export interface CheckHome {
  pieceId: string;
  answeredBy: ProductHubAnswerer;
  expertiseTagId: string | null;
  evidenceRule: ProductHubEvidenceRule;
}

const NEW_CHECK = {
  answeredBy: 'idea_owner',
  expertiseTagId: null,
  evidenceRule: 'answer',
} as const;

/** One list, cleaned: every check with a key, a name and what must be true, one at least required. */
export function cleanChecks(
  input: CheckInput[],
  homes: ReadonlyMap<string, CheckHome>,
  list: 'Manual opportunities' | 'Agent opportunities',
): StoredCheck[] {
  const max = PRODUCT_HUB_LIMITS.CRITERIA_PER_SET_MAX;
  if (!Array.isArray(input) || !input.some((c) => c.required))
    fail(`${list} needs at least one required check.`);
  if (input.length > max) fail(`${list} can have at most ${max} checks.`);
  const used = new Set<string>();
  for (const c of input) {
    if (!c.key) continue;
    const key = assertKey(c.key, 'check');
    if (!homes.has(key))
      fail(`"${c.label}" isn't a check we know. Reload the page.`);
    if (used.has(key)) fail(`${list} has "${c.label}" twice.`);
    used.add(key);
  }
  return input.map((c) => {
    const label = cleanText(c.label, 'A check', PRODUCT_HUB_LIMITS.LABEL_MAX);
    const check = cleanText(
      c.check,
      `What must be true for "${label}"`,
      PRODUCT_HUB_LIMITS.CHECK_MAX,
    );
    let key = c.key ?? '';
    if (!key) {
      key = keyFromLabel(label);
      for (let n = 2; used.has(key) || homes.has(key); n++)
        key = `${keyFromLabel(label)}_${n}`;
      used.add(key);
    }
    const home = homes.get(key) ?? NEW_CHECK;
    if (c.askRoleId && c.askUserId)
      fail(`"${label}" can ask a role or a person, not both.`);
    // The agent works it out and asks nobody by name: a manual check only asks when a person answers.
    const asks = list === 'Agent opportunities' || c.who === 'person';
    return {
      key,
      label,
      check,
      who:
        list === 'Agent opportunities'
          ? null
          : c.who === 'person'
            ? 'person'
            : 'agent',
      required: c.required === true,
      answeredBy: home.answeredBy,
      expertiseTagId: home.expertiseTagId,
      evidenceRule: home.evidenceRule,
      askRoleId: (asks && c.askRoleId) || null,
      askUserId: (asks && c.askUserId) || null,
    };
  });
}

/**
 * The manual checks by piece. Everything goes on the Opportunity case when none of its own is
 * required: the interview starts there, and a piece with nothing required never settles.
 */
export function checksByPiece(
  checks: StoredCheck[],
  homes: ReadonlyMap<string, CheckHome>,
  casePieceId: string,
): Map<string, StoredCheck[]> {
  const home = (c: StoredCheck) => homes.get(c.key)?.pieceId ?? casePieceId;
  const onCase = checks.some((c) => c.required && home(c) === casePieceId);
  const out = new Map<string, StoredCheck[]>();
  for (const c of checks) {
    const pieceId = onCase ? home(c) : casePieceId;
    out.set(pieceId, [...(out.get(pieceId) ?? []), c]);
  }
  return out;
}

/** Whether two sets ask the same things, so a save makes no needless copy. */
export function sameChecks(
  pieceKey: string,
  a: StoredCheck[],
  b: StoredCheck[],
): boolean {
  const shape = (l: StoredCheck[]) =>
    JSON.stringify(
      l.map((c) => [
        c.key,
        c.label,
        c.check,
        byPerson(pieceKey, c),
        c.required,
        c.answeredBy,
        c.expertiseTagId ?? null,
        c.evidenceRule,
        c.askRoleId ?? null,
        c.askUserId == null ? null : Number(c.askUserId),
      ]),
    );
  return shape(a) === shape(b);
}
