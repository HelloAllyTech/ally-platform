import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import { Chatbot } from '../chatbot/entity/chatbot.entity';
import { ListDefinitionsService } from '../chatbot/lists/list-definitions.service';
import type { ListDefinitionView } from '../chatbot/lists/list-definitions.service';
import { ListFieldType } from '../chatbot/enum/list.enum';
import { relationTarget } from '../chatbot/lists/list-fields';
import type { ReadyMadeList } from '../chatbot/lists/ready-made-lists';
import { AssistantSentence } from '../chatbot/entity/assistant-sentence.entity';
import { officialParts, type OfficialPart } from './official-parts';
import type { ShelfPart, ShelfPartKind } from './part-format';
import { stripPart } from './strip-part';
import {
  isSafetyRule,
  sendsMessage,
  validatePart,
  type PartProblem,
} from './validate-part';
import {
  ShelfPartEntity,
  ShelfPartUseEntity,
  ShelfPartVersionEntity,
  ShelfSuggestionEntity,
} from './entity/shelf-part.entity';
import { shelfEnabled } from './shelf-switch';

/**
 * MESH5 §2a, §2d: the shelf's store. Seeds Ally's official parts from the templates, lists what a
 * builder may add (official and signed off, plus their account's own), saves a part from a bot
 * (stripped and validated), suggests one to Ally, and keeps versions and which bot took which.
 * Adding a part to a bot is `ShelfAddService`. Nothing here runs while `MESH_SHELF_ENABLED` is off.
 */

/** What a builder sees of a part: never the body of another account's part. */
export interface ShelfCard {
  id: string;
  scope: 'official' | 'account';
  kind: ShelfPartKind;
  title: string;
  description: string;
  languages: string[];
  version: number;
  /** "Ally official", "Clinician reviewed", "Your part"; and the date last tested. */
  labels: {
    official: boolean;
    clinicianReviewed: { name: string; at: string } | null;
    yours: boolean;
    testedAt: string | null;
  };
}

/** The part refs a builder can save, as the part list names them (`tables:<key>`…). */
export type SaveRef =
  | { kind: 'list'; key: string }
  | { kind: 'steps' }
  | { kind: 'rule'; key: string }
  | { kind: 'exact_answers' };

@Injectable()
export class ShelfService {
  constructor(
    private readonly dataSource: DataSource,
    @Optional() private readonly lists?: ListDefinitionsService,
  ) {}

  assertOn(): void {
    if (!shelfEnabled()) throw new NotFoundException();
  }

  private get parts() {
    return this.dataSource.getRepository(ShelfPartEntity);
  }
  private get versions() {
    return this.dataSource.getRepository(ShelfPartVersionEntity);
  }

  // ---- seed ------------------------------------------------------------------------------------

  /**
   * Adds the official parts the templates give that the shelf doesn't hold yet. Never changes a
   * part that's there: a new version of an official part is staff's (`newVersion`), so a template
   * edit never reaches builders by itself.
   */
  async seedOfficial(
    seed: OfficialPart[] = officialParts(),
  ): Promise<{ added: number }> {
    let added = 0;
    for (const o of seed) {
      const problems = validatePart(o.part, { by: 'ally' });
      if (problems.length) continue;
      await this.dataSource.transaction(async (m) => {
        const exists = await m.query(
          `SELECT 1 FROM shelf_parts WHERE scope = 'official' AND key = $1`,
          [o.key],
        );
        if (exists.length) return;
        const row = await m.getRepository(ShelfPartEntity).save({
          scope: 'official',
          ownerUserId: null,
          kind: o.part.body.kind,
          key: o.key,
          title: o.part.title,
          description: o.part.description,
          languages: o.part.languages,
          status: o.needsClinician ? 'awaiting_review' : 'published',
          needsClinician: o.needsClinician,
          source: { templates: o.from },
          currentVersion: 1,
        });
        await m.getRepository(ShelfPartVersionEntity).save({
          partId: row.id,
          version: 1,
          body: o.part,
          changes: null,
        });
        added += 1;
      });
    }
    return { added };
  }

  // ---- what a builder sees ---------------------------------------------------------------------

