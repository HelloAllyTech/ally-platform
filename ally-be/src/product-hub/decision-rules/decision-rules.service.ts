import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import {
  HubAgentRuleError,
  hubAgentSettings,
  patchHubAgentSettings,
} from '../generator/generator.rules';
import type { HubAgentSettings } from '../generator/generator.constants';
import { byPerson } from '../pieces/agent-written.rules';
import { ProductHubAccessService } from '../service/product-hub-access.service';
import { ProductHubRuleError } from '../service/product-hub-settings.rules';
import { SETTINGS_LOCK_KEY } from '../service/product-hub-settings.service';
import {
  type CheckHome,
  type CheckInput,
  checksByPiece,
  cleanChecks,
  sameChecks,
  type StoredCheck,
} from './decision-rules.rules';
import {
  cleanDefinitions,
  DEFAULT_DEFINITIONS,
  definitionsKey,
  type HubDefinitions,
} from './definitions.rules';

/** The Hub agent's settings that say when it may propose something. They live in `hubAgent`. */
export const DECISION_LIMITS = [
  'evidenceMinSignals',
  'evidenceMinPersonNotes',
  'queueMax',
  'candidateCards',
] as const;
export interface DecisionLimits {
  evidenceMinSignals: number;
  evidenceMinPersonNotes: number;
  queueMax: number;
  candidateCards: boolean;
}

export interface DecisionRulesInput {
  baseVersion: number;
  manual: CheckInput[];
  notes: CheckInput[];
  limits: DecisionLimits;
  /** Left out by a page from before 12-23's definitions: they stay as they are. */
  definitions?: HubDefinitions;
}

interface RulesRow {
  id: string;
  version: number;
  isCurrent: boolean;
  manualSets: { pieceId: string; criteriaSetId: string }[];
  manualOrder: string[];
  notesSetId: string;
  limits: DecisionLimits;
  /** Null on versions from before definitions. */
  definitions: HubDefinitions | null;
  createdBy: number | null;
  createdByName: string | null;
  createdAt: Date;
}

type SetCheck = StoredCheck & { criteriaSetId: string; pieceKey: string };

const NOT_SET_UP =
  "The Hub's checks aren't set up yet. Ask an engineer to look.";

/**
 * Settings › How things get decided (12-23): the checks a manual Opportunity's interview covers,
 * the Hub agent's own checks, and when it may propose something. One save writes one version. New
 * interviews and drafts follow it; an idea keeps the criteria sets it was pinned to.
 */
@Injectable()
export class DecisionRulesService {
  constructor(
    private readonly db: DataSource,
    private readonly access: ProductHubAccessService,
  ) {}

  async current(userId: number) {
    const m = this.db.manager;
    const row = await this.row(m);
    if (!row) throw new NotFoundException(NOT_SET_UP);
    const [view, canEdit] = await Promise.all([
      this.view(m, row),
      this.access.canEdit(userId),
    ]);
    // The live limits: an accepted Hub agent suggestion can move one between saves.
    return {
      ...view,
      definitions: view.definitions ?? DEFAULT_DEFINITIONS,
      limits: await this.liveLimits(m),
      canEdit,
    };
  }

  async version(version: number) {
    const m = this.db.manager;
    const row = await this.row(m, version);
    if (!row) throw new NotFoundException('That version does not exist.');
    return this.view(m, row);
  }

  async versions() {
    const rows: RulesRow[] = await this.db.query(
      `SELECT r."version", r."isCurrent", r."createdBy", u."name" AS "createdByName", r."createdAt"
         FROM "product_hub_decision_rules" r LEFT JOIN "users" u ON u."id" = r."createdBy"
        ORDER BY r."version" DESC LIMIT 100`,
    );
    return rows.map((r) => this.head(r));
  }

