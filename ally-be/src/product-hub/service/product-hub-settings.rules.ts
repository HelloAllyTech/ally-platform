import {
  PRODUCT_HUB_ANSWERERS,
  PRODUCT_HUB_DECISION_ALLOWED_ROLES,
  PRODUCT_HUB_DECISION_ROLES,
  PRODUCT_HUB_EVIDENCE_RULES,
  PRODUCT_HUB_HOLDER_KINDS,
  PRODUCT_HUB_KEY_PATTERN,
  PRODUCT_HUB_LIMITS,
  PRODUCT_HUB_REQUIREMENTS,
  type ProductHubAnswerer,
  type ProductHubDecision,
  type ProductHubDecisionRole,
  type ProductHubEvidenceRule,
  type ProductHubHolderKind,
  type ProductHubRequirement,
} from '../constants/product-hub.constants';

/**
 * The Settings rules, as pure functions so they are tested without a database. Every refusal is a
 * ProductHubRuleError whose message is written for the person editing Settings; the service turns
 * it into a 400.
 */
export class ProductHubRuleError extends Error {}

const fail = (message: string): never => {
  throw new ProductHubRuleError(message);
};

export function assertKey(key: string, what: string): string {
  const clean = String(key ?? '').trim();
  if (
    !clean ||
    clean.length > PRODUCT_HUB_LIMITS.KEY_MAX ||
    !PRODUCT_HUB_KEY_PATTERN.test(clean)
  ) {
    fail(
      `The ${what} key must be lower case letters, digits and underscores, starting with a letter, up to ${PRODUCT_HUB_LIMITS.KEY_MAX} characters.`,
    );
  }
  return clean;
}

export function cleanText(value: unknown, what: string, max: number): string {
  const clean = String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) fail(`${what} can't be empty.`);
  if (clean.length > max) fail(`${what} can be at most ${max} characters.`);
  return clean;
}

/** A key made from a label, for a criterion added without one. */
export function keyFromLabel(label: string): string {
  const base = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .replace(/^[^a-z]+/, '')
    .slice(0, PRODUCT_HUB_LIMITS.KEY_MAX - 4);
  return base || 'check';
}

// ------------------------------------------------------------------------------------- criteria

export interface CriterionInput {
  key?: string | null;
  label: string;
  check: string;
  answeredBy: ProductHubAnswerer;
  expertiseTagId?: string | null;
  evidenceRule: ProductHubEvidenceRule;
  required: boolean;
}

export interface CleanCriterion {
  key: string;
  label: string;
  check: string;
  answeredBy: ProductHubAnswerer;
  expertiseTagId: string | null;
  evidenceRule: ProductHubEvidenceRule;
  required: boolean;
  position: number;
}

/**
 * Validates a whole criteria list (the next version) and gives each criterion its key and order.
 * `liveTagIds` are the expertise tags that exist and aren't archived; `knownTagIds` also holds
 * archived ones, which a criterion carried over unchanged may keep.
 */