  /**
   * The shelf for one bot: official parts that are published (and signed off where needed), and
   * the account's own parts. Filtered to the kinds this bot can take and its languages.
   */
  async shelfFor(
    chatbot: Pick<Chatbot, 'id' | 'createdBy' | 'persona'>,
    {
      kinds,
      sessions = false,
    }: { kinds?: ShelfPartKind[]; sessions?: boolean } = {},
  ): Promise<ShelfCard[]> {
    const rows = await this.parts
      .createQueryBuilder('p')
      .where(
        `(p.scope = 'official' AND p.status = 'published'
           AND (NOT p.needs_clinician OR p.clinician_signed_at IS NOT NULL))
         OR (p.scope = 'account' AND p.owner_user_id = :owner AND p.status = 'published')`,
        { owner: chatbot.createdBy },
      )
      .orderBy('p.scope', 'DESC')
      .addOrderBy('p.title', 'ASC')
      .getMany();
    const languages = botLanguages(chatbot);
    const tested = await this.testedDates(rows.map((r) => r.id));
    return rows
      .filter((r) => !kinds || kinds.includes(r.kind))
      .filter((r) => r.kind !== 'steps' || sessions)
      .filter(
        (r) =>
          r.kind === 'helper' ||
          r.languages.some((l) => languages.includes(l.toLowerCase())),
      )
      .map((r) => cardOf(r, chatbot.createdBy, tested.get(r.id) ?? null));
  }

  /** One part with its current body, if this builder may see it. */
  async partFor(
    partId: string,
    chatbot: Pick<Chatbot, 'createdBy'>,
  ): Promise<{ row: ShelfPartEntity; part: ShelfPart }> {
    const row = await this.parts.findOne({ where: { id: partId } });
    if (!row) throw new NotFoundException();
    const visible =
      row.status === 'published' &&
      (row.scope === 'account'
        ? row.ownerUserId === chatbot.createdBy
        : !row.needsClinician || Boolean(row.clinicianSignedAt));
    if (!visible) throw new NotFoundException();
    return { row, part: await this.body(row.id, row.currentVersion) };
  }

  async body(partId: string, version: number): Promise<ShelfPart> {
    const v = await this.versions.findOne({ where: { partId, version } });
    if (!v) throw new NotFoundException();
    return v.body;
  }

  /** The titles of the shelf parts this bot has live (AF2: the Copilot's shelf card). */
  async liveTitles(chatbotId: string): Promise<string[]> {
    const rows: Array<{ title: string }> = await this.dataSource.query(
      `SELECT p.title FROM shelf_part_uses u JOIN shelf_parts p ON p.id = u.part_id
        WHERE u.chatbot_id = $1 AND u.status = 'live' ORDER BY p.title`,
      [chatbotId],
    );
    return rows.map((r) => String(r.title));
  }

  /** Parts this bot took whose shelf version moved on: "Update available", with what changed. */
  async updatesFor(chatbotId: string): Promise<
    {
      useId: string;
      partId: string;
      title: string;
      from: number;
      to: number;
      changes: string | null;
    }[]
  > {
    const rows: Array<Record<string, unknown>> = await this.dataSource.query(
      `SELECT u.id AS use_id, p.id AS part_id, p.title, u.version AS from_v,
              p.current_version AS to_v, v.changes
         FROM shelf_part_uses u
         JOIN shelf_parts p ON p.id = u.part_id
         JOIN shelf_part_versions v ON v.part_id = p.id AND v.version = p.current_version
        WHERE u.chatbot_id = $1 AND u.status = 'live'
          AND p.status = 'published' AND p.current_version > u.version
          AND (p.scope = 'account' OR NOT p.needs_clinician OR p.clinician_signed_at IS NOT NULL)`,
      [chatbotId],
    );
    return rows.map((r) => ({
      useId: String(r.use_id),
      partId: String(r.part_id),
      title: String(r.title),
      from: Number(r.from_v),
      to: Number(r.to_v),
      changes: (r.changes as string | null) ?? null,
    }));
  }

  // ---- save from a bot (Your parts) -----------------------------------------------------------

