import { BadRequestException, Injectable } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import {
  abilityFor,
  assistantZone,
  DEFAULT_TIME_ZONE,
  listToolName,
} from '../agent-tools/list-tools';
import { Collection } from '../entity/collection.entity';
import type { Chatbot } from '../entity/chatbot.entity';
import { ListFieldType } from '../enum/list.enum';
import { handoverOf } from '../handover/handover';
import { ChatbotSettingsService } from '../service/chatbot-settings.service';
import type { ChatbotSettingsOverride } from '../type/chatbot.type';
import {
  ListDefinitionsService,
  ListDefinitionView,
} from './list-definitions.service';
import { displayValue } from './list-fields';
import { ListRecordsService } from './list-records.service';
import { refuse } from './list-refusals';
import {
  CONTACT_SELECT,
  contactChannel,
  contactLabel,
  ContactRow,
  loadList,
} from './list-store';
import type { ListActor } from './list-types';
import {
  type BusinessKind,
  businessKind,
  exampleOptions,
  examplesFor,
  HEALTH_PACKS,
  listInputFor,
  READY_MADE,
  READY_MADE_GROUPS,
  readyMade,
  type ReadyMadeList,
} from './ready-made-lists';

export type Ability = 'do_it' | 'never';
import { installAbilities } from './list-purpose';

/** What the assistant may do with one list, as the owner's switches show it (chunk 5b). */
export interface ListAbilities {
  find: Ability;
  create: Ability;
  update: Ability;
}

/** A list as the owner's screens get it: its definition, the assistant's switches and the zone. */
export type OwnerListView = ListDefinitionView & {
  abilities: ListAbilities;
  time_zone: string;
};

export interface RepeatInput {
  field: string;
  /** ISO weekdays: 1 Monday … 7 Sunday. */
  days: number[];
  start: string;
  end: string;
  every_minutes: number;
  from?: string;
  until: string;
  values?: Record<string, unknown>;
  /**
   * One detail with several values (chunk 8a): every time is added once for each ("T1", "T2",
   * "T3"), in one go. A text or choice detail; at most 20 values.
   */
  each?: { field: string; values: string[] };
  dry_run?: boolean;
}

export interface RepeatResult {
  count: number;
  skipped: number;
  first: string[];
  dry_run: boolean;
}

/** Repeat weekly until adds at most this many entries at a time (chunk 5b). */
export const REPEAT_MAX = 500;
export const REPEAT_LIMIT_WORDS = '500 entries at a time';
const REPEAT_MAX_DAYS = 366;
const REPEAT_FIRST = 5;
/** The details that make a time "already there" for Repeat weekly: text and choices only. */
const SAME_TYPES = new Set<ListFieldType>([
  ListFieldType.TEXT,
  ListFieldType.LONG_TEXT,
  ListFieldType.SELECT,
  ListFieldType.RELATION,
  ListFieldType.PHONE,
  ListFieldType.EMAIL,
  ListFieldType.URL,
]);
const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;
const YMD = /^(\d{4})-(\d{2})-(\d{2})$/;

const pad = (n: number) => String(n).padStart(2, '0');

/** A valid IANA zone, or the default. */
export function zoneOrDefault(zone: string | undefined | null): string {
  if (!zone) return DEFAULT_TIME_ZONE;
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: zone });
    return zone;
  } catch {
    return DEFAULT_TIME_ZONE;
  }
}

/** The zone's offset from UTC at an instant, in minutes. */
function offsetMinutes(zone: string, at: Date): number {
  const name =
    new Intl.DateTimeFormat('en-GB', {
      timeZone: zone,
      timeZoneName: 'longOffset',
    })
      .formatToParts(at)
      .find((p) => p.type === 'timeZoneName')?.value ?? 'GMT';
  const m = /([+-])(\d{2}):?(\d{2})?/.exec(name);
  if (!m) return 0;
  return (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] ?? 0));
}

/** Today's date in the zone, as YYYY-MM-DD. */
export function todayIn(zone: string, now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  return parts;
}

/**
 * A wall time in the zone as stored values are written: "2026-11-19T11:00:00+05:30", with the
 * offset that applies at that time (summer time included), and its instant.
 */
