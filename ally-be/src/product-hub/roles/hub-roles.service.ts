import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { FeatureToggleService } from 'src/authorization/service/feature-toggle.service';
import { DataSource, EntityManager } from 'typeorm';
import { ProductHubAccessService } from '../service/product-hub-access.service';
import { SETTINGS_LOCK_KEY } from '../service/product-hub-settings.service';
import {
  HubJobs,
  type HubRole,
  type JobDef,
  type JobHolder,
  jobDefs,
  sameHolder,
} from './hub-roles.rules';
import { loadHubJobs, type Queryable } from './hub-roles.store';

const ROLE_NAME_MAX = 60;
/** People in a role, and roles and people on a job. */
const LIST_MAX = 20;
/** The Hub's own roles: a second one with the same name could not be told apart. */
const TAKEN = ['idea owner', 'opportunity leader', 'whoever answers for it'];

/** Who does a job instead, chosen when a role that did it alone goes or empties. */
export interface Takeover {
  job: string;
  holder: JobHolder;
}

type Audit = (
  action: string,
  targetId: string | null,
  detail: Record<string, unknown>,
) => Promise<void>;

/** Settings › People: roles, who is in them, and who does each job. */
@Injectable()
export class HubRolesService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly access: ProductHubAccessService,
    private readonly toggles: FeatureToggleService,
  ) {}

  /** Everything the page shows and picks from. */
  async view(userId: number) {
    await this.access.assertSettings(userId);
    const jobs = await loadHubJobs(this.db);
    const pieces = await this.pieces(this.db);
    const [settings] = await this.db.query(
      `SELECT "reminderWorkingDays" FROM "product_hub_settings" WHERE "id" = 1`,
    );
    const options = await this.access.people();
    const hub = new Set(
      await this.toggles.listEnabledHolderIds(FeatureToggleKey.PRODUCT_HUB),
    );
    const ids = [
      ...new Set([
        ...options.map((o) => o.id),
        ...jobs.roles.flatMap((r) => r.userIds),
        ...[...jobs.holders.values()]
          .flat()
          .flatMap((h) => (h.kind === 'person' ? [h.userId] : [])),
      ]),
    ];
    const rows: { id: number; name: string | null; email: string | null }[] =
      await this.db.query(
        `SELECT "id", "name", "email" FROM "users" WHERE "id" = ANY($1::int[])`,
        [ids],
      );
    const people = rows
      .map((r) => {
        const name = (r.name ?? '').trim() || null;
        return {
          userId: Number(r.id),
          name,
          /** Only an account with no name is told apart by its email. */
          ...(name ? {} : { email: r.email }),
          hubOn: hub.has(Number(r.id)),
          /** Someone still listed who the pickers no longer offer. */
          canPick: options.some((o) => o.id === Number(r.id)),
        };
      })
      .sort(
        (a, b) =>
          Number(!a.name) - Number(!b.name) ||
          (a.name ?? '').localeCompare(b.name ?? '') ||
          a.userId - b.userId,
      );
    return {
      canEdit: true,
      reminderWorkingDays: Number(settings?.reminderWorkingDays ?? 2),
      people,
      roles: jobs.roles.map((r) => ({
        id: r.id,
        name: r.name,
        userIds: r.userIds,
      })),
      jobs: jobDefs(pieces.map((p) => p.key)).map((d) => ({
        key: d.key,
        group: d.group,
        /** The piece an answering job is about. */
        piece: pieces.find((p) => d.key === `answers_${p.key}`)?.name ?? null,
        autos: d.autos,
        locked: d.locked ?? [],
        holders: jobs.holdersOf(d.key),
      })),
    };
  }

  async createRole(
    input: { name: string; userIds: number[]; jobs?: string[] },
    actor: number,
  ) {
    await this.write(actor, async (m, jobs, audit) => {
      const name = this.name(input.name, jobs);
      const userIds = await this.pickable(input.userIds, []);
      const defs = await this.defs(m);
      const wanted = [...new Set(input.jobs ?? [])].map((k) =>
        this.def(defs, k),
      );
      const [role]: { id: string }[] = await m.query(
        `INSERT INTO "product_hub_roles" ("name", "position")
         SELECT $1, COALESCE(MAX("position"), 0) + 1 FROM "product_hub_roles" RETURNING "id"`,
        [name],
      );
      await this.savePeople(m, role.id, userIds);
      for (const d of wanted)
        await this.saveHolders(m, d.key, [
          ...jobs.holdersOf(d.key),
          { kind: 'role', roleId: role.id },
        ]);
      await audit('role_create', role.id, {
        name,
        userIds,
        jobs: wanted.map((d) => d.key),
      });
    });
    return this.view(actor);
  }

  async updateRole(
    id: string,
    input: { name: string; userIds: number[]; takeovers?: Takeover[] },
    actor: number,
  ) {
    await this.write(actor, async (m, jobs, audit) => {
      const role = this.role(jobs, id);
      const name = this.name(input.name, jobs, id);
      const userIds = await this.pickable(input.userIds, role.userIds);
      if (!userIds.length) await this.notAsked(m, id);
      const next = new HubJobs(
        jobs.roles.map((r) => (r.id === id ? { ...r, name, userIds } : r)),
        jobs.holders,
      );
      await this.handOver(m, jobs, next, id, input.takeovers ?? [], false);
      await m.query(
        `UPDATE "product_hub_roles" SET "name" = $2, "updatedAt" = now() WHERE "id" = $1`,
        [id, name],
      );
      await m.query(
        `DELETE FROM "product_hub_role_people" WHERE "roleId" = $1`,
        [id],
      );
      await this.savePeople(m, id, userIds);
      await audit('role_update', id, {
        before: { name: role.name, userIds: role.userIds },
        after: { name, userIds },
        takeovers: input.takeovers ?? [],
      });
    });
    return this.view(actor);
  }

  async deleteRole(id: string, takeovers: Takeover[], actor: number) {
    await this.write(actor, async (m, jobs, audit) => {
      const role = this.role(jobs, id);
      const next = new HubJobs(
        jobs.roles.filter((r) => r.id !== id),
        new Map(
          [...jobs.holders].map(([job, hs]) => [
            job,
            hs.filter((h) => !(h.kind === 'role' && h.roleId === id)),
          ]),
        ),
      );
      await this.notAsked(m, id);
      await this.handOver(m, jobs, next, id, takeovers, true);
      await m.query(`DELETE FROM "product_hub_roles" WHERE "id" = $1`, [id]);
      await audit('role_delete', id, {
        name: role.name,
        userIds: role.userIds,
        takeovers,
      });
    });
    return this.view(actor);
  }

  async setJob(key: string, holders: JobHolder[], actor: number) {
    await this.write(actor, async (m, jobs, audit) => {
      const def = this.def(await this.defs(m), key);
      const before = jobs.holdersOf(key);
      const clean = await this.holders(def, holders, before, jobs);
      const next = new HubJobs(
        jobs.roles,
        new Map([...jobs.holders, [key, clean]]),
      );
      // An empty list would read as "not set up yet" and fall back, so it is refused by itself.
      if (!clean.length || !next.covered(key))
        throw new BadRequestException(
          clean.some((h) => h.kind === 'auto')
            ? 'Add someone else too: an opportunity may not have a leader yet.'
            : 'Someone has to do this. Add a person, or a role with people in it.',
        );
      await this.saveHolders(m, key, clean);
      await audit('job_update', key, { before, after: clean });
    });
    return this.view(actor);
  }

  // ── Rules ───────────────────────────────────────────────────────────────────

  /**
   * Every job this role did alone needs someone to take over before it goes or empties. Saves
   * those jobs, and (when it goes) every other job without it.
   */
  private async handOver(
    m: EntityManager,
    jobs: HubJobs,
    next: HubJobs,
    roleId: string,
    takeovers: Takeover[],
    gone: boolean,
  ) {
    const defs = await this.defs(m);
    for (const job of jobs.jobsOf(roleId)) {
      // The saved list: a piece's fallback must not hide that nobody is left.
      const holders = [...(next.holders.get(job) ?? [])];
      const left = holders.length > 0 && next.covered(job);
      if (!left && jobs.covered(job)) {
        const t = takeovers.find((x) => x.job === job);
        if (!t)
          throw new BadRequestException(
            'Nobody else does one of its jobs. Choose who takes over first.',
          );
        const def = this.def(defs, job);
        const [holder] = await this.holders(
          { ...def, locked: [] },
          [t.holder],
          [],
          next,
        );
        holders.push(holder);
        if (!new HubJobs(next.roles, new Map([[job, holders]])).covered(job))
          throw new BadRequestException(
            'Whoever takes over must have someone in it.',
          );
      } else if (!gone) continue;
      await this.saveHolders(m, job, holders);
    }
  }

  /** A check in use that names this role would be left with nobody to ask. */
  private async notAsked(m: EntityManager, roleId: string): Promise<void> {
    const rows: { label: string }[] = await m.query(
      `SELECT DISTINCT c."label" FROM "product_hub_criteria" c
         JOIN "product_hub_decision_rules" r ON r."isCurrent"
          AND (c."criteriaSetId" = r."notesSetId" OR EXISTS (
            SELECT 1 FROM jsonb_array_elements(r."manualSets") s
             WHERE s->>'criteriaSetId' = c."criteriaSetId"::text))
        WHERE c."askRoleId" = $1`,
      [roleId],
    );
    if (rows.length)
      throw new BadRequestException(
        `The check "${rows[0].label}" asks this role. Choose who answers it under Opportunities first.`,
      );
  }

  /** A job's list as it may be saved: allowed, known, each once, its fixed ones always there. */
  private async holders(
    def: JobDef,
    input: JobHolder[],
    before: readonly JobHolder[],
    jobs: HubJobs,
  ): Promise<JobHolder[]> {
    const out: JobHolder[] = [];
    for (const h of input) {
      const clean: JobHolder =
        h.kind === 'role'
          ? { kind: 'role', roleId: this.role(jobs, h.roleId).id }
          : h.kind === 'person'
            ? { kind: 'person', userId: Number(h.userId) }
            : { kind: 'auto', auto: h.auto };
      if (clean.kind === 'auto' && !def.autos.includes(clean.auto))
        throw new BadRequestException(
          "The Hub can't fill that in for this job.",
        );
      if (!out.some((x) => sameHolder(x, clean))) out.push(clean);
    }
    const named = (hs: readonly JobHolder[]) =>
      hs.flatMap((h) => (h.kind === 'person' ? [h.userId] : []));
    await this.pickable(named(out), named(before));
    const locked = (def.locked ?? []).map(
      (auto): JobHolder => ({
        kind: 'auto',
        auto,
      }),
    );
    const all = [
      ...locked.filter((l) => !out.some((x) => sameHolder(x, l))),
      ...out,
    ];
    if (all.length > LIST_MAX)
      throw new BadRequestException(`List at most ${LIST_MAX}.`);
    return all;
  }

  /** Each once. Someone already listed may stay; anyone new must be on the pickers' list. */
  private async pickable(
    input: number[],
    already: readonly number[],
  ): Promise<number[]> {
    const ids = [...new Set((input ?? []).map(Number))];
    if (ids.length > LIST_MAX)
      throw new BadRequestException(`List at most ${LIST_MAX} people.`);
    const fresh = ids.filter((id) => !already.includes(id));
    if (fresh.length) {
      const can = await this.access.peopleIds();
      if (fresh.some((id) => !can.has(id)))
        throw new BadRequestException(
          'Only platform admins with Roadmap Manage on can be added.',
        );
    }
    return ids;
  }

  private name(value: unknown, jobs: HubJobs, self?: string): string {
    const name = String(value ?? '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!name) throw new BadRequestException('Give the role a name.');
    if (name.length > ROLE_NAME_MAX)
      throw new BadRequestException(
        `Keep the name under ${ROLE_NAME_MAX} characters.`,
      );
    const low = name.toLowerCase();
    if (
      TAKEN.includes(low) ||
      jobs.roles.some((r) => r.id !== self && r.name.toLowerCase() === low)
    )
      throw new BadRequestException(`There is already a role called ${name}.`);
    return name;
  }

  private role(jobs: HubJobs, id: string): HubRole {
    const role = jobs.roles.find((r) => r.id === id);
    if (!role)
      throw new NotFoundException(
        'That role is gone. Reload the page to see the latest.',
      );
    return role;
  }

  private def(defs: JobDef[], key: string): JobDef {
    const def = defs.find((d) => d.key === key);
    if (!def) throw new NotFoundException('That job does not exist.');
    return def;
  }

  // ── Storage ─────────────────────────────────────────────────────────────────

  private pieces(q: Queryable): Promise<{ key: string; name: string }[]> {
    return q.query(
      `SELECT "key", "name" FROM "product_hub_pieces"
        WHERE "archivedAt" IS NULL ORDER BY "position"`,
    );
  }

  private async defs(m: EntityManager): Promise<JobDef[]> {
    return jobDefs((await this.pieces(m)).map((p) => p.key));
  }

  private async savePeople(m: EntityManager, roleId: string, ids: number[]) {
    for (const [position, userId] of ids.entries())
      await m.query(
        `INSERT INTO "product_hub_role_people" ("roleId", "userId", "position") VALUES ($1, $2, $3)`,
        [roleId, userId, position],
      );
  }

  private async saveHolders(
    m: EntityManager,
    job: string,
    holders: readonly JobHolder[],
  ) {
    await m.query(`DELETE FROM "product_hub_job_holders" WHERE "job" = $1`, [
      job,
    ]);
    for (const [position, h] of holders.entries())
      await m.query(
        `INSERT INTO "product_hub_job_holders" ("job", "position", "roleId", "userId", "auto")
         VALUES ($1, $2, $3, $4, $5)`,
        [
          job,
          position,
          h.kind === 'role' ? h.roleId : null,
          h.kind === 'person' ? h.userId : null,
          h.kind === 'auto' ? h.auto : null,
        ],
      );
  }

  /** One edit: under Settings' lock, audited, with the settings row's own columns kept in step. */
  private async write(
    actor: number,
    fn: (m: EntityManager, jobs: HubJobs, audit: Audit) => Promise<void>,
  ): Promise<void> {
    await this.access.assertSettings(actor);
    const hub = new Set(
      (
        await this.toggles.listEnabledHolderIds(FeatureToggleKey.PRODUCT_HUB)
      ).map(Number),
    );
    await this.db.transaction(async (m) => {
      await m.query('SELECT pg_advisory_xact_lock($1)', [SETTINGS_LOCK_KEY]);
      const before = await loadHubJobs(m);
      await fn(m, before, async (action, targetId, detail) => {
        await m.query(
          `INSERT INTO "product_hub_settings_audit"
             ("area", "action", "targetId", "detail", "actorUserId")
           VALUES ('people', $1, $2, $3::jsonb, $4)`,
          [
            action,
            targetId?.slice(0, 60) ?? null,
            JSON.stringify(detail),
            actor,
          ],
        );
      });
      // Read by everything that asks for the product owner or who decides opportunities.
      const after = await loadHubJobs(m);
      const kept = (j: HubJobs) =>
        j.ids('look_after_settings').some((id) => hub.has(id));
      if (kept(before) && !kept(after))
        throw new BadRequestException(
          'Someone who can open the Hub has to look after Settings.',
        );
      const owners = after.ids('decide_opportunity');
      if (!owners.length)
        throw new BadRequestException(
          'Someone has to accept or reject opportunities.',
        );
      await m.query(
        `UPDATE "product_hub_settings"
            SET "productOwnerUserId" = $1, "decisionOwnerUserIds" = $2::int[],
                "buildWatcherUserIds" = $3::int[], "updatedBy" = $4, "updatedAt" = now()
          WHERE "id" = 1`,
        [
          after.ids('own_agent_ideas')[0] ?? null,
          owners,
          after.ids('told_build'),
          actor,
        ],
      );
    });
  }
}