  /**
   * "Save this part": lifts a part out of a bot, strips it and validates it, and saves it to the
   * account's own parts. A list brings the lists it points at and the rules about it.
   */
  async saveFromBot(
    chatbot: Chatbot,
    ref: SaveRef,
    userId: number,
    title?: string,
  ): Promise<{ part: ShelfCard | null; problems: PartProblem[] }> {
    const lifted = await this.lift(chatbot, ref);
    const stripped = stripPart(
      { ...lifted, title: (title ?? lifted.title).slice(0, 80) },
      { botName: chatbot.name, names: [] },
    );
    const problems = validatePart(stripped, { by: 'builder' });
    if (problems.length) return { part: null, problems };
    const row = await this.dataSource.transaction(async (m) => {
      const saved = await m.getRepository(ShelfPartEntity).save({
        scope: 'account',
        ownerUserId: chatbot.createdBy,
        kind: stripped.body.kind,
        key: `${stripped.body.kind}:${Date.now().toString(36)}`,
        title: stripped.title,
        description: stripped.description,
        languages: stripped.languages,
        status: 'published',
        needsClinician: false,
        source: { chatbotId: chatbot.id },
        currentVersion: 1,
        createdBy: userId,
      });
      await m.getRepository(ShelfPartVersionEntity).save({
        partId: saved.id,
        version: 1,
        body: stripped,
        createdBy: userId,
      });
      return saved;
    });
    return { part: cardOf(row, chatbot.createdBy, null), problems: [] };
  }

  /** The part as the bot holds it today, before stripping. */
  async lift(chatbot: Chatbot, ref: SaveRef): Promise<ShelfPart> {
    const languages = botLanguages(chatbot);
    switch (ref.kind) {
      case 'list': {
        if (!this.lists) throw new BadRequestException();
        const all = await this.lists.listLists(chatbot.id);
        const group = listGroupOf(all, ref.key);
        if (!group.length) throw new NotFoundException();
        const sentences = await this.dataSource
          .getRepository(AssistantSentence)
          .find({ where: { chatbotId: chatbot.id } });
        const rules = sentences
          .filter((s) => !s.deletedAt)
          .filter((s) => {
            const scope = s.scope as { list?: string };
            return scope.list && group.some((l) => l.key === scope.list);
          })
          .map((s) => ({
            list: (s.scope as { list: string }).list,
            rule: { key: s.key, def: s.definition },
          }));
        return {
          v: 1,
          title: group.map((l) => l.name).join(' and '),
          description: '',
          languages,
          body: { kind: 'list', lists: group.map(readyMadeOf), rules },
          tests: [],
        };
      }
      case 'rule': {
        const s = await this.dataSource
          .getRepository(AssistantSentence)
          .findOne({ where: { chatbotId: chatbot.id, key: ref.key } });
        if (!s || s.deletedAt) throw new NotFoundException();
        return {
          v: 1,
          title: ref.key.replace(/_/g, ' '),
          description: '',
          languages,
          body: { kind: 'rule', rules: [{ key: s.key, def: s.definition }] },
          tests: [],
        };
      }
      case 'steps': {
        const script = (chatbot.settings as { session?: unknown })?.session;
        if (!script) throw new NotFoundException();
        return {
          v: 1,
          title: String((script as { title?: string }).title ?? 'Session'),
          description: '',
          languages,
          body: { kind: 'steps', script: script as never },
          tests: [],
        };
      }
      case 'exact_answers': {
        const [row] = await this.dataSource.query(
          `SELECT items FROM chatbot_exact_answers WHERE chatbot_id = $1`,
          [chatbot.id],
        );
        const answers = Array.isArray(row?.items) ? row.items : [];
        if (!answers.length) throw new NotFoundException();
        return {
          v: 1,
          title: 'Exact answers',
          description: '',
          languages,
          body: { kind: 'exact_answers', answers },
          tests: [],
        };
      }
    }
  }