export function wallTime(
  zone: string,
  date: string,
  minutes: number,
): { value: string; at: number } {
  const [y, mo, d] = date.split('-').map(Number);
  const guess = Date.UTC(y, mo - 1, d, Math.floor(minutes / 60), minutes % 60);
  let off = offsetMinutes(zone, new Date(guess));
  const second = offsetMinutes(zone, new Date(guess - off * 60_000));
  if (second !== off) off = second;
  const sign = off < 0 ? '-' : '+';
  const abs = Math.abs(off);
  return {
    value: `${date}T${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}:00${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`,
    at: guess - off * 60_000,
  };
}

function validDay(s: string | undefined): s is string {
  const m = s ? YMD.exec(s) : null;
  if (!m) return false;
  const date = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return date.getUTCMonth() === +m[2] - 1 && date.getUTCDate() === +m[3];
}

const minutesOf = (hhmm: string): number => {
  const m = HHMM.exec(hhmm)!;
  return Number(m[1]) * 60 + Number(m[2]);
};

const addDays = (date: string, n: number): string => {
  const [y, m, d] = date.split('-').map(Number);
  const next = new Date(Date.UTC(y, m - 1, d + n));
  return `${next.getUTCFullYear()}-${pad(next.getUTCMonth() + 1)}-${pad(next.getUTCDate())}`;
};

/**
 * What the owner's Lists section needs beyond 5a's API (chunk 5b): the assistant's switches per
 * list, ready-made lists, and Repeat weekly until. Every write goes through 5a's engine and
 * definitions, so the rules hold.
 */