  async save(input: DecisionRulesInput, actor: number) {
    await this.access.assertEdit(actor);
    const saved = await this.db.transaction(async (m) => {
      await m.query('SELECT pg_advisory_xact_lock($1)', [SETTINGS_LOCK_KEY]);
      const row = await this.row(m);
      if (!row) throw new NotFoundException(NOT_SET_UP);
      if (Number(input.baseVersion) !== row.version)
        throw new ConflictException(
          `Someone saved version ${row.version} while you were editing. Reload to see it, then make your change again.`,
        );
      const [{ pieceId: casePieceId }] = await m.query(
        `SELECT "pieceId" FROM "product_hub_criteria_sets" WHERE "id" = $1`,
        [row.notesSetId],
      );
      const homes = await this.homes(m);
      const { manual, notes, definitions } = this.rule(() => ({
        definitions: input.definitions
          ? cleanDefinitions(input.definitions)
          : row.definitions,
        manual: cleanChecks(input.manual, homes, 'Manual opportunities'),
        notes: cleanChecks(input.notes, homes, 'Notes'),
      }));
      const before = await this.checks(m, [
        ...row.manualSets.map((s) => s.criteriaSetId),
        row.notesSetId,
      ]);
      const of = (id: string) => before.filter((c) => c.criteriaSetId === id);

      const manualSets: RulesRow['manualSets'] = [];
      for (const [pieceId, checks] of checksByPiece(
        manual,
        homes,
        casePieceId,
      )) {
        const had = row.manualSets.find((s) => s.pieceId === pieceId);
        const old = had ? of(had.criteriaSetId) : [];
        manualSets.push(
          had && sameChecks(old[0]?.pieceKey ?? '', old, checks)
            ? had
            : {
                pieceId,
                criteriaSetId: await this.insertSet(
                  m,
                  pieceId,
                  checks,
                  false,
                  actor,
                ),
              },
        );
      }
      const notesSetId = sameChecks('', of(row.notesSetId), notes)
        ? row.notesSetId
        : await this.insertSet(m, casePieceId, notes, true, actor);
      const manualOrder = manual.map((c) => c.key);
      const limits = await this.saveLimits(m, input.limits, actor);

      const next = { manualSets, manualOrder, notesSetId };
      const was = {
        manualSets: row.manualSets,
        manualOrder: row.manualOrder,
        notesSetId: row.notesSetId,
      };
      const key = (r: typeof next) =>
        JSON.stringify([
          [...r.manualSets.map((s) => s.criteriaSetId)].sort(),
          r.manualOrder,
          r.notesSetId,
        ]);
      const reworded =
        definitionsKey(definitions) !==
        definitionsKey(row.definitions ?? DEFAULT_DEFINITIONS);
      if (
        key(next) === key(was) &&
        !limits.changed &&
        !(definitions && reworded)
      )
        return { version: row.version, created: false };

      await m.query(
        `UPDATE "product_hub_decision_rules" SET "isCurrent" = false WHERE "id" = $1`,
        [row.id],
      );
      const version = row.version + 1;
      await m.query(
        `INSERT INTO "product_hub_decision_rules"
           ("version", "isCurrent", "manualSets", "manualOrder", "notesSetId", "limits", "createdBy",
            "definitions")
         VALUES ($1, true, $2::jsonb, $3::jsonb, $4, $5::jsonb, $6, $7::jsonb)`,
        [
          version,
          JSON.stringify(manualSets),
          JSON.stringify(manualOrder),
          notesSetId,
          JSON.stringify(limits.after),
          actor,
          definitions && JSON.stringify(definitions),
        ],
      );
      await m.query(
        `INSERT INTO "product_hub_settings_audit"
           ("area", "action", "version", "detail", "actorUserId")
         VALUES ('criteria', 'decision_rules', $1, $2::jsonb, $3)`,
        [
          version,
          JSON.stringify({
            from: row.version,
            manual: manualOrder,
            notes: notes.map((c) => c.key),
            limits: limits.after,
            definitionsChanged: !!definitions && reworded,
          }),
          actor,
        ],
      );
      return { version, created: true };
    });
    return { ...saved, rules: await this.current(actor) };
  }

  // ── Helpers ──────────────────────────────────────────────────────────────────

  private async row(m: EntityManager, version?: number) {
    const [row]: RulesRow[] = await m.query(
      `SELECT r.*, u."name" AS "createdByName"
         FROM "product_hub_decision_rules" r LEFT JOIN "users" u ON u."id" = r."createdBy"
        WHERE ${version === undefined ? 'r."isCurrent"' : 'r."version" = $1'}`,
      version === undefined ? [] : [version],
    );
    return row ?? null;
  }

  private head(r: RulesRow) {
    return {
      version: r.version,
      isCurrent: r.isCurrent,
      savedAt: r.createdAt,
      savedBy: r.createdBy
        ? { userId: r.createdBy, name: r.createdByName ?? null }
        : null,
    };
  }

  private async view(m: EntityManager, r: RulesRow) {
    const checks = await this.checks(m, [
      ...r.manualSets.map((s) => s.criteriaSetId),
      r.notesSetId,
    ]);
    const place = new Map(r.manualOrder.map((k, i) => [k, i]));
    const one = (c: SetCheck) => ({
      key: c.key,
      label: c.label,
      check: c.check,
      required: c.required,
    });
    return {
      ...this.head(r),
      manual: checks
        .filter((c) => c.criteriaSetId !== r.notesSetId)
        .sort((a, b) => (place.get(a.key) ?? 999) - (place.get(b.key) ?? 999))
        .map((c) => ({
          ...one(c),
          who: byPerson(c.pieceKey, c)
            ? ('person' as const)
            : ('agent' as const),
        })),
      notes: checks.filter((c) => c.criteriaSetId === r.notesSetId).map(one),
      limits: r.limits,
      definitions: r.definitions ?? null,
    };
  }