export function cleanCriteria(
  input: CriterionInput[],
  liveTagIds: ReadonlySet<string>,
  knownTagIds: ReadonlySet<string> = liveTagIds,
  carriedTags: ReadonlySet<string> = new Set(),
): CleanCriterion[] {
  if (!Array.isArray(input) || input.length === 0) {
    fail('A piece needs at least one check.');
  }
  if (input.length > PRODUCT_HUB_LIMITS.CRITERIA_PER_SET_MAX) {
    fail(
      `A piece can have at most ${PRODUCT_HUB_LIMITS.CRITERIA_PER_SET_MAX} checks.`,
    );
  }
  const used = new Set<string>();
  const out = input.map((raw, position): CleanCriterion => {
    const label = cleanText(raw.label, 'A check', PRODUCT_HUB_LIMITS.LABEL_MAX);
    const check = cleanText(
      raw.check,
      `"${label}" needs a plain-words check, and it`,
      PRODUCT_HUB_LIMITS.CHECK_MAX,
    );
    if (!PRODUCT_HUB_ANSWERERS.includes(raw.answeredBy)) {
      fail(`Choose who can answer "${label}".`);
    }
    if (!PRODUCT_HUB_EVIDENCE_RULES.includes(raw.evidenceRule)) {
      fail(`Choose what counts as met for "${label}".`);
    }
    let expertiseTagId: string | null = null;
    if (raw.answeredBy === 'expertise') {
      expertiseTagId = raw.expertiseTagId ?? null;
      if (!expertiseTagId) fail(`Choose which expertise answers "${label}".`);
      const allowed =
        liveTagIds.has(expertiseTagId as string) ||
        (knownTagIds.has(expertiseTagId as string) &&
          carriedTags.has(expertiseTagId as string));
      if (!allowed) {
        fail(
          `The expertise chosen for "${label}" doesn't exist or is archived.`,
        );
      }
    }
    let key = raw.key ? assertKey(raw.key, 'check') : keyFromLabel(label);
    if (raw.key && used.has(key)) fail(`Two checks share the key "${key}".`);
    for (let n = 2; used.has(key); n++) key = `${keyFromLabel(label)}_${n}`;
    used.add(key);
    return {
      key,
      label,
      check,
      answeredBy: raw.answeredBy,
      expertiseTagId,
      evidenceRule: raw.evidenceRule,
      required: raw.required !== false,
      position,
    };
  });
  if (!out.some((c) => c.required)) {
    fail(
      'At least one check must be required, or the piece would lock with nothing established.',
    );
  }
  return out;
}

/** True when two criteria lists would make identical versions, so saving changes nothing. */
type ComparableCriterion = Omit<
  CleanCriterion,
  'position' | 'expertiseTagId'
> & {
  expertiseTagId?: string | null;
};

export function sameCriteria(
  a: ReadonlyArray<ComparableCriterion>,
  b: ReadonlyArray<ComparableCriterion>,
): boolean {
  if (a.length !== b.length) return false;
  return a.every((x, i) => {
    const y = b[i];
    return (
      x.key === y.key &&
      x.label === y.label &&
      x.check === y.check &&
      x.answeredBy === y.answeredBy &&
      (x.expertiseTagId ?? null) === (y.expertiseTagId ?? null) &&
      x.evidenceRule === y.evidenceRule &&
      x.required === y.required
    );
  });
}

// --------------------------------------------------------------------------------------- matrix

export interface MatrixCellInput {
  typeId: string;
  pieceId: string;
  requirement: ProductHubRequirement;
}

export interface MatrixContext {
  types: ReadonlyArray<{ id: string; name: string; archived: boolean }>;
  pieces: ReadonlyArray<{ id: string; name: string; archived: boolean }>;
}

export type StoredCell = {
  typeId: string;
  pieceId: string;
  requirement: Exclude<ProductHubRequirement, 'not_used'>;
};

/**
 * Validates a matrix and returns the cells to store (`not_used` cells dropped). Rules:
 * - every cell names a known type and piece, once, with a known value;
 * - an archived piece can't be needed by any type;
 * - every type that isn't archived has at least one `required` piece.
 */
export function cleanMatrix(
  cells: MatrixCellInput[],
  ctx: MatrixContext,
): StoredCell[] {
  if (!Array.isArray(cells)) fail('Send the whole matrix.');
  const types = new Map(ctx.types.map((t) => [t.id, t]));
  const pieces = new Map(ctx.pieces.map((p) => [p.id, p]));
  const seen = new Set<string>();
  const stored: StoredCell[] = [];
  for (const cell of cells) {
    const type = types.get(cell.typeId);
    const piece = pieces.get(cell.pieceId);
    if (!type || !piece)
      fail('The matrix names a type or piece that no longer exists.');
    if (!PRODUCT_HUB_REQUIREMENTS.includes(cell.requirement)) {
      fail(`Unknown value for ${type!.name} × ${piece!.name}.`);
    }
    const id = `${cell.typeId}:${cell.pieceId}`;
    if (seen.has(id)) fail(`${type!.name} × ${piece!.name} appears twice.`);
    seen.add(id);
    if (cell.requirement === 'not_used') continue;
    if (piece!.archived) {
      fail(
        `${piece!.name} is archived, so ${type!.name} can't use it. Set it to "Not used".`,
      );
    }
    stored.push({
      typeId: cell.typeId,
      pieceId: cell.pieceId,
      requirement: cell.requirement,
    });
  }
  for (const type of ctx.types) {
    if (type.archived) continue;
    if (
      !stored.some((c) => c.typeId === type.id && c.requirement === 'required')
    ) {
      fail(
        `${type.name} needs at least one required piece, or its ideas would become Opportunities with nothing locked.`,
      );
    }
  }
  return stored;
}