@Injectable()
export class ListOwnerService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly definitions: ListDefinitionsService,
    private readonly records: ListRecordsService,
    private readonly settings: ChatbotSettingsService,
  ) {}

  /** Where the business is, as the agent's `{today}` uses it (chunk 6b: `assistantZone`). */
  async timeZone(
    chatbot: Pick<Chatbot, 'settings'> & Partial<Pick<Chatbot, 'safetyPack'>>,
  ): Promise<string> {
    const effective = await this.settings.getForChatbot(chatbot);
    return assistantZone({
      timeZone: chatbot.settings?.timeZone,
      handover: handoverOf(effective),
    });
  }

  abilitiesOf(
    stored: ChatbotSettingsOverride | null | undefined,
    key: string,
  ): ListAbilities {
    return {
      find: abilityFor(stored, listToolName('find', key)),
      create: abilityFor(stored, listToolName('create', key)),
      update: abilityFor(stored, listToolName('update', key)),
    };
  }

  /** Lists as the owner's screens get them: with the assistant's switches and the bot's zone. */
  async decorate<T extends ListDefinitionView | ListDefinitionView[]>(
    chatbot: Pick<Chatbot, 'settings'> & Partial<Pick<Chatbot, 'safetyPack'>>,
    views: T,
  ): Promise<T extends ListDefinitionView[] ? OwnerListView[] : OwnerListView> {
    const zone = await this.timeZone(chatbot);
    const one = (view: ListDefinitionView): OwnerListView => ({
      ...view,
      abilities: this.abilitiesOf(chatbot.settings, view.key),
      time_zone: zone,
    });
    return (Array.isArray(views) ? views.map(one) : one(views)) as never;
  }

  // ---- the assistant's switches ----------------------------------------------------------------

  /**
   * An owner's Do it / Never for one list (chunk 5b): only that list's `find_`, `create_` and
   * `update_` keys change, never `hand_over` or another list's. The list's agent switches follow:
   * read when Look up is on, write when Add or Change is.
   */
  async setAbilities(
    chatbotId: string,
    key: string,
    change: Partial<ListAbilities>,
    /** The owner's own line for the list (Q3-fast Part 2b); undefined leaves it. */
    instruction?: string,
  ): Promise<OwnerListView> {
    const stored = await this.dataSource.transaction(async (m) => {
      const list = await loadList(m, chatbotId, key, 'update');
      if (!list) throw refuse.notFound();
      if (instruction !== undefined) {
        const line = instruction.trim().slice(0, 300);
        const settings = { ...(list.collection.settings ?? {}) } as Record<
          string,
          unknown
        >;
        if (line) settings.instruction = line;
        else delete settings.instruction;
        await m.update(
          Collection,
          { id: list.collection.id },
          { settings: settings as never },
        );
      }
      const [row] = await m.query(
        `SELECT settings FROM chatbots WHERE id = $1 FOR UPDATE`,
        [chatbotId],
      );
      const current = this.abilitiesOf(row?.settings, key);
      const next: ListAbilities = { ...current, ...change };
      const writes = next.create === 'do_it' || next.update === 'do_it';
      if (writes && !list.fields.some((f) => f.agentWrite)) {
        throw refuse.invalidValue(
          undefined,
          list.collection.name,
          'no detail lets your good bot fill it in',
        );
      }
      await m.update(
        Collection,
        { id: list.collection.id },
        { agentRead: next.find === 'do_it', agentWrite: writes },
      );
      return this.writeAbilities(m, chatbotId, {
        [listToolName('find', key)]: next.find,
        [listToolName('create', key)]: next.create,
        [listToolName('update', key)]: next.update,
      });
    });
    const view = await this.definitions.getList(chatbotId, key);
    const chatbot = await this.dataSource.manager.query(
      `SELECT safety_pack AS "safetyPack" FROM chatbots WHERE id = $1`,
      [chatbotId],
    );
    return this.decorate(
      { settings: stored, safetyPack: chatbot[0]?.safetyPack ?? null },
      view,
    );
  }

  /** Merges list-tool abilities into the bot's stored settings, in the caller's transaction. */
  private async writeAbilities(
    m: EntityManager,
    chatbotId: string,
    entries: Record<string, Ability>,
  ): Promise<ChatbotSettingsOverride> {
    const [row] = await m.query(
      `SELECT settings FROM chatbots WHERE id = $1 FOR UPDATE`,
      [chatbotId],
    );
    const settings: ChatbotSettingsOverride = { ...(row?.settings ?? {}) };
    settings.abilities = { ...(settings.abilities ?? {}), ...entries };
    await m.query(`UPDATE chatbots SET settings = $2::jsonb WHERE id = $1`, [
      chatbotId,
      JSON.stringify(settings),
    ]);
    return settings;
  }

  // ---- people, for "linked to a person" --------------------------------------------------------

  /**
   * This bot's contacts for the entry form's person picker (chunk 5b), most recent first. Matches
   * a name, a phone number or an email, ignoring case, and shows the inbox's label (`contactLabel`:
   * name, else email, else the WhatsApp number, since TF1 round 2) and the channel.
   */
  /**
   * SV3-21 (E-31): a new person with only a name, added by the owner. A name already among the
   * bot's people is never renamed or merged: two people may share a name.
   */
  async addContact(
    chatbotId: string,
    name: string,
  ): Promise<{ id: string; name: string; hint: string }> {
    const shown = name.trim().slice(0, 120);
    if (!shown) {
      throw new BadRequestException({
        errorCode: 'name_required',
        message: 'Write the person’s name.',
      });
    }
    const [row] = (await this.dataSource.manager.query(
      `INSERT INTO chatbot_contacts (chatbot_id, display_name) VALUES ($1, $2) RETURNING id`,
      [chatbotId, shown],
    )) as { id: string }[];
    return { id: row.id, name: shown, hint: '' };
  }

  async contacts(
    chatbotId: string,
    search = '',
    limit = 20,
  ): Promise<{ contacts: { id: string; name: string; hint: string }[] }> {
    const term = search.trim().slice(0, 100);
    const pattern = `%${term.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    const rows: ContactRow[] = await this.dataSource.manager.query(
      `${CONTACT_SELECT}
        WHERE c.chatbot_id = $1
          AND ($2 = '' OR c.display_name ILIKE $3 ESCAPE '\\'
               OR EXISTS (SELECT 1 FROM chatbot_contact_identities ci
                           WHERE ci.contact_id = c.id AND ci.external_id ILIKE $3 ESCAPE '\\'))
        ORDER BY COALESCE((SELECT max(v.last_message_at) FROM chatbot_conversations v
                            WHERE v.contact_id = c.id), c."createdAt") DESC, c.id
        LIMIT $4`,
      [chatbotId, term, pattern, Math.min(Math.max(limit || 20, 1), 50)],
    );
    return {
      contacts: rows.map((row) => ({
        id: row.id,
        name: contactLabel(row),
        hint: contactChannel(row),
      })),
    };
  }

  // ---- ready-made lists ------------------------------------------------------------------------

  /**
   * The kind of business an assistant serves (Q3d), for examples that fit it: from its setup
   * draft's industry, name and "about" facts, else its name and safety pack.
   */
  async businessKindOf(
    chatbot: Pick<Chatbot, 'id'> &
      Partial<Pick<Chatbot, 'name' | 'safetyPack'>>,
  ): Promise<BusinessKind> {
    const [draft] = (await this.dataSource.query(
      `SELECT industry, draft_config->>'name' AS name, learned FROM bot_drafts
        WHERE chatbot_id = $1 ORDER BY "updatedAt" DESC LIMIT 1`,
      [chatbot.id],
    )) as {
      industry: string | null;
      name: string | null;
      learned: { facts?: { section?: string; text?: string }[] } | null;
    }[];
    const about = (draft?.learned?.facts ?? [])
      .filter((f) => f.section === 'about')
      .slice(0, 5)
      .map((f) => f.text ?? '');
    return businessKind({
      industry: draft?.industry,
      safetyPack: chatbot.safetyPack,
      text: [chatbot.name, draft?.name, ...about].filter(Boolean).join('\n'),
    });
  }

  /**
   * The catalogue as the picker shows it, grouped as `READY-MADE-LISTS.md` groups it, with the
   * examples that fit the business when its kind is given.
   */
  catalogue(kind?: BusinessKind) {
    return {
      groups: READY_MADE_GROUPS.map((group) => ({
        name: group,
        items: READY_MADE.filter((item) => item.group === group).map(
          (item) => ({
            name: item.name,
            title: item.title,
            one_liner: item.one_liner,
            examples: item.examples,
            lists: item.lists.map((list) => ({
              key: list.key,
              name: list.name,
              fields: list.fields.map((f) => ({
                key: f.key,
                label: f.label,
                type: f.type,
                required: !!f.required,
              })),
            })),
            needs_options: exampleOptions(item, kind),
          }),
        ),
      })),
    };
  }

  /**
   * Installs a ready-made list (and the list it points at) in one transaction, with no entries:
   * definitions, rules, and the assistant's switches as the list's purpose says, with the list's
   * own agent switches to match (`installSwitches`). A list with the same key already there is a refusal, not an overwrite.
   */
  async install(
    chatbot: Pick<Chatbot, 'id' | 'settings'> &
      Partial<Pick<Chatbot, 'safetyPack' | 'name'>>,
    name: string,
    options?: Record<string, Record<string, string[]>>,
  ): Promise<{ lists: OwnerListView[] }> {
    const item = readyMade(name);
    if (!item) {
      throw refuse.invalidValue(
        undefined,
        'The ready-made list',
        `there's none called ${name}`,
      );
    }
    const health = HEALTH_PACKS.has(chatbot.safetyPack ?? '');
    // Examples that fit the business; the owner's own choices win (Q3d).
    const fitting = examplesFor(await this.businessKindOf(chatbot));
    const { views, settings } = await this.dataSource.transaction(async (m) => {
      for (const list of item.lists) {
        if (await loadList(m, chatbot.id, list.key)) {
          throw refuse.invalidValue(
            'key',
            list.name,
            "there's already a list with this name",
          );
        }
      }
      const views = await this.createLists(m, chatbot.id, item.lists, {
        health,
        options: Object.fromEntries(
          item.lists.map((list) => [
            list.key,
            { ...fitting[list.key], ...options?.[list.key] },
          ]),
        ),
      });
      const settings = await this.installSwitches(m, chatbot.id, item.lists);
      // The views were read before the switches were set: give them the list's own switches too.
      const fresh = await Promise.all(
        views.map((v) => this.definitions.getListIn(m, chatbot.id, v.key)),
      );
      return { views: fresh, settings };
    });
    return {
      lists: await this.decorate(
        { settings, safetyPack: chatbot.safetyPack },
        views,
      ),
    };
  }

  /**
   * MESH5: lists from a shelf part, installed as a ready-made list is: in the caller's transaction,
   * refusing a key already there (the shelf's card resolves clashes before this), with no entries,
   * and the bot's abilities as the list's purpose says (FX20 D1, `installAbilities`). Returns the
   * keys written.
   */
  async installShelfLists(
    m: EntityManager,
    chatbot: Pick<Chatbot, 'id'> & Partial<Pick<Chatbot, 'safetyPack'>>,
    lists: ReadyMadeList[],
  ): Promise<string[]> {
    for (const list of lists) {
      if (await loadList(m, chatbot.id, list.key)) {
        throw refuse.invalidValue(
          'key',
          list.name,
          "there's already a list with this name",
        );
      }
    }
    await this.createLists(m, chatbot.id, lists, {
      health: HEALTH_PACKS.has(chatbot.safetyPack ?? ''),
    });
    await this.installSwitches(m, chatbot.id, lists);
    return lists.map((l) => l.key);
  }

  /**
   * FX20 D8: the switches a list installs with, and the list's own agent read and write to match,
   * as `setAbilities` keeps them. The bot's tools read the list's (`listToolDefinitions`), the
   * owner's screen reads the switches: D1 wrote only the switches, so a ready-made Appointments
   * showed "Add entries: Do it" while the bot had no create tool and every booking was refused.
   * A list whose details the bot can't fill (a health pack's never-store) gets no write either.
   */
  private async installSwitches(
    m: EntityManager,
    chatbotId: string,
    lists: ReadyMadeList[],
  ): Promise<ChatbotSettingsOverride> {
    const abilities = installAbilities(lists);
    for (const { key } of lists) {
      const list = await loadList(m, chatbotId, key, 'update');
      if (!list) throw refuse.notFound();
      const writes =
        (abilities[listToolName('create', key)] === 'do_it' ||
          abilities[listToolName('update', key)] === 'do_it') &&
        list.fields.some((f) => f.agentWrite);
      if (!writes) {
        abilities[listToolName('create', key)] = 'never';
        abilities[listToolName('update', key)] = 'never';
      }
      await m.update(
        Collection,
        { id: list.collection.id },
        {
          agentRead: abilities[listToolName('find', key)] === 'do_it',
          agentWrite: writes,
        },
      );
    }
    return this.writeAbilities(m, chatbotId, abilities);
  }

  /**
   * Creates lists from their catalogue definitions, with their rules, in the caller's transaction
   * (ready-made install, and T1's templates). Doesn't check for a list already there, and writes no
   * switches: the caller does both.
   */
  async createLists(
    m: EntityManager,
    chatbotId: string,
    lists: ReadyMadeList[],
    {
      health = false,
      options = {},
    }: {
      health?: boolean;
      options?: Record<string, Record<string, string[]>>;
    } = {},
  ): Promise<ListDefinitionView[]> {
    const views: ListDefinitionView[] = [];
    for (const list of lists) {
      const { rules, ...input } = listInputFor(list, {
        health,
        options: options[list.key],
      });
      await this.definitions.createList(chatbotId, input, { manager: m });
      let view: ListDefinitionView | undefined;
      for (const rule of rules) {
        view = await this.definitions.addRule(chatbotId, list.key, rule, {
          manager: m,
        });
      }
      views.push(
        view ?? (await this.definitions.getListIn(m, chatbotId, list.key)),
      );
    }
    return views;
  }

  /**
   * One list's switches and the owner's line, in the caller's transaction (T1's templates): the
   * same keys `setAbilities` writes, with the list's agent read and write to match. A write switch
   * on a list nothing lets the assistant fill in is refused, as there.
   */
  async setAbilitiesIn(
    m: EntityManager,
    chatbotId: string,
    key: string,
    abilities: ListAbilities,
    instruction?: string,
  ): Promise<ChatbotSettingsOverride> {
    const list = await loadList(m, chatbotId, key, 'update');
    if (!list) throw refuse.notFound();
    const writes = abilities.create === 'do_it' || abilities.update === 'do_it';
    if (writes && !list.fields.some((f) => f.agentWrite)) {
      throw refuse.invalidValue(
        undefined,
        list.collection.name,
        'no detail lets your good bot fill it in',
      );
    }
    const settings = { ...(list.collection.settings ?? {}) } as Record<
      string,
      unknown
    >;
    const line = instruction?.trim().slice(0, 300);
    if (line) settings.instruction = line;
    await m.update(
      Collection,
      { id: list.collection.id },
      {
        agentRead: abilities.find === 'do_it',
        agentWrite: writes,
        settings: settings as never,
      },
    );
    return this.writeAbilities(m, chatbotId, {
      [listToolName('find', key)]: abilities.find,
      [listToolName('create', key)]: abilities.create,
      [listToolName('update', key)]: abilities.update,
    });
  }

  // ---- Repeat weekly until --------------------------------------------------------------------

  /**
   * Adds an entry for each chosen weekday and time, from `from` (today) to `until`, every N
   * minutes from `start` while before `end`, in the business's zone. Times that already have an
   * entry, and times already past, are left out. Nothing is stored about the repeat: these are
   * ordinary entries, written through the engine in one transaction (all or none).
   */
  async repeat(
    chatbot: Pick<Chatbot, 'id' | 'settings'> &
      Partial<Pick<Chatbot, 'safetyPack'>>,
    key: string,
    actor: ListActor,
    input: RepeatInput,
    now = new Date(),
  ): Promise<RepeatResult> {
    const zone = await this.timeZone(chatbot);
    const m0 = this.dataSource.manager;
    const list = await loadList(m0, chatbot.id, key);
    if (!list) throw refuse.notFound();
    const field = list.field(input.field);
    if (!field || field.type !== ListFieldType.DATETIME) {
      throw refuse.invalidValue(
        input.field,
        field?.label ?? 'The field',
        'it should be a date and time',
      );
    }
    const days = [...new Set(input.days ?? [])];
    if (
      !days.length ||
      days.some((d) => !Number.isInteger(d) || d < 1 || d > 7)
    ) {
      throw refuse.invalidValue(
        'days',
        'The days',
        'choose at least one day of the week',
      );
    }
    if (!HHMM.test(input.start ?? '') || !HHMM.test(input.end ?? '')) {
      throw refuse.invalidValue(
        'start',
        'The times',
        'they should be like 10:00',
      );
    }
    const start = minutesOf(input.start);
    const end = minutesOf(input.end);
    if (end <= start) {
      throw refuse.invalidValue(
        'end',
        'The end time',
        'it should be after the start',
      );
    }
    const every = input.every_minutes;
    if (!Number.isInteger(every) || every < 5 || every > 720) {
      throw refuse.invalidValue(
        'every_minutes',
        'Every',
        'it should be 5 to 720 minutes',
      );
    }
    const from = input.from ?? todayIn(zone, now);
    if (!validDay(from) || !validDay(input.until) || input.until < from) {
      throw refuse.invalidValue(
        'until',
        'The end date',
        'it should be a date like 2026-11-20, on or after the start',
      );
    }
    // Every entry of the batch gets the same other details (one practitioner a batch, 5b): a
    // needed detail must be given here or have a default, or the batch would fail part way.
    const values = { ...(input.values ?? {}) };
    delete values[field.key];
    // Several values for one detail (chunk 8a): checked, then one batch for each.
    const each = input.each ? this.eachOf(list, field.key, input.each) : null;
    if (each) delete values[each.field];
    for (const f of list.fields) {
      if (f.key === field.key || f.key === each?.field || !f.required) continue;
      const given = values[f.key];
      const blank = given === undefined || given === null || given === '';
      if (blank && (f.default === undefined || f.default === null)) {
        throw refuse.requiredMissing(f.key, f.label);
      }
    }
    // A time counts as already there only for an entry with the same details, so Dr Rao's
    // 10:00 isn't skipped because Dr Mehta has 10:00. Only text and choice details take part
    // (practitioner, table, teacher): numbers, durations and yes/no don't, so a 50-minute
    // batch still skips Dr Mehta's 30-minute 10:00.
    const sameOf = (variant: Record<string, unknown>) =>
      Object.fromEntries(
        Object.entries(variant).filter(
          ([k, v]) =>
            v !== null &&
            v !== '' &&
            typeof v === 'string' &&
            SAME_TYPES.has(list.field(k)?.type as ListFieldType),
        ),
      );
    const times: { value: string; at: number }[] = [];
    for (
      let day = from, i = 0;
      day <= input.until;
      day = addDays(day, 1), i++
    ) {
      if (i >= REPEAT_MAX_DAYS) {
        throw refuse.invalidValue(
          'until',
          'The end date',
          'it should be within a year',
        );
      }
      const [y, mo, d] = day.split('-').map(Number);
      const weekday =
        ((new Date(Date.UTC(y, mo - 1, d)).getUTCDay() + 6) % 7) + 1;
      if (!days.includes(weekday)) continue;
      for (let t = start; t < end; t += every) {
        const time = wallTime(zone, day, t);
        if (time.at > now.getTime()) times.push(time);
      }
    }

    // One set of details per batch: the given ones, or one per value of `each`.
    const variants: {
      values: Record<string, unknown>;
      label: string | null;
    }[] = each
      ? each.values.map((v) => ({
          values: { ...values, [each.field]: v },
          label: v,
        }))
      : [{ values, label: null }];
    type Planned = {
      value: string;
      at: number;
      values: Record<string, unknown>;
      label: string | null;
    };
    const plan = async (m: EntityManager) => {
      if (!times.length) return { add: [] as Planned[], skipped: 0 };
      const add: Planned[] = [];
      let skipped = 0;
      for (const variant of variants) {
        const rows: { at: Date }[] = await m.query(
          `SELECT DISTINCT (data->>$2)::timestamptz AS at FROM collection_records
            WHERE collection_id = $1 AND deleted_at IS NULL AND data ? $2
              AND (data->>$2)::timestamptz BETWEEN $3 AND $4
              AND data @> $5::jsonb`,
          [
            list.collection.id,
            field.key,
            new Date(times[0].at).toISOString(),
            new Date(times[times.length - 1].at).toISOString(),
            JSON.stringify(sameOf(variant.values)),
          ],
        );
        const taken = new Set(rows.map((r) => new Date(r.at).getTime()));
        for (const time of times) {
          if (taken.has(time.at)) skipped++;
          else
            add.push({ ...time, values: variant.values, label: variant.label });
        }
      }
      if (add.length > REPEAT_MAX) {
        throw refuse.limitExceeded(REPEAT_LIMIT_WORDS);
      }
      // In time order, so the first few read as the week fills.
      add.sort((a, b) => a.at - b.at);
      return { add, skipped };
    };
    const result = (add: Planned[], skipped: number, dry: boolean) => ({
      count: add.length,
      skipped,
      first: add
        .slice(0, REPEAT_FIRST)
        .map(
          (t) =>
            displayValue(field, t.value) + (t.label ? ` · ${t.label}` : ''),
        ),
      dry_run: dry,
    });

    if (input.dry_run) {
      const { add, skipped } = await plan(m0);
      return result(add, skipped, true);
    }
    return this.dataSource.transaction(async (m) => {
      // One repeat per list at a time, so two can't add the same times.
      await m.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
        `lists-repeat:${list.collection.id}`,
      ]);
      const { add, skipped } = await plan(m);
      for (const time of add) {
        await this.records.create(
          chatbot.id,
          key,
          actor,
          { ...time.values, [field.key]: time.value },
          { manager: m, lockMode: 'list' },
        );
      }
      return result(add, skipped, false);
    });
  }

  /** `each` checked (chunk 8a): a live text or choice detail, 1–20 distinct values. */
  private eachOf(
    list: NonNullable<Awaited<ReturnType<typeof loadList>>>,
    dateField: string,
    each: { field: string; values: string[] },
  ): { field: string; values: string[] } {
    const target = list.field(each.field);
    if (
      !target ||
      target.key === dateField ||
      !SAME_TYPES.has(target.type as ListFieldType)
    ) {
      throw refuse.invalidValue(
        each.field,
        target?.label ?? 'That detail',
        'it should be a text or choice detail',
      );
    }
    const values = [
      ...new Set(
        (Array.isArray(each.values) ? each.values : [])
          .map((v) =>
            typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '',
          )
          .filter(Boolean),
      ),
    ];
    if (
      !values.length ||
      values.length > 20 ||
      values.some((v) => v.length > 80)
    ) {
      throw refuse.invalidValue(
        each.field,
        target.label,
        'give 1 to 20, each up to 80 characters',
      );
    }
    return { field: target.key, values };
  }
}