  private checks(m: EntityManager, setIds: string[]): Promise<SetCheck[]> {
    return m.query(
      `SELECT c."criteriaSetId", p."key" AS "pieceKey", c."key", c."label", c."check", c."who",
              c."required", c."answeredBy", c."expertiseTagId", c."evidenceRule"
         FROM "product_hub_criteria" c
         JOIN "product_hub_criteria_sets" s ON s."id" = c."criteriaSetId"
         JOIN "product_hub_pieces" p ON p."id" = s."pieceId"
        WHERE c."criteriaSetId" = ANY($1::uuid[]) ORDER BY c."position", c."key"`,
      [setIds],
    );
  }

  /** Every check ever saved, as first defined, so a restored one gets its own rule back. */
  private async homes(m: EntityManager): Promise<Map<string, CheckHome>> {
    const rows: (CheckHome & { key: string })[] = await m.query(
      `SELECT DISTINCT ON (c."key") c."key", s."pieceId", c."answeredBy", c."expertiseTagId",
              c."evidenceRule"
         FROM "product_hub_criteria" c
         JOIN "product_hub_criteria_sets" s ON s."id" = c."criteriaSetId"
         JOIN "product_hub_pieces" p ON p."id" = s."pieceId"
        ORDER BY c."key", s."createdAt", s."version", p."position"`,
    );
    return new Map(rows.map((r) => [r.key, r]));
  }

  private async insertSet(
    m: EntityManager,
    pieceId: string,
    checks: StoredCheck[],
    forNotes: boolean,
    actor: number,
  ): Promise<string> {
    if (!forNotes)
      await m.query(
        `UPDATE "product_hub_criteria_sets" SET "isCurrent" = false
          WHERE "pieceId" = $1 AND "isCurrent"`,
        [pieceId],
      );
    const [set]: { id: string }[] = await m.query(
      `INSERT INTO "product_hub_criteria_sets" ("pieceId", "version", "isCurrent", "forNotes", "createdBy")
       SELECT $1, COALESCE(MAX("version"), 0) + 1, $2, $3, $4
         FROM "product_hub_criteria_sets" WHERE "pieceId" = $1
       RETURNING "id"`,
      [pieceId, !forNotes, forNotes, actor],
    );
    for (const [position, c] of checks.entries())
      await m.query(
        `INSERT INTO "product_hub_criteria"
           ("criteriaSetId", "key", "label", "check", "who", "required", "answeredBy",
            "expertiseTagId", "evidenceRule", "position")
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          set.id,
          c.key,
          c.label,
          c.check,
          c.who,
          c.required,
          c.answeredBy,
          c.expertiseTagId,
          c.evidenceRule,
          position,
        ],
      );
    return set.id;
  }

  private async liveLimits(m: EntityManager): Promise<DecisionLimits> {
    const [row] = await m.query(
      `SELECT "hubAgent" FROM "product_hub_settings" WHERE "id" = 1`,
    );
    return this.limitsOfAgent(hubAgentSettings(row?.hubAgent));
  }

  /** 12-24: "Show a short card first" is off while the agent drafts its own pick (`autoDraft`). */
  private limitsOfAgent(s: HubAgentSettings): DecisionLimits {
    return this.limitsOf({
      ...s,
      candidateCards: s.candidateCards && !s.autoDraft,
    });
  }

  private limitsOf(s: DecisionLimits): DecisionLimits {
    return Object.fromEntries(
      DECISION_LIMITS.map((k) => [k, s[k]]),
    ) as unknown as DecisionLimits;
  }

  private async saveLimits(
    m: EntityManager,
    limits: DecisionLimits,
    actor: number,
  ) {
    const [row] = await m.query(
      `SELECT "hubAgent" FROM "product_hub_settings" WHERE "id" = 1`,
    );
    const before = hubAgentSettings(row?.hubAgent);
    let after: typeof before;
    try {
      // The one switch: cards first, or the agent picks and drafts by itself.
      after = patchHubAgentSettings(before, {
        ...this.limitsOf(limits),
        candidateCards: true,
        autoDraft: !limits.candidateCards,
      });
    } catch (e) {
      if (e instanceof HubAgentRuleError)
        throw new BadRequestException(e.message);
      throw e;
    }
    const next = this.limitsOfAgent(after);
    const changed =
      JSON.stringify(next) !== JSON.stringify(this.limitsOfAgent(before));
    if (changed)
      await m.query(
        `UPDATE "product_hub_settings"
            SET "hubAgent" = $1::jsonb, "updatedBy" = $2, "updatedAt" = now() WHERE "id" = 1`,
        [JSON.stringify(after), actor],
      );
    return { after: next, changed };
  }

  private rule<T>(fn: () => T): T {
    try {
      return fn();
    } catch (e) {
      if (e instanceof ProductHubRuleError)
        throw new BadRequestException(e.message);
      throw e;
    }
  }
}