/** True when two stored matrices hold the same cells. */
export function sameMatrix(a: StoredCell[], b: StoredCell[]): boolean {
  if (a.length !== b.length) return false;
  const key = (c: StoredCell) => `${c.typeId}:${c.pieceId}:${c.requirement}`;
  const set = new Set(a.map(key));
  return b.every((c) => set.has(key(c)));
}

// ------------------------------------------------------------------------------------ decisions

export interface HolderInput {
  kind: ProductHubHolderKind;
  role?: ProductHubDecisionRole | null;
  userId?: number | null;
}

export interface CleanHolder {
  kind: ProductHubHolderKind;
  role: ProductHubDecisionRole | null;
  userId: number | null;
}

/** A role must be one the decision may move to (PRD §7.3); a person can hold any decision. */
export function cleanHolder(
  decision: ProductHubDecision,
  input: HolderInput,
  what: 'holder' | 'backup',
): CleanHolder {
  if (!PRODUCT_HUB_HOLDER_KINDS.includes(input?.kind)) {
    fail(`Choose a role or a person as the ${what}.`);
  }
  if (input.kind === 'person') {
    const userId = Number(input.userId);
    if (!Number.isInteger(userId) || userId <= 0) {
      fail(`Choose the person who is the ${what}.`);
    }
    return { kind: 'person', role: null, userId };
  }
  const role = input.role as ProductHubDecisionRole;
  if (!PRODUCT_HUB_DECISION_ROLES.includes(role)) {
    fail(`Choose the role that is the ${what}.`);
  }
  if (!PRODUCT_HUB_DECISION_ALLOWED_ROLES[decision].includes(role)) {
    fail(`That role can't make this decision.`);
  }
  return { kind: 'role', role, userId: null };
}

export function sameHolder(a: CleanHolder | null, b: CleanHolder | null) {
  if (!a || !b) return a === b;
  return a.kind === b.kind && a.role === b.role && a.userId === b.userId;
}

// ---------------------------------------------------------------------------------------- people

export function cleanAreas(areas: unknown): string[] {
  if (areas == null) return [];
  if (!Array.isArray(areas)) fail('Areas must be a list.');
  const out: string[] = [];
  for (const raw of areas as unknown[]) {
    const area = cleanText(raw, 'An area', PRODUCT_HUB_LIMITS.AREA_MAX);
    if (!out.some((a) => a.toLowerCase() === area.toLowerCase()))
      out.push(area);
  }
  if (out.length > PRODUCT_HUB_LIMITS.AREAS_PER_PERSON_MAX) {
    fail(
      `A person can be scoped to at most ${PRODUCT_HUB_LIMITS.AREAS_PER_PERSON_MAX} areas.`,
    );
  }
  return out;
}

export function cleanReminderDays(value: unknown): number {
  const days = Number(value);
  if (
    !Number.isInteger(days) ||
    days < PRODUCT_HUB_LIMITS.REMINDER_WORKING_DAYS_MIN ||
    days > PRODUCT_HUB_LIMITS.REMINDER_WORKING_DAYS_MAX
  ) {
    fail(
      `The reminder delay must be a whole number of working days from ${PRODUCT_HUB_LIMITS.REMINDER_WORKING_DAYS_MIN} to ${PRODUCT_HUB_LIMITS.REMINDER_WORKING_DAYS_MAX}.`,
    );
  }
  return days;
}