  /**
   * What "Save this part" offers for this bot: its lists, its session, its rules that aren't about
   * a list (those travel with their list) and aren't safety or sending rules, and its exact
   * answers. Never the bot's rows or contacts.
   */
  async savable(chatbot: Chatbot): Promise<{
    lists: Array<{ key: string; name: string }>;
    session: string | null;
    rules: string[];
    exactAnswers: number;
  }> {
    const lists = this.lists
      ? (await this.lists.listLists(chatbot.id)).map((l) => ({
          key: l.key,
          name: l.name,
        }))
      : [];
    const sentences = await this.dataSource
      .getRepository(AssistantSentence)
      .find({ where: { chatbotId: chatbot.id } });
    const rules = sentences
      .filter((r) => !r.deletedAt)
      .filter((r) => !(r.scope as { list?: string } | null)?.list)
      .filter((r) => !isSafetyRule(r.definition) && !sendsMessage(r.definition))
      .map((r) => r.key)
      .sort();
    const script = (chatbot.settings as { session?: { title?: string } })
      ?.session;
    const [row] = await this.dataSource.query(
      `SELECT items FROM chatbot_exact_answers WHERE chatbot_id = $1`,
      [chatbot.id],
    );
    return {
      lists,
      session: script ? String(script.title ?? 'Session') : null,
      rules,
      exactAnswers: Array.isArray(row?.items) ? row.items.length : 0,
    };
  }

  // ---- Suggest to Ally (§2d) ------------------------------------------------------------------

  async suggest(
    partId: string,
    chatbot: Pick<Chatbot, 'createdBy'>,
    userId: number,
  ): Promise<{ id: string; status: 'waiting' }> {
    const row = await this.parts.findOne({ where: { id: partId } });
    if (
      !row ||
      row.scope !== 'account' ||
      row.ownerUserId !== chatbot.createdBy
    ) {
      throw new NotFoundException();
    }
    const waiting = await this.dataSource
      .getRepository(ShelfSuggestionEntity)
      .findOne({ where: { partId, status: 'waiting' } });
    if (waiting) return { id: waiting.id, status: 'waiting' };
    // Stripped again: the copy staff see never carries more than the saved part.
    const body = stripPart(await this.body(partId, row.currentVersion));
    const saved = await this.dataSource
      .getRepository(ShelfSuggestionEntity)
      .save({
        partId,
        version: row.currentVersion,
        body,
        status: 'waiting',
        suggestedBy: userId,
      });
    return { id: saved.id, status: 'waiting' };
  }

  /** What a builder sees of their suggestions: status and staff's note only. */
  async suggestionsOf(ownerUserId: number) {
    const rows: Array<Record<string, unknown>> = await this.dataSource.query(
      `SELECT s.id, s.part_id, s.status, s.note, s.suggested_at, s.decided_at
         FROM shelf_suggestions s JOIN shelf_parts p ON p.id = s.part_id
        WHERE p.scope = 'account' AND p.owner_user_id = $1
        ORDER BY s.suggested_at DESC`,
      [ownerUserId],
    );
    return rows;
  }

  // ---- staff ------------------------------------------------------------------------------------

  async staffList(): Promise<
    (ShelfPartEntity & { waitingSuggestions?: number })[]
  > {
    return this.parts.find({
      where: { scope: 'official' },
      order: { status: 'ASC', title: 'ASC' },
    });
  }

  async staffSuggestions() {
    return this.dataSource.getRepository(ShelfSuggestionEntity).find({
      order: { suggestedAt: 'DESC' },
      take: 200,
    });
  }

  /** A clinician's sign-off: only someone holding the permission reaches this (controller). */
  async signOff(partId: string, user: { id: number; name: string }) {
    const row = await this.parts.findOne({ where: { id: partId } });
    if (!row || row.scope !== 'official') throw new NotFoundException();
    if (!row.needsClinician) {
      throw new BadRequestException('This part doesn’t need a clinician.');
    }
    await this.parts.update(
      { id: partId },
      {
        clinicianSignedBy: user.id,
        clinicianSignedName: user.name.slice(0, 120),
        clinicianSignedAt: new Date(),
        status: 'published',
        updatedAt: new Date(),
      },
    );
    return this.parts.findOneOrFail({ where: { id: partId } });
  }

