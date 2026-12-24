import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { DataSource, EntityManager, In } from 'typeorm';
import { PLATFORM_TIER_ROLES } from 'src/common/constants/user.constants';
import {
  PRODUCT_HUB_AGENTS,
  PRODUCT_HUB_DECISION_ALLOWED_ROLES,
  PRODUCT_HUB_DECISIONS,
  PRODUCT_HUB_LIMITS,
  type ProductHubAgent,
  type ProductHubAuditArea,
  type ProductHubDecision,
  type ProductHubDecisionRole,
  type ProductHubRequirement,
} from '../constants/product-hub.constants';
import {
  ProductHubCriteriaSet,
  ProductHubCriterion,
  ProductHubDecisionRow,
  ProductHubExpertiseTag,
  ProductHubMatrixCell,
  ProductHubMatrixVersion,
  ProductHubPersonExpertise,
  ProductHubPiece,
  ProductHubPieceExpertise,
  ProductHubSettings,
  ProductHubSettingsAudit,
  ProductHubType,
} from '../entity';
import { ProductHubAccessService } from './product-hub-access.service';
import {
  HubAgentRuleError,
  hubAgentSettings,
  patchHubAgentSettings,
  runCapUsd,
} from '../generator/generator.rules';
import {
  assertKey,
  cleanAreas,
  cleanCriteria,
  cleanHolder,
  cleanMatrix,
  cleanReminderDays,
  cleanText,
  ProductHubRuleError,
  sameCriteria,
  sameHolder,
  sameMatrix,
  type CleanHolder,
  type CriterionInput,
  type HolderInput,
  type MatrixCellInput,
  type StoredCell,
} from './product-hub-settings.rules';
import {
  HUB_MODEL_DEFAULTS,
  HUB_MODEL_ROLES,
  type HubModelChoice,
  HubModelRuleError,
  HubModelsService,
  hubModels,
  patchHubModels,
  storedHubModels,
} from '../hub-models';

/** Serialises every Settings write (low volume; versions must not race). */
export const SETTINGS_LOCK_KEY = 1994520001;
/** 12-15: the most people told when an Opportunity goes to build. */
export const BUILD_WATCHERS_MAX = 10;
/** 12-15 (HP11): product owners who decide manual Opportunities. */
export const DECISION_OWNERS_MAX = 10;

export interface PersonRef {
  userId: number;
  name: string | null;
}

export interface HolderView {
  kind: 'role' | 'person';
  role: ProductHubDecisionRole | null;
  person: PersonRef | null;
}

/**
 * Product Hub Settings (chunk 01): pieces, versioned criteria, types and the versioned matrix,
 * expertise, decisions. Every edit runs in one transaction under one advisory lock and writes an
 * audit row; criteria and matrix edits insert a new version and never change an old one
 * (plan.md HP5). The rules themselves are in product-hub-settings.rules.ts.
 */