  /**
   * Staff's new version of an official part. A part that needs a clinician goes back to "Awaiting
   * review" until signed again; bots that took the old one see "Update available" only then.
   */
  async newVersion(
    partId: string,
    part: ShelfPart,
    changes: string,
    userId: number,
  ): Promise<{ version: number; problems: PartProblem[] }> {
    const row = await this.parts.findOne({ where: { id: partId } });
    if (!row || row.scope !== 'official') throw new NotFoundException();
    const stripped = stripPart(part);
    const problems = validatePart(stripped, { by: 'ally' });
    if (problems.length) return { version: row.currentVersion, problems };
    if (stripped.body.kind !== row.kind) {
      throw new BadRequestException('A new version keeps the part’s kind.');
    }
    const version = row.currentVersion + 1;
    await this.dataSource.transaction(async (m: EntityManager) => {
      await m.getRepository(ShelfPartVersionEntity).save({
        partId,
        version,
        body: stripped,
        changes: changes.slice(0, 300),
        createdBy: userId,
      });
      await m.getRepository(ShelfPartEntity).update(
        { id: partId },
        {
          currentVersion: version,
          title: stripped.title,
          description: stripped.description,
          languages: stripped.languages,
          updatedAt: new Date(),
          ...(row.needsClinician
            ? {
                status: 'awaiting_review',
                clinicianSignedAt: null,
                clinicianSignedBy: null,
                clinicianSignedName: null,
              }
            : {}),
        },
      );
    });
    return { version, problems: [] };
  }

  async retire(partId: string) {
    const row = await this.parts.findOne({ where: { id: partId } });
    if (!row || row.scope !== 'official') throw new NotFoundException();
    await this.parts.update(
      { id: partId },
      { status: 'retired', updatedAt: new Date() },
    );
  }

  /**
   * Staff turn a suggestion into an official part (it needs a clinician when staff say it comes
   * from a safety area) or decline it with a note. Nothing reaches another account before this.
   */
  async decide(
    suggestionId: string,
    decision:
      | { accept: true; needsClinician: boolean; title?: string }
      | { accept: false; note: string },
    userId: number,
  ) {
    const repo = this.dataSource.getRepository(ShelfSuggestionEntity);
    const s = await repo.findOne({ where: { id: suggestionId } });
    if (!s) throw new NotFoundException();
    if (s.status !== 'waiting') {
      throw new BadRequestException('This suggestion was already decided.');
    }
    if (!decision.accept) {
      await repo.update(
        { id: s.id },
        {
          status: 'declined',
          note: decision.note.slice(0, 500),
          decidedBy: userId,
          decidedAt: new Date(),
        },
      );
      return { status: 'declined' as const };
    }
    const body = { ...s.body, title: decision.title ?? s.body.title };
    const problems = validatePart(body, { by: 'ally' });
    if (problems.length) return { status: 'waiting' as const, problems };
    const official = await this.dataSource.transaction(async (m) => {
      const row = await m.getRepository(ShelfPartEntity).save({
        scope: 'official',
        ownerUserId: null,
        kind: body.body.kind,
        key: `suggested:${s.id}`,
        title: body.title,
        description: body.description,
        languages: body.languages,
        status: decision.needsClinician ? 'awaiting_review' : 'published',
        needsClinician: decision.needsClinician,
        source: { suggestion: s.id },
        currentVersion: 1,
        createdBy: userId,
      });
      await m.getRepository(ShelfPartVersionEntity).save({
        partId: row.id,
        version: 1,
        body,
        createdBy: userId,
      });
      await m.getRepository(ShelfSuggestionEntity).update(
        { id: s.id },
        {
          status: 'accepted',
          officialPartId: row.id,
          decidedBy: userId,
          decidedAt: new Date(),
        },
      );
      return row;
    });
    return { status: 'accepted' as const, officialPartId: official.id };
  }

  /** The newest "tested" date per part (its current version's). */
  private async testedDates(ids: string[]): Promise<Map<string, string>> {
    if (!ids.length) return new Map();
    const rows: Array<{ part_id: string; tested_at: Date | null }> =
      await this.dataSource.query(
        `SELECT v.part_id, v.tested_at FROM shelf_part_versions v
           JOIN shelf_parts p ON p.id = v.part_id AND p.current_version = v.version
          WHERE v.part_id = ANY($1::uuid[])`,
        [ids],
      );
    return new Map(
      rows
        .filter((r) => r.tested_at)
        .map((r) => [r.part_id, new Date(r.tested_at!).toISOString()]),
    );
  }

  /** Called by the add path when a part's tests ran on a bot: the shelf's "Tested" date. */
  async markTested(partId: string, version: number) {
    await this.versions.update({ partId, version }, { testedAt: new Date() });
  }

  async assertOwnerOf(partId: string, ownerUserId: number) {
    const row = await this.parts.findOne({ where: { id: partId } });
    if (!row || row.ownerUserId !== ownerUserId) throw new ForbiddenException();
    return row;
  }

  get uses() {
    return this.dataSource.getRepository(ShelfPartUseEntity);
  }
}

export function cardOf(
  r: ShelfPartEntity,
  creator: number,
  testedAt: string | null,
): ShelfCard {
  return {
    id: r.id,
    scope: r.scope,
    kind: r.kind,
    title: r.title,
    description: r.description,
    languages: r.languages,
    version: r.currentVersion,
    labels: {
      official: r.scope === 'official',
      clinicianReviewed:
        r.needsClinician && r.clinicianSignedAt
          ? {
              name: r.clinicianSignedName ?? '',
              at: new Date(r.clinicianSignedAt).toISOString(),
            }
          : null,
      yours: r.scope === 'account' && r.ownerUserId === creator,
      testedAt,
    },
  };
}

/** The bot's languages in shelf codes (`en`, `hi`, `hi-latn`). */
export function botLanguages(chatbot: Pick<Chatbot, 'persona'>): string[] {
  const persona = (chatbot.persona ?? {}) as {
    languages?: string[];
    defaultLanguage?: string;
  };
  const langs = persona.languages?.length
    ? persona.languages
    : [persona.defaultLanguage ?? 'en'];
  return [...new Set(langs.map((l) => l.toLowerCase()))];
}

/** A list and the lists it points at (or that point at it), live ones only. */
export function listGroupOf(
  all: ListDefinitionView[],
  key: string,
): ListDefinitionView[] {
  const live = all.filter((l) => !l.deleted_at);
  const byKey = new Map(live.map((l) => [l.key, l]));
  const out = new Set<string>();
  const visit = (k: string) => {
    if (out.has(k) || !byKey.has(k)) return;
    out.add(k);
    for (const f of byKey.get(k)!.fields) {
      if (f.type !== ListFieldType.RELATION || f.archived_at) continue;
      const to = relationTarget(f);
      if (to && to !== 'contact') visit(to);
    }
    for (const other of live) {
      if (
        other.fields.some(
          (f) =>
            f.type === ListFieldType.RELATION &&
            !f.archived_at &&
            relationTarget(f) === k,
        )
      ) {
        visit(other.key);
      }
    }
  };
  visit(key);
  // A pointed-at list first, as ready-made lists install.
  return [...out]
    .map((k) => byKey.get(k)!)
    .sort((a, b) =>
      a.fields.some(
        (f) => f.type === ListFieldType.RELATION && relationTarget(f) === b.key,
      )
        ? 1
        : -1,
    );
}

/** A live list as the fixed part form holds it: never rows, never archived columns. */
export function readyMadeOf(view: ListDefinitionView): ReadyMadeList {
  return {
    key: view.key,
    name: view.name,
    settings: view.settings,
    agent_read: view.agent_read,
    agent_write: view.agent_write,
    fields: view.fields
      .filter((f) => !f.archived_at)
      .sort((a, b) => a.position - b.position)
      .map((f) => ({
        key: f.key,
        label: f.label,
        type: f.type,
        options: f.options,
        required: f.required,
        default: f.default,
        privacy: f.privacy,
        agent_read: f.agent_read,
        agent_write: f.agent_write,
      })),
    rules: view.rules.map((r) => ({ kind: r.kind, config: r.config })),
  };
}