@Injectable()
export class ProductHubSettingsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly access: ProductHubAccessService,
    /** 12-17: Settings › Models (absent in older specs: the section shows today's models). */
    @Optional() private readonly hubModels?: HubModelsService,
  ) {}

  // ------------------------------------------------------------------------------------- reads

  /** Everything the Settings screens show, in one call. */
  async getAll(userId: number) {
    const m = this.dataSource.manager;
    const [
      settings,
      decisions,
      tags,
      people,
      pieces,
      pieceExpertise,
      types,
      sets,
      matrix,
      canEdit,
    ] = await Promise.all([
      this.settingsRow(m),
      m.getRepository(ProductHubDecisionRow).find(),
      m
        .getRepository(ProductHubExpertiseTag)
        .find({ order: { position: 'ASC' } }),
      m
        .getRepository(ProductHubPersonExpertise)
        .find({ order: { position: 'ASC' } }),
      m.getRepository(ProductHubPiece).find({ order: { position: 'ASC' } }),
      m
        .getRepository(ProductHubPieceExpertise)
        .find({ order: { position: 'ASC' } }),
      m.getRepository(ProductHubType).find({ order: { position: 'ASC' } }),
      m
        .getRepository(ProductHubCriteriaSet)
        .find({ where: { isCurrent: true } }),
      this.currentMatrix(m),
      this.access.canEdit(userId),
    ]);
    const criteria = sets.length
      ? await m.getRepository(ProductHubCriterion).find({
          where: { criteriaSetId: In(sets.map((s) => s.id)) },
          order: { position: 'ASC' },
        })
      : [];
    const names = await this.names(m, [
      settings.productOwnerUserId,
      settings.updatedBy,
      ...(settings.buildWatcherUserIds ?? []),
      ...(settings.decisionOwnerUserIds ?? []),
      ...decisions.flatMap((d) => [
        d.holderUserId,
        d.backupUserId,
        d.updatedBy,
      ]),
      ...people.map((p) => p.userId),
      ...sets.map((s) => s.createdBy),
      matrix?.version.createdBy,
    ]);
    const person = (id?: number | null): PersonRef | null =>
      id ? { userId: id, name: names.get(id) ?? null } : null;
    const cells = matrix?.cells ?? [];

    return {
      canEdit,
      general: {
        productOwner: person(settings.productOwnerUserId),
        ownerAssignsLeaders: settings.ownerAssignsLeaders,
        reminderWorkingDays: settings.reminderWorkingDays,
        composerAgent: !!settings.composerAgent,
        composerReportsBugs: !!settings.composerReportsBugs,
        researchWebSearch: settings.researchWebSearch !== false,
        /** 12-15: told when an Opportunity is sent to Builder. */
        buildWatchers: (settings.buildWatcherUserIds ?? []).map((id) =>
          person(id),
        ),
        /**
         * 12-15 (HP11): who decides manual Opportunities. Empty in the row: the product owner
         * alone, which is what this list shows then.
         */
        decisionOwners: (settings.decisionOwnerUserIds?.length
          ? settings.decisionOwnerUserIds
          : settings.productOwnerUserId
            ? [settings.productOwnerUserId]
            : []
        ).map((id) => person(id)),
        updatedAt: settings.updatedAt,
        updatedBy: person(settings.updatedBy),
      },
      /** Chunk 13g: Settings › Hub agent (the weekly generator), defaults filled in. */
      hubAgent: this.hubAgentView(settings),
      /** 12-17: Settings › Models, each role's model with today's defaults and the choices. */
      models: await this.modelsView(settings),
      decisions: PRODUCT_HUB_DECISIONS.map((key) => {
        const row = decisions.find((d) => d.key === key);
        return {
          key,
          allowedRoles: PRODUCT_HUB_DECISION_ALLOWED_ROLES[key],
          holder: row ? this.holderView(row, 'holder', person) : null,
          backup: row ? this.holderView(row, 'backup', person) : null,
          effectiveHolder: row
            ? this.effectiveHolderView(key, row, settings, person)
            : null,
          updatedAt: row?.updatedAt ?? null,
          updatedBy: person(row?.updatedBy),
        };
      }),
      expertise: tags.map((tag) => ({
        id: tag.id,
        key: tag.key,
        name: tag.name,
        position: tag.position,
        archived: !!tag.archivedAt,
        people: people
          .filter((p) => p.tagId === tag.id)
          .map((p, index) => ({
            ...person(p.userId)!,
            areas: p.areas ?? [],
            position: index,
            isDefault: index === 0,
          })),
      })),
      pieces: pieces.map((piece) => {
        const set = sets.find((s) => s.pieceId === piece.id);
        const items = criteria.filter((c) => c.criteriaSetId === set?.id);
        return {
          id: piece.id,
          key: piece.key,
          name: piece.name,
          position: piece.position,
          agent: piece.agent,
          ideaOwnerAnswers: piece.ideaOwnerAnswers,
          archived: !!piece.archivedAt,
          defaultExpertiseTagIds: pieceExpertise
            .filter((e) => e.pieceId === piece.id)
            .map((e) => e.tagId),
          criteria: {
            version: set?.version ?? null,
            editedAt: set?.createdAt ?? null,
            editedBy: person(set?.createdBy),
            count: items.length,
            items: items.map((c) => this.criterionView(c)),
          },
          usedByTypes: cells
            .filter((c) => c.pieceId === piece.id)
            .map((c) => ({ typeId: c.typeId, requirement: c.requirement })),
        };
      }),
      types: types.map((t) => ({
        id: t.id,
        key: t.key,
        name: t.name,
        position: t.position,
        archived: !!t.archivedAt,
      })),
      matrix: matrix
        ? {
            version: matrix.version.version,
            editedAt: matrix.version.createdAt,
            editedBy: person(matrix.version.createdBy),
            cells: this.fullGrid(types, pieces, cells),
          }
        : null,
    };
  }

  /**
   * The people Settings can name: platform-tier admins, the only people who can reach the Hub
   * (the same rule `isEligiblePerson` checks on every write). Id and name only, sorted by name.
   * One small indexed query, run only on this toggle-gated route.
   */
  async peopleOptions(): Promise<(PersonRef & { email?: string })[]> {
    const rows: Array<{ id: number; name: string | null }> =
      await this.dataSource.manager.query(
        `SELECT DISTINCT u."id", u."name"
           FROM "users" u
           JOIN "user_groups" ug ON ug."userId" = u."id"
           JOIN "groups" g ON g."id" = ug."groupId"
          WHERE g."name" = ANY($1::varchar[])`,
        [PLATFORM_TIER_ROLES],
      );
    // 12-24: an account with no name is told apart by its email; nobody else's email is sent.
    const nameless = rows
      .filter((r) => !(r.name ?? '').trim())
      .map((r) => Number(r.id));
    const emails = await this.emailsOf(nameless).catch(
      () => new Map<number, string | null>(),
    );
    return (
      rows
        .map((r) => {
          const email = emails.get(Number(r.id));
          return {
            userId: Number(r.id),
            name: (r.name ?? '').trim() || null,
            ...(email ? { email } : {}),
          };
        })
        // Named people by name; anyone without a name last, by id.
        .sort((a, b) =>
          a.name && b.name
            ? a.name.localeCompare(b.name)
            : a.name
              ? -1
              : b.name
                ? 1
                : a.userId - b.userId,
        )
    );
  }

  /**
   * 12-14: the sign-in emails of these people, only to tell apart two who share a name (the leader
   * picker). Never sent for anyone else.
   */
  async emailsOf(userIds: number[]): Promise<Map<number, string | null>> {
    if (!userIds.length) return new Map();
    const rows: Array<{ id: number; email: string | null }> =
      await this.dataSource.manager.query(
        `SELECT u."id", u."email" FROM "users" u WHERE u."id" = ANY($1::int[])`,
        [userIds],
      );
    return new Map(rows.map((r) => [Number(r.id), r.email ?? null]));
  }

  /** Every criteria version of a piece, newest first (no items). */
  async criteriaVersions(pieceId: string) {
    const m = this.dataSource.manager;
    await this.pieceOr404(m, pieceId);
    const sets = await m.getRepository(ProductHubCriteriaSet).find({
      where: { pieceId },
      order: { version: 'DESC' },
    });
    const names = await this.names(
      m,
      sets.map((s) => s.createdBy),
    );
    return sets.map((s) => ({
      version: s.version,
      isCurrent: s.isCurrent,
      editedAt: s.createdAt,
      editedBy: s.createdBy
        ? { userId: s.createdBy, name: names.get(s.createdBy) ?? null }
        : null,
    }));
  }

  /** One criteria version of a piece, as it was saved. */
  async criteriaVersion(pieceId: string, version: number) {
    const m = this.dataSource.manager;
    await this.pieceOr404(m, pieceId);
    const set = await m
      .getRepository(ProductHubCriteriaSet)
      .findOne({ where: { pieceId, version } });
    if (!set) throw new NotFoundException('That version does not exist.');
    const items = await m.getRepository(ProductHubCriterion).find({
      where: { criteriaSetId: set.id },
      order: { position: 'ASC' },
    });
    return {
      version: set.version,
      isCurrent: set.isCurrent,
      editedAt: set.createdAt,
      editedBy: set.createdBy ?? null,
      items: items.map((c) => this.criterionView(c)),
    };
  }

  /** One matrix version, as saved (stored cells only; missing = not used). */
  async matrixVersion(version: number) {
    const m = this.dataSource.manager;
    const row = await m
      .getRepository(ProductHubMatrixVersion)
      .findOne({ where: { version } });
    if (!row) throw new NotFoundException('That version does not exist.');
    const cells = await m
      .getRepository(ProductHubMatrixCell)
      .find({ where: { matrixVersionId: row.id } });
    return {
      version: row.version,
      isCurrent: row.isCurrent,
      editedAt: row.createdAt,
      editedBy: row.createdBy ?? null,
      cells: cells.map((c) => ({
        typeId: c.typeId,
        pieceId: c.pieceId,
        requirement: c.requirement,
      })),
    };
  }

  async audit(limit = 50) {
    const take = Math.min(Math.max(Math.trunc(limit) || 50, 1), 200);
    const m = this.dataSource.manager;
    const rows = await m.getRepository(ProductHubSettingsAudit).find({
      order: { createdAt: 'DESC' },
      take,
    });
    const names = await this.names(
      m,
      rows.map((r) => r.actorUserId),
    );
    return rows.map((r) => ({
      id: r.id,
      area: r.area,
      action: r.action,
      targetId: r.targetId ?? null,
      version: r.version ?? null,
      detail: r.detail,
      actor: { userId: r.actorUserId, name: names.get(r.actorUserId) ?? null },
      at: r.createdAt,
    }));
  }

  /**
   * Who holds a decision right now: the row's holder, except `assign_leader`, which the
   * "product owner assigns leaders" switch moves to the product owner. Later chunks route with
   * this; nothing else should read the row's holder directly.
   */
  effectiveHolder(
    key: ProductHubDecision,
    row: Pick<
      ProductHubDecisionRow,
      'holderKind' | 'holderRole' | 'holderUserId'
    >,
    settings: Pick<ProductHubSettings, 'ownerAssignsLeaders'>,
  ): CleanHolder {
    if (key === 'assign_leader' && settings.ownerAssignsLeaders) {
      return { kind: 'role', role: 'product_owner', userId: null };
    }
    return {
      kind: row.holderKind,
      role: row.holderRole ?? null,
      userId: row.holderUserId ?? null,
    };
  }

  // ------------------------------------------------------------------------------------ writes

  async updateGeneral(
    patch: {
      productOwnerUserId?: number | null;
      ownerAssignsLeaders?: boolean;
      reminderWorkingDays?: number;
      composerAgent?: boolean;
      composerReportsBugs?: boolean;
      researchWebSearch?: boolean;
      buildWatcherUserIds?: number[];
      decisionOwnerUserIds?: number[];
    },
    actor: number,
  ) {
    return this.write(actor, async (m, audit) => {
      const row = await this.settingsRow(m);
      const before = this.generalSnapshot(row);
      if (patch.productOwnerUserId !== undefined) {
        if (patch.productOwnerUserId !== null) {
          await this.assertPerson(patch.productOwnerUserId, 'product owner');
        }
        row.productOwnerUserId = patch.productOwnerUserId;
      }
      if (patch.ownerAssignsLeaders !== undefined) {
        row.ownerAssignsLeaders = !!patch.ownerAssignsLeaders;
      }
      if (patch.reminderWorkingDays !== undefined) {
        row.reminderWorkingDays = cleanReminderDays(patch.reminderWorkingDays);
      }
      if (patch.composerAgent !== undefined) {
        row.composerAgent = !!patch.composerAgent;
      }
      if (patch.composerReportsBugs !== undefined) {
        row.composerReportsBugs = !!patch.composerReportsBugs;
      }
      if (patch.researchWebSearch !== undefined) {
        row.researchWebSearch = !!patch.researchWebSearch;
      }
      if (patch.buildWatcherUserIds !== undefined) {
        const ids = [
          ...new Set(
            (Array.isArray(patch.buildWatcherUserIds)
              ? patch.buildWatcherUserIds
              : []
            )
              .map(Number)
              .filter((n) => Number.isInteger(n) && n > 0),
          ),
        ];
        if (ids.length > BUILD_WATCHERS_MAX) {
          throw new BadRequestException(
            `Pick at most ${BUILD_WATCHERS_MAX} people to tell.`,
          );
        }
        for (const id of ids) await this.assertPerson(id, 'person to tell');
        row.buildWatcherUserIds = ids;
      }
      if (patch.decisionOwnerUserIds !== undefined) {
        const ids = [
          ...new Set(
            (Array.isArray(patch.decisionOwnerUserIds)
              ? patch.decisionOwnerUserIds
              : []
            )
              .map(Number)
              .filter((n) => Number.isInteger(n) && n > 0),
          ),
        ];
        if (!ids.length) {
          throw new BadRequestException('Keep at least one product owner.');
        }
        if (ids.length > DECISION_OWNERS_MAX) {
          throw new BadRequestException(
            `Pick at most ${DECISION_OWNERS_MAX} product owners.`,
          );
        }
        for (const id of ids) await this.assertPerson(id, 'product owner');
        row.decisionOwnerUserIds = ids;
      }
      const after = this.generalSnapshot(row);
      if (JSON.stringify(before) === JSON.stringify(after)) return;
      row.updatedBy = actor;
      await m.getRepository(ProductHubSettings).save(row);
      await audit('general', 'update', null, null, { before, after });
    });
  }

  /**
   * Chunk 13g: Settings › Hub agent. Audited under `general` (action `hub_agent`), so the audit
   * table's area CHECK stays as it is.
   */
  async updateHubAgent(patch: Record<string, unknown>, actor: number) {
    return this.write(actor, async (m, audit) => {
      const row = await this.settingsRow(m);
      const before = hubAgentSettings(row.hubAgent);
      let after;
      try {
        after = patchHubAgentSettings(before, patch);
      } catch (e) {
        if (e instanceof HubAgentRuleError)
          throw new BadRequestException(e.message);
        throw e;
      }
      if (JSON.stringify(before) !== JSON.stringify(after)) {
        row.hubAgent = after as unknown as Record<string, unknown>;
        row.updatedBy = actor;
        await m.getRepository(ProductHubSettings).save(row);
        await audit('general', 'hub_agent', null, null, { before, after });
      }
      return this.hubAgentView(row);
    });
  }

  /**
   * 12-17: Settings › Models. Each pick must be on the Language Models list the section offers;
   * the critic must differ from the drafter. Audited under `general` (action `models`), so the
   * audit table's area CHECK stays as it is.
   */
  async updateModels(patch: Record<string, unknown>, actor: number) {
    const choices = new Set((await this.modelChoices()).map((c) => c.model));
    return this.write(actor, async (m, audit) => {
      const row = await this.settingsRow(m);
      const before = storedHubModels(row.models);
      let after;
      try {
        after = patchHubModels(before, patch, choices);
      } catch (e) {
        if (e instanceof HubModelRuleError)
          throw new BadRequestException(e.message);
        throw e;
      }
      if (JSON.stringify(before) !== JSON.stringify(after)) {
        row.models = after as unknown as Record<string, unknown>;
        row.updatedBy = actor;
        await m.getRepository(ProductHubSettings).save(row);
        await audit('general', 'models', null, null, { before, after });
      }
      return this.modelsView(row);
    });
  }

  private async modelChoices(): Promise<HubModelChoice[]> {
    if (!this.hubModels) return [];
    return this.hubModels.choices().catch(() => []);
  }

  private async modelsView(row: ProductHubSettings) {
    const stored = storedHubModels(row.models);
    return {
      ...hubModels(row.models),
      /** Which roles someone picked (the rest read today's defaults). */
      picked: HUB_MODEL_ROLES.filter((r) => stored[r] !== undefined),
      defaults: HUB_MODEL_DEFAULTS,
      choices: await this.modelChoices(),
    };
  }

  private hubAgentView(row: ProductHubSettings) {
    const s = hubAgentSettings(row.hubAgent);
    return { ...s, runCapUsd: runCapUsd(s) };
  }

  async updateDecision(
    key: string,
    input: { holder: HolderInput; backup?: HolderInput | null },
    actor: number,
  ) {
    if (!PRODUCT_HUB_DECISIONS.includes(key as ProductHubDecision)) {
      throw new NotFoundException('That decision does not exist.');
    }
    const decision = key as ProductHubDecision;
    const holder = this.rule(() =>
      cleanHolder(decision, input.holder, 'holder'),
    );
    const backup = input.backup
      ? this.rule(() => cleanHolder(decision, input.backup!, 'backup'))
      : null;
    if (backup && sameHolder(holder, backup)) {
      throw new BadRequestException(
        'The backup must be someone other than the holder.',
      );
    }
    for (const h of [holder, backup]) {
      if (h?.kind === 'person') await this.assertPerson(h.userId!, 'person');
    }
    return this.write(actor, async (m, audit) => {
      const repo = m.getRepository(ProductHubDecisionRow);
      const row =
        (await repo.findOne({ where: { key: decision } })) ??
        repo.create({ key: decision });
      const before = {
        holder: this.rowHolder(row, 'holder'),
        backup: this.rowHolder(row, 'backup'),
      };
      // 12-23: the row alone says who picks a leader. The old switch that overruled it has no
      // control any more, so setting the row turns it off.
      if (decision === 'assign_leader') {
        const settings = await this.settingsRow(m);
        if (settings.ownerAssignsLeaders) {
          const was = this.generalSnapshot(settings);
          settings.ownerAssignsLeaders = false;
          settings.updatedBy = actor;
          await m.getRepository(ProductHubSettings).save(settings);
          await audit('general', 'update', null, null, {
            before: was,
            after: this.generalSnapshot(settings),
          });
        }
      }
      if (
        sameHolder(before.holder, holder) &&
        sameHolder(before.backup, backup)
      ) {
        return;
      }
      row.holderKind = holder.kind;
      row.holderRole = holder.role;
      row.holderUserId = holder.userId;
      row.backupKind = backup?.kind ?? null;
      row.backupRole = backup?.role ?? null;
      row.backupUserId = backup?.userId ?? null;
      row.updatedBy = actor;
      await repo.save(row);
      await audit('decision', 'update', decision, null, {
        before,
        after: { holder, backup },
      });
    });
  }

  async createTag(input: { key: string; name: string }, actor: number) {
    const key = this.rule(() => assertKey(input.key, 'expertise'));
    const name = this.rule(() =>
      cleanText(input.name, 'The name', PRODUCT_HUB_LIMITS.NAME_MAX),
    );
    return this.write(actor, async (m, audit) => {
      const repo = m.getRepository(ProductHubExpertiseTag);
      if (await repo.findOne({ where: { key } })) {
        throw new ConflictException(
          'An expertise with that key already exists.',
        );
      }
      const position = await repo.count();
      const tag = await repo.save(
        repo.create({
          key,
          name,
          position,
          createdBy: actor,
          updatedBy: actor,
        }),
      );
      await audit('expertise', 'create', tag.id, null, { key, name });
      return { id: tag.id };
    });
  }

  async updateTag(
    id: string,
    patch: { name?: string; position?: number; archived?: boolean },
    actor: number,
  ) {
    return this.write(actor, async (m, audit) => {
      const repo = m.getRepository(ProductHubExpertiseTag);
      const tag = await repo.findOne({ where: { id } });
      if (!tag) throw new NotFoundException('That expertise does not exist.');
      const before = {
        name: tag.name,
        position: tag.position,
        archived: !!tag.archivedAt,
      };
      if (patch.name !== undefined) {
        tag.name = this.rule(() =>
          cleanText(patch.name, 'The name', PRODUCT_HUB_LIMITS.NAME_MAX),
        );
      }
      if (patch.position !== undefined)
        tag.position = this.position(patch.position);
      if (patch.archived !== undefined) {
        tag.archivedAt = patch.archived ? (tag.archivedAt ?? new Date()) : null;
      }
      const after = {
        name: tag.name,
        position: tag.position,
        archived: !!tag.archivedAt,
      };
      if (JSON.stringify(before) === JSON.stringify(after)) return;
      tag.updatedBy = actor;
      await repo.save(tag);
      await audit('expertise', 'update', id, null, { before, after });
    });
  }

  /** Replaces the tag's people, in order: the first one is the tag's default. */
  async setTagPeople(
    tagId: string,
    people: Array<{ userId: number; areas?: string[] }>,
    actor: number,
  ) {
    if (!Array.isArray(people)) {
      throw new BadRequestException('Send the list of people.');
    }
    const clean = people.map((p) => ({
      userId: Number(p.userId),
      areas: this.rule(() => cleanAreas(p.areas)),
    }));
    const ids = clean.map((p) => p.userId);
    if (ids.some((id) => !Number.isInteger(id) || id <= 0)) {
      throw new BadRequestException('Choose each person from the list.');
    }
    if (new Set(ids).size !== ids.length) {
      throw new BadRequestException('A person appears twice.');
    }
    for (const id of ids) await this.assertPerson(id, 'person');
    return this.write(actor, async (m, audit) => {
      const tag = await m
        .getRepository(ProductHubExpertiseTag)
        .findOne({ where: { id: tagId } });
      if (!tag) throw new NotFoundException('That expertise does not exist.');
      const repo = m.getRepository(ProductHubPersonExpertise);
      const existing = await repo.find({
        where: { tagId },
        order: { position: 'ASC' },
      });
      const before = existing.map((p) => ({
        userId: p.userId,
        areas: p.areas ?? [],
      }));
      if (JSON.stringify(before) === JSON.stringify(clean)) return;
      if (existing.length) await repo.delete({ tagId });
      if (clean.length) {
        await repo.insert(
          clean.map((p, position) => ({
            tagId,
            userId: p.userId,
            areas: p.areas,
            position,
            createdBy: actor,
          })),
        );
      }
      await audit('people', 'set', tagId, null, { before, after: clean });
    });
  }

  async createPiece(
    input: {
      key: string;
      name: string;
      agent: ProductHubAgent;
      ideaOwnerAnswers?: boolean;
      defaultExpertiseTagIds?: string[];
      criteria: CriterionInput[];
    },
    actor: number,
  ) {
    const key = this.rule(() => assertKey(input.key, 'piece'));
    const name = this.rule(() =>
      cleanText(input.name, 'The name', PRODUCT_HUB_LIMITS.NAME_MAX),
    );
    const agent = this.agent(input.agent);
    return this.write(actor, async (m, audit) => {
      const repo = m.getRepository(ProductHubPiece);
      if (await repo.findOne({ where: { key } })) {
        throw new ConflictException('A piece with that key already exists.');
      }
      const tags = await this.tagSets(m);
      const criteria = this.rule(() =>
        cleanCriteria(input.criteria, tags.live),
      );
      const expertise = this.expertiseIds(
        input.defaultExpertiseTagIds,
        tags.live,
      );
      const position = await repo.count();
      const piece = await repo.save(
        repo.create({
          key,
          name,
          agent,
          position,
          ideaOwnerAnswers: !!input.ideaOwnerAnswers,
          createdBy: actor,
          updatedBy: actor,
        }),
      );
      await this.writeExpertise(m, piece.id, expertise);
      await this.insertCriteriaVersion(m, piece.id, 1, criteria, actor);
      await audit('piece', 'create', piece.id, null, {
        key,
        name,
        agent,
        defaultExpertiseTagIds: expertise,
      });
      await audit('criteria', 'create_version', piece.id, 1, {
        count: criteria.length,
      });
      return { id: piece.id, criteriaVersion: 1 };
    });
  }

  async updatePiece(
    id: string,
    patch: {
      name?: string;
      agent?: ProductHubAgent;
      ideaOwnerAnswers?: boolean;
      position?: number;
      defaultExpertiseTagIds?: string[];
      archived?: boolean;
    },
    actor: number,
  ) {
    return this.write(actor, async (m, audit) => {
      const repo = m.getRepository(ProductHubPiece);
      const piece = await this.pieceOr404(m, id);
      const currentExpertise = (
        await m
          .getRepository(ProductHubPieceExpertise)
          .find({ where: { pieceId: id }, order: { position: 'ASC' } })
      ).map((e) => e.tagId);
      const before = {
        ...this.pieceSnapshot(piece),
        defaultExpertiseTagIds: currentExpertise,
      };
      if (patch.name !== undefined) {
        piece.name = this.rule(() =>
          cleanText(patch.name, 'The name', PRODUCT_HUB_LIMITS.NAME_MAX),
        );
      }
      if (patch.agent !== undefined) piece.agent = this.agent(patch.agent);
      if (patch.ideaOwnerAnswers !== undefined) {
        piece.ideaOwnerAnswers = !!patch.ideaOwnerAnswers;
      }
      if (patch.position !== undefined)
        piece.position = this.position(patch.position);
      if (patch.archived === true && !piece.archivedAt) {
        const matrix = await this.currentMatrix(m);
        const users = (matrix?.cells ?? []).filter((c) => c.pieceId === id);
        if (users.length) {
          throw new BadRequestException(
            `${piece.name} is still used by ${users.length} type${users.length === 1 ? '' : 's'}. Set it to "Not used" in Types first.`,
          );
        }
        piece.archivedAt = new Date();
      } else if (patch.archived === false) {
        piece.archivedAt = null;
      }
      let expertise = currentExpertise;
      if (patch.defaultExpertiseTagIds !== undefined) {
        const tags = await this.tagSets(m);
        expertise = this.expertiseIds(patch.defaultExpertiseTagIds, tags.live);
      }
      const after = {
        ...this.pieceSnapshot(piece),
        defaultExpertiseTagIds: expertise,
      };
      if (JSON.stringify(before) === JSON.stringify(after)) return;
      piece.updatedBy = actor;
      await repo.save(piece);
      if (JSON.stringify(expertise) !== JSON.stringify(currentExpertise)) {
        await m.getRepository(ProductHubPieceExpertise).delete({ pieceId: id });
        await this.writeExpertise(m, id, expertise);
      }
      await audit('piece', 'update', id, null, { before, after });
    });
  }

  /**
   * Deletes a piece that was never used: no matrix version (current or past) has ever needed it.
   * A piece in use can only be archived, so old versions stay readable.
   */
  async deletePiece(id: string, actor: number) {
    return this.write(actor, async (m, audit) => {
      const piece = await this.pieceOr404(m, id);
      const uses = await m
        .getRepository(ProductHubMatrixCell)
        .count({ where: { pieceId: id } });
      if (uses > 0) {
        throw new BadRequestException(
          `${piece.name} has been used by a type, so it can't be deleted. Archive it instead.`,
        );
      }
      await m.getRepository(ProductHubPiece).delete({ id });
      await audit('piece', 'delete', id, null, {
        key: piece.key,
        name: piece.name,
      });
    });
  }

  /**
   * Saves a piece's criteria as a new version. `baseVersion` is the version the editor started
   * from: if someone saved a newer one meanwhile, nothing is written and the caller is told.
   * Saving an unchanged list makes no version.
   */
  async saveCriteria(
    pieceId: string,
    input: { baseVersion: number; criteria: CriterionInput[] },
    actor: number,
  ) {
    return this.write(actor, async (m, audit) => {
      await this.pieceOr404(m, pieceId);
      const sets = m.getRepository(ProductHubCriteriaSet);
      const current = await sets.findOne({
        where: { pieceId, isCurrent: true },
      });
      const currentVersion = current?.version ?? 0;
      if (Number(input.baseVersion) !== currentVersion) {
        throw new ConflictException(
          `Someone saved version ${currentVersion} of these checks while you were editing. Reload to see it, then make your change again.`,
        );
      }
      const currentItems = current
        ? await m.getRepository(ProductHubCriterion).find({
            where: { criteriaSetId: current.id },
            order: { position: 'ASC' },
          })
        : [];
      const tags = await this.tagSets(m);
      const carried = new Set(
        currentItems
          .map((c) => c.expertiseTagId)
          .filter((t): t is string => !!t),
      );
      const next = this.rule(() =>
        cleanCriteria(input.criteria, tags.live, tags.known, carried),
      );
      if (current && sameCriteria(currentItems, next)) {
        return { version: currentVersion, created: false };
      }
      const version = currentVersion + 1;
      if (current) await sets.update({ id: current.id }, { isCurrent: false });
      await this.insertCriteriaVersion(m, pieceId, version, next, actor);
      await audit('criteria', 'create_version', pieceId, version, {
        from: currentVersion,
        added: next
          .filter((c) => !currentItems.some((o) => o.key === c.key))
          .map((c) => c.key),
        removed: currentItems
          .filter((o) => !next.some((c) => c.key === o.key))
          .map((c) => c.key),
      });
      return { version, created: true };
    });
  }

  /** Adds a type and, in the same step, a new matrix version that gives it its pieces. */
  async createType(
    input: {
      key: string;
      name: string;
      baseMatrixVersion: number;
      cells: Array<{ pieceId: string; requirement: ProductHubRequirement }>;
    },
    actor: number,
  ) {
    const key = this.rule(() => assertKey(input.key, 'type'));
    const name = this.rule(() =>
      cleanText(input.name, 'The name', PRODUCT_HUB_LIMITS.NAME_MAX),
    );
    return this.write(actor, async (m, audit) => {
      const repo = m.getRepository(ProductHubType);
      if (await repo.findOne({ where: { key } })) {
        throw new ConflictException('A type with that key already exists.');
      }
      const matrix = await this.currentMatrix(m);
      this.assertBase(matrix?.version.version ?? 0, input.baseMatrixVersion);
      const position = await repo.count();
      const type = await repo.save(
        repo.create({
          key,
          name,
          position,
          createdBy: actor,
          updatedBy: actor,
        }),
      );
      const cells: MatrixCellInput[] = [
        ...(matrix?.cells ?? []),
        ...(input.cells ?? []).map((c) => ({ ...c, typeId: type.id })),
      ];
      const version = await this.saveMatrixVersion(m, cells, matrix, actor);
      await audit('type', 'create', type.id, version, { key, name });
      return { id: type.id, matrixVersion: version };
    });
  }

  async updateType(
    id: string,
    patch: { name?: string; position?: number; archived?: boolean },
    actor: number,
  ) {
    return this.write(actor, async (m, audit) => {
      const repo = m.getRepository(ProductHubType);
      const type = await repo.findOne({ where: { id } });
      if (!type) throw new NotFoundException('That type does not exist.');
      const before = {
        name: type.name,
        position: type.position,
        archived: !!type.archivedAt,
      };
      if (patch.name !== undefined) {
        type.name = this.rule(() =>
          cleanText(patch.name, 'The name', PRODUCT_HUB_LIMITS.NAME_MAX),
        );
      }
      if (patch.position !== undefined)
        type.position = this.position(patch.position);
      if (patch.archived === true) {
        type.archivedAt = type.archivedAt ?? new Date();
      } else if (patch.archived === false && type.archivedAt) {
        const matrix = await this.currentMatrix(m);
        const required = (matrix?.cells ?? []).some(
          (c) => c.typeId === id && c.requirement === 'required',
        );
        if (!required) {
          throw new BadRequestException(
            `${type.name} has no required piece in the current matrix. Give it one in Types before bringing it back.`,
          );
        }
        type.archivedAt = null;
      }
      const after = {
        name: type.name,
        position: type.position,
        archived: !!type.archivedAt,
      };
      if (JSON.stringify(before) === JSON.stringify(after)) return;
      type.updatedBy = actor;
      await repo.save(type);
      await audit('type', 'update', id, null, { before, after });
    });
  }

  /**
   * Saves the matrix as a new version. `cells` covers the types that aren't archived (a missing
   * cell is "Not used"); archived types keep their current cells. Unchanged = no version.
   */
  async saveMatrix(
    input: { baseVersion: number; cells: MatrixCellInput[] },
    actor: number,
  ) {
    return this.write(actor, async (m, audit) => {
      const matrix = await this.currentMatrix(m);
      const currentVersion = matrix?.version.version ?? 0;
      this.assertBase(currentVersion, input.baseVersion);
      const archivedTypes = new Set(
        (await m.getRepository(ProductHubType).find())
          .filter((t) => !!t.archivedAt)
          .map((t) => t.id),
      );
      const incoming = (input.cells ?? []).filter(
        (c) => !archivedTypes.has(c.typeId),
      );
      const carried = (matrix?.cells ?? []).filter((c) =>
        archivedTypes.has(c.typeId),
      );
      const version = await this.saveMatrixVersion(
        m,
        [...carried, ...incoming],
        matrix,
        actor,
      );
      if (version === currentVersion) return { version, created: false };
      await audit('matrix', 'create_version', null, version, {
        from: currentVersion,
      });
      return { version, created: true };
    });
  }

  // ----------------------------------------------------------------------------------- helpers

  /** Runs one edit: a transaction, the Settings lock, and an audit writer bound to the actor. */
  private async write<T>(
    actor: number,
    fn: (
      m: EntityManager,
      audit: (
        area: ProductHubAuditArea,
        action: string,
        targetId: string | null,
        version: number | null,
        detail: Record<string, unknown>,
      ) => Promise<void>,
    ) => Promise<T>,
  ): Promise<T> {
    await this.access.assertEdit(actor);
    return this.dataSource.transaction(async (m) => {
      await m.query('SELECT pg_advisory_xact_lock($1)', [SETTINGS_LOCK_KEY]);
      return fn(m, async (area, action, targetId, version, detail) => {
        const repo = m.getRepository(ProductHubSettingsAudit);
        await repo.save(
          repo.create({
            area,
            action,
            targetId,
            version,
            detail,
            actorUserId: actor,
          }),
        );
      });
    });
  }

  private rule<T>(fn: () => T): T {
    try {
      return fn();
    } catch (error) {
      if (error instanceof ProductHubRuleError) {
        throw new BadRequestException(error.message);
      }
      throw error;
    }
  }

  private assertBase(current: number, base: number) {
    if (Number(base) !== current) {
      throw new ConflictException(
        `Someone saved version ${current} of the types while you were editing. Reload to see it, then make your change again.`,
      );
    }
  }

  private async saveMatrixVersion(
    m: EntityManager,
    cells: MatrixCellInput[],
    current: { version: ProductHubMatrixVersion; cells: StoredCell[] } | null,
    actor: number,
  ): Promise<number> {
    const [types, pieces] = await Promise.all([
      m.getRepository(ProductHubType).find(),
      m.getRepository(ProductHubPiece).find(),
    ]);
    const stored = this.rule(() =>
      cleanMatrix(cells, {
        types: types.map((t) => ({
          id: t.id,
          name: t.name,
          archived: !!t.archivedAt,
        })),
        pieces: pieces.map((p) => ({
          id: p.id,
          name: p.name,
          archived: !!p.archivedAt,
        })),
      }),
    );
    if (current && sameMatrix(current.cells, stored)) {
      return current.version.version;
    }
    const versions = m.getRepository(ProductHubMatrixVersion);
    const version = (current?.version.version ?? 0) + 1;
    if (current)
      await versions.update({ id: current.version.id }, { isCurrent: false });
    const row = await versions.save(
      versions.create({ version, isCurrent: true, createdBy: actor }),
    );
    if (stored.length) {
      await m
        .getRepository(ProductHubMatrixCell)
        .insert(stored.map((c) => ({ ...c, matrixVersionId: row.id })));
    }
    return version;
  }

  private async insertCriteriaVersion(
    m: EntityManager,
    pieceId: string,
    version: number,
    criteria: ReturnType<typeof cleanCriteria>,
    actor: number,
  ) {
    // Past the highest number, not the current one: the Hub agent's own checks number here too.
    const last = await m
      .getRepository(ProductHubCriteriaSet)
      .findOne({ where: { pieceId }, order: { version: 'DESC' } });
    version = Math.max(version, (last?.version ?? 0) + 1);
    const set = await m.getRepository(ProductHubCriteriaSet).save(
      m.getRepository(ProductHubCriteriaSet).create({
        pieceId,
        version,
        isCurrent: true,
        createdBy: actor,
      }),
    );
    await m
      .getRepository(ProductHubCriterion)
      .insert(criteria.map((c) => ({ ...c, criteriaSetId: set.id })));
  }

  private async currentMatrix(
    m: EntityManager,
  ): Promise<{ version: ProductHubMatrixVersion; cells: StoredCell[] } | null> {
    const version = await m
      .getRepository(ProductHubMatrixVersion)
      .findOne({ where: { isCurrent: true } });
    if (!version) return null;
    const cells = await m
      .getRepository(ProductHubMatrixCell)
      .find({ where: { matrixVersionId: version.id } });
    return {
      version,
      cells: cells.map((c) => ({
        typeId: c.typeId,
        pieceId: c.pieceId,
        requirement: c.requirement,
      })),
    };
  }

  private fullGrid(
    types: ProductHubType[],
    pieces: ProductHubPiece[],
    cells: StoredCell[],
  ) {
    return types.flatMap((t) =>
      pieces.map((p) => ({
        typeId: t.id,
        pieceId: p.id,
        requirement: (cells.find((c) => c.typeId === t.id && c.pieceId === p.id)
          ?.requirement ?? 'not_used') as ProductHubRequirement,
      })),
    );
  }

  private async settingsRow(m: EntityManager): Promise<ProductHubSettings> {
    const repo = m.getRepository(ProductHubSettings);
    const row = await repo.findOne({ where: { id: 1 } });
    if (row) return row;
    await repo.insert({ id: 1 }).catch(() => undefined);
    return repo.findOneOrFail({ where: { id: 1 } });
  }

  private async pieceOr404(m: EntityManager, id: string) {
    const piece = await m
      .getRepository(ProductHubPiece)
      .findOne({ where: { id } });
    if (!piece) throw new NotFoundException('That piece does not exist.');
    return piece;
  }

  private async tagSets(m: EntityManager) {
    const tags = await m.getRepository(ProductHubExpertiseTag).find();
    return {
      live: new Set(tags.filter((t) => !t.archivedAt).map((t) => t.id)),
      known: new Set(tags.map((t) => t.id)),
    };
  }

  private expertiseIds(ids: string[] | undefined, live: Set<string>): string[] {
    const out = [...new Set(ids ?? [])];
    if (out.some((id) => !live.has(id))) {
      throw new BadRequestException(
        "One of the chosen expertise tags doesn't exist or is archived.",
      );
    }
    return out;
  }

  private async writeExpertise(
    m: EntityManager,
    pieceId: string,
    tagIds: string[],
  ) {
    if (!tagIds.length) return;
    await m
      .getRepository(ProductHubPieceExpertise)
      .insert(tagIds.map((tagId, position) => ({ pieceId, tagId, position })));
  }

  private agent(value: unknown): ProductHubAgent {
    if (!PRODUCT_HUB_AGENTS.includes(value as ProductHubAgent)) {
      throw new BadRequestException(
        'Choose which agent interviews this piece.',
      );
    }
    return value as ProductHubAgent;
  }

  private position(value: unknown): number {
    const n = Number(value);
    if (!Number.isInteger(n) || n < 0 || n > 1000) {
      throw new BadRequestException('Position must be a whole number from 0.');
    }
    return n;
  }

  private async assertPerson(userId: number, what: string) {
    if (!(await this.access.isEligiblePerson(userId))) {
      throw new BadRequestException(
        `The ${what} must be an Ally admin who can open the Hub.`,
      );
    }
  }

  private async names(
    m: EntityManager,
    ids: Array<number | null | undefined>,
  ): Promise<Map<number, string>> {
    const unique = [...new Set(ids.filter((id): id is number => !!id))];
    if (!unique.length) return new Map();
    const rows: Array<{ id: number; name: string | null }> = await m.query(
      'SELECT "id", "name" FROM "users" WHERE "id" = ANY($1)',
      [unique],
    );
    return new Map(rows.map((r) => [Number(r.id), r.name ?? '']));
  }

  private rowHolder(
    row: Partial<ProductHubDecisionRow>,
    which: 'holder' | 'backup',
  ): CleanHolder | null {
    const kind = which === 'holder' ? row.holderKind : row.backupKind;
    if (!kind) return null;
    return which === 'holder'
      ? { kind, role: row.holderRole ?? null, userId: row.holderUserId ?? null }
      : {
          kind,
          role: row.backupRole ?? null,
          userId: row.backupUserId ?? null,
        };
  }

  private holderView(
    row: ProductHubDecisionRow,
    which: 'holder' | 'backup',
    person: (id?: number | null) => PersonRef | null,
  ): HolderView | null {
    const h = this.rowHolder(row, which);
    return h ? { kind: h.kind, role: h.role, person: person(h.userId) } : null;
  }

  private effectiveHolderView(
    key: ProductHubDecision,
    row: ProductHubDecisionRow,
    settings: ProductHubSettings,
    person: (id?: number | null) => PersonRef | null,
  ): HolderView {
    const h = this.effectiveHolder(key, row, settings);
    return { kind: h.kind, role: h.role, person: person(h.userId) };
  }

  private criterionView(c: ProductHubCriterion) {
    return {
      key: c.key,
      label: c.label,
      check: c.check,
      answeredBy: c.answeredBy,
      expertiseTagId: c.expertiseTagId ?? null,
      evidenceRule: c.evidenceRule,
      required: c.required,
      position: c.position,
    };
  }

  private generalSnapshot(row: ProductHubSettings) {
    return {
      productOwnerUserId: row.productOwnerUserId ?? null,
      ownerAssignsLeaders: row.ownerAssignsLeaders,
      reminderWorkingDays: row.reminderWorkingDays,
      composerAgent: !!row.composerAgent,
      composerReportsBugs: !!row.composerReportsBugs,
      researchWebSearch: row.researchWebSearch !== false,
      // Only when someone is set, so an audit row from before 12-15 reads the same.
      ...(row.buildWatcherUserIds?.length
        ? { buildWatcherUserIds: [...row.buildWatcherUserIds] }
        : {}),
      ...(row.decisionOwnerUserIds?.length
        ? { decisionOwnerUserIds: [...row.decisionOwnerUserIds] }
        : {}),
    };
  }

  private pieceSnapshot(p: ProductHubPiece) {
    return {
      name: p.name,
      agent: p.agent,
      ideaOwnerAnswers: p.ideaOwnerAnswers,
      position: p.position,
      archived: !!p.archivedAt,
    };
  }
}
