import { BadRequestException } from '@nestjs/common';
import { ListConstraintKind, ListFieldType } from '../enum/list.enum';
import type { ListDefinitionView } from '../lists/list-definitions.service';
import {
  CONTAINS_TYPES,
  NUMERIC_TYPES,
  RANGE_TYPES,
  relationTarget,
  selectValues,
} from '../lists/list-fields';
import type {
  ListFilter,
  ListQuery,
  ListRecordView,
  TransitionsConfig,
} from '../lists/list-types';
import { stillExamples } from '../lists/ready-made-lists';
import type { ChatbotSettingsOverride } from '../type/chatbot.type';
import type { Ability } from './tools';

/**
 * The agent's list tools (chunk 6): for each list the agent may use, up to three tools generated
 * from its definition (`TEMPLATE-DATA-MODEL.md` §6). Nothing here is written per list.
 *
 * Everything in this file is pure: the definitions a run is offered, the input each one accepts and
 * how that input becomes a query or a record. `ListToolsService` reads the lists and runs them.
 */

export type ListToolKind = 'find' | 'create' | 'update';
export const LIST_TOOL_KINDS: readonly ListToolKind[] = [
  'find',
  'create',
  'update',
];

/** At most this many list tools a run, in list order; the rest are named in the run's trace. */
export const MAX_LIST_TOOLS = 12;
/** find filters on the first this-many readable fields, by position. */
export const MAX_FIND_FIELDS = 10;
export const FIND_LIMIT_MAX = 10;
export const FIND_LIMIT_DEFAULT = 5;
/**
 * A find over a day or a range of times (Q4 B7, approved 23 Nov: "list every free time it shows, up
 * to 8 for the day, then 'and N more'"): at least this many, so the reply can list them and the
 * total says how many more.
 */
export const FIND_LIMIT_DAY = 8;
/** How many field labels a find description names. */
const DESCRIBED_FILTERS = 4;

/** A JSON Schema property, as ally-ai's step schema needs it: flat, typed, always defaulted. */
export interface ListToolProperty {
  type: 'string' | 'integer';
  description: string;
  default: string | number;
  enum?: string[];
  minimum?: number;
  maximum?: number;
  /**
   * A relation (chunk 6 follow-up): the list it points at, and whether that list is dated. ally-ai
   * checks a dated target's day and time against what the person confirmed before it writes. A
   * date-and-time field the agent fills in itself is `dated` with no `relation` (5b §9): ally-ai
   * checks its own value.
   */
  relation?: string;
  dated?: 'date' | 'datetime';
}

export interface ListToolInputSchema {
  type: 'object';
  properties: Record<string, ListToolProperty>;
}

/** One generated tool, as the gateway block sends it to ally-ai. */
export interface ListToolDefinition {
  name: string;
  description: string;
  input_schema: ListToolInputSchema;
  kind: ListToolKind;
  /** The list's name as the owner wrote it, for the bot page's live steps (chunk 6b). */
  list_name?: string;
  /**
   * A create on a list with a phone field the assistant fills in (Leads, Callback requests): it
   * saves the person's details for the team (chunk 6b). ally-ai then offers to take details when it
   * can't answer, and lets the assistant say the team will get back to them.
   */
  takes_details?: boolean;
  /** A create whose entry reaches the team with the person on it (TF1 round 2): see `passesOn`. */
  passes_on?: boolean;
  /**
   * What the list's offered tools do, so the run gets that kind's playbook (Q3-fast Part 2b): a
   * create with a date-and-time target books; a create with a phone or person field takes details;
   * a person's own list with update is orders; read-only is reference. One per list, the first that
   * fits, on each of its tools.
   */
  playbook?: ListPlaybook;
  /** The owner's own line for the list ("How should your assistant use this list?"). */
  instruction?: string;
}

export type ListPlaybook = 'booking' | 'details' | 'orders' | 'reference';

/** The most an owner's line for a list may be (Q3-fast Part 2b). */
export const MAX_LIST_INSTRUCTION = 300;

type ListView = ListDefinitionView;
type FieldView = ListView['fields'][number];

export const listToolName = (kind: ListToolKind, key: string): string =>
  `${kind}_${key}`;

/** `find_slots` → find, slots. Anything else (hand_over, a typo) → null. */
export function parseListToolName(
  name: string,
): { kind: ListToolKind; key: string } | null {
  for (const kind of LIST_TOOL_KINDS) {
    const prefix = `${kind}_`;
    if (name.startsWith(prefix) && name.length > prefix.length) {
      return { kind, key: name.slice(prefix.length) };
    }
  }
  return null;
}

/**
 * A tool's ability on this bot, from its OWN stored settings (3b's map, keyed by tool name).
 * Unset: `find_*` reads, so it's on; anything that writes or acts (`create_*`, `update_*`,
 * `hand_over`) is off until a platform admin sets it to `do_it`.
 */
export function abilityFor(
  stored: ChatbotSettingsOverride | null | undefined,
  tool: string,
): Ability {
  const set = stored?.abilities?.[tool];
  if (set === 'do_it' || set === 'never') return set;
  return parseListToolName(tool)?.kind === 'find' ? 'do_it' : 'never';
}

// ---- which fields each tool uses ------------------------------------------------------------

const live = (list: ListView): FieldView[] =>
  list.fields
    .filter((f) => !f.archived_at)
    .sort((a, b) => a.position - b.position || a.key.localeCompare(b.key));

const isContact = (f: FieldView): boolean =>
  f.type === ListFieldType.RELATION && relationTarget(f) === 'contact';

/** What the agent may see: the engine's rule (list read, field read, not never_store). */
export const readableFields = (list: ListView): FieldView[] =>
  list.agent_read
    ? live(list).filter((f) => f.agent_read && !f.privacy?.never_store)
    : [];

/**
 * What the agent may write: the engine's rule, minus relations to a contact. The person field is
 * always the person in the chat, and another contact is never the agent's to name.
 */
export const writableFields = (list: ListView): FieldView[] =>
  list.agent_write
    ? live(list).filter(
        (f) =>
          f.agent_write &&
          !f.privacy?.never_store &&
          f.key !== list.settings?.person_field &&
          !isContact(f),
      )
    : [];

/** What find can filter and sort on: readable, unmasked (a filter on a masked field guesses it). */
const filterableFields = (list: ListView): FieldView[] =>
  readableFields(list)
    .filter((f) => !f.privacy?.masked && !isContact(f))
    .slice(0, MAX_FIND_FIELDS);

const hasPersonField = (list: ListView): boolean =>
  Boolean(list.settings?.person_field);

/** A list the assistant saves someone's details to: a phone field it fills in (chunk 6b). */
export const takesDetails = (list: ListView): boolean =>
  writableFields(list).some((f) => f.type === ListFieldType.PHONE);

/**
 * TF1 round 2: a list whose entries reach the team with the person on them: a phone field, or the
 * person linked (Questions for the team, applications). The reply may then say it will pass their
 * request on; without this, "I can pass this question to the team" was trimmed on an assistant
 * that shows the card a turn later.
 */
export const passesOn = (list: ListView): boolean =>
  takesDetails(list) || hasPersonField(list);

// ---- schemas ------------------------------------------------------------------------------------

const RESERVED_FIND_KEYS = new Set(['sort', 'limit', 'aggregate']);
const YES_NO = ['yes', 'no'];

/** A value's format, as a field description says it. */
function valueHint(f: FieldView): string {
  switch (f.type) {
    case ListFieldType.DATE:
      return 'a date like 2026-11-20';
    case ListFieldType.DATETIME:
      return 'a date and time like 2026-11-20T11:15:00+05:30';
    case ListFieldType.NUMBER:
    case ListFieldType.MONEY:
      return 'a number, like 8500000';
    case ListFieldType.DURATION:
      return 'a number of minutes, like 50';
    case ListFieldType.RELATION:
      return `the id of a ${relationTarget(f)} entry from find_${relationTarget(f)}`;
    case ListFieldType.PHONE:
      // TF1 F1: never ask a WhatsApp person for the number they are writing from.
      return 'a phone number; on WhatsApp leave it empty unless they give a different number: the number they write from is used';
    case ListFieldType.EMAIL:
      return 'an email address';
    case ListFieldType.URL:
      return 'a web address';
    default:
      return 'text';
  }
}

const text = (description: string): ListToolProperty => ({
  type: 'string',
  description,
  default: '',
});
/** An enum always has "" first: any (find), or leave it as it is (update). */
const choice = (description: string, values: string[]): ListToolProperty => ({
  type: 'string',
  description,
  default: '',
  enum: ['', ...values],
});

/** A value property for create and update: one per writable field. */
function valueProperty(
  f: FieldView,
  update: boolean,
  dated: Map<string, 'date' | 'datetime'>,
): ListToolProperty {
  const blank = update ? 'empty leaves it as it is' : 'empty if not given';
  if (f.type === ListFieldType.RELATION) {
    const to = relationTarget(f);
    const when = dated.get(to);
    return {
      ...text(`${f.label}: ${valueHint(f)}; ${blank}`),
      relation: to,
      ...(when ? { dated: when } : {}),
    };
  }
  if (f.type === ListFieldType.SELECT) {
    return choice(`${f.label}; ${blank}`, selectValues(f));
  }
  if (f.type === ListFieldType.BOOLEAN) {
    return choice(`${f.label}; ${blank}`, YES_NO);
  }
  if (f.type === ListFieldType.DATETIME) {
    // A time the agent fills in itself (a site visit's "at", 5b §9): ally-ai checks it against
    // the day and time the person confirmed, as it does a dated relation's target.
    return {
      ...text(`${f.label}: ${valueHint(f)}; ${blank}`),
      dated: 'datetime',
    };
  }
  return text(`${f.label}: ${valueHint(f)}; ${blank}`);
}

function findSchema(list: ListView): ListToolInputSchema {
  const properties: Record<string, ListToolProperty> = {};
  const put = (key: string, property: ListToolProperty) => {
    // A field key that clashes with sort, limit, aggregate or another filter is left out.
    if (!RESERVED_FIND_KEYS.has(key) && !(key in properties)) {
      properties[key] = property;
    }
  };
  const fields = filterableFields(list);
  for (const f of fields) {
    if (f.type === ListFieldType.SELECT) {
      put(f.key, choice(`${f.label} is; empty for any`, selectValues(f)));
    } else if (f.type === ListFieldType.BOOLEAN) {
      put(f.key, choice(`${f.label}; empty for any`, YES_NO));
    } else if (f.type === ListFieldType.RELATION) {
      put(f.key, text(`${f.label} is: ${valueHint(f)}; empty for any`));
    } else if (CONTAINS_TYPES.has(f.type)) {
      put(
        `${f.key}_contains`,
        // TF1 F16: a Hindi question searched English entries with Hindi words and found nothing.
        text(
          `${f.label} contains this text, in the words the entries are written in (search in ` +
            `English when they are, whatever language the person writes in); empty for any`,
        ),
      );
    } else if (RANGE_TYPES.has(f.type)) {
      if (f.type === ListFieldType.DATETIME) {
        // Exactly the time the person named (chunk 6 follow-up), beside the ranges.
        put(`${f.key}_at`, text(`${f.label} is exactly: ${valueHint(f)}`));
      }
      put(`${f.key}_from`, text(`${f.label} from: ${valueHint(f)}`));
      put(`${f.key}_to`, text(`${f.label} up to: ${valueHint(f)}`));
    }
  }
  const sortable = readableFields(list)
    .filter((f) => !f.privacy?.masked)
    .map((f) => f.key);
  properties.sort = choice(
    'Sort by this field; a leading - sorts high to low, latest first. Empty for the usual order',
    sortable.flatMap((key) => [key, `-${key}`]),
  );
  properties.limit = {
    type: 'integer',
    description: `How many entries to return, 1 to ${FIND_LIMIT_MAX}`,
    default: FIND_LIMIT_DEFAULT,
    minimum: 1,
    maximum: FIND_LIMIT_MAX,
  };
  const sums = fields
    .filter((f) => NUMERIC_TYPES.has(f.type))
    .map((f) => `sum_${f.key}`);
  properties.aggregate = choice(
    'count: how many entries match; sum_<field>: their total. Empty to list entries',
    ['count', ...sums],
  );
  return { type: 'object', properties };
}

/**
 * The fields create and update offer: the writable ones, except an optional choice that still
 * holds the ready-made examples (chunk 6b, item 30). "Make it yours" wasn't done, so those choices
 * aren't the business's: the assistant isn't given them and never reads them out, and the field
 * stays empty. A required one is always kept (none of the ready-made lists has one; a test says
 * so).
 */
export const offeredWriteFields = (list: ListView): FieldView[] =>
  writableFields(list).filter(
    (f) =>
      (f.required ||
        f.type !== ListFieldType.SELECT ||
        !stillExamples(selectValues(f))) &&
      // Q4 B13: offered as for_person instead.
      f !== bookedForField(list),
  );

/**
 * Q4 B13: the detail that holds who a booking is for when it's someone else ("Booked for",
 * "Patient name"): an optional text detail the assistant may fill, on a list tied to the person.
 * The entry's person stays the one who booked.
 */
export function bookedForField(list: ListView): FieldView | undefined {
  if (!hasPersonField(list)) return undefined;
  return writableFields(list).find(
    (f) =>
      !f.required &&
      f.type === ListFieldType.TEXT &&
      /booked.?for|patient|attendee|guest.?name|for.?whom/i.test(
        `${f.key} ${f.label}`,
      ),
  );
}

function writeSchema(
  list: ListView,
  update: boolean,
  dated: Map<string, 'date' | 'datetime'>,
): ListToolInputSchema {
  const properties: Record<string, ListToolProperty> = {};
  if (update) {
    properties.id = text(
      `The id of the entry to change, from find_${list.key}`,
    );
  }
  for (const f of offeredWriteFields(list)) {
    if (!(f.key in properties)) {
      properties[f.key] = valueProperty(f, update, dated);
    }
  }
  // Q4 G6 (Round 7 M1, Round 8 Vandrevala: the callback saved with no name, and the next chat
  // didn't know it): on a list tied to the person, the name they gave, kept as theirs.
  if (!update && hasPersonField(list) && !('person_name' in properties)) {
    properties.person_name = text(PERSON_NAME_DESCRIPTION);
  }
  // Q4 B13: a booking for someone else (a mother, a child) names them, in the list's own detail
  // for it; the person in the chat stays the one who booked.
  if (!update && bookedForField(list) && !('for_person' in properties)) {
    properties.for_person = text(FOR_PERSON_DESCRIPTION);
  }
  return { type: 'object', properties };
}

/** Model-facing (Q4 B13; in Q4-PROMPTS.md for review). */
export const FOR_PERSON_DESCRIPTION =
  "Only when the booking is for someone else (their mother, a child): that person's name. Ask for it if they haven't said it. Leave it empty when it's for the person in this chat.";

/** Model-facing (Q4 G6; in Q4-PROMPTS.md for review). */
export const PERSON_NAME_DESCRIPTION =
  "The person's name, if they gave it in this chat (never 'Try it' or a placeholder). Leave it empty otherwise.";

// ---- descriptions -------------------------------------------------------------------------------

const lower = (s: string): string =>
  s && s[0] !== s[0].toLowerCase() && s.slice(1) === s.slice(1).toLowerCase()
    ? s[0].toLowerCase() + s.slice(1)
    : s;

const joinOr = (items: string[]): string =>
  items.length <= 1
    ? (items[0] ?? '')
    : `${items.slice(0, -1).join(', ')} or ${items[items.length - 1]}`;

const joinAnd = (items: string[]): string =>
  items.length <= 1
    ? (items[0] ?? '')
    : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;

const human = (value: string): string => value.replace(/_/g, ' ');

const labelOf = (list: ListView, key: string): string =>
  list.fields.find((f) => f.key === key)?.label ?? key;

/** The sentences a list's rules add to a create or update description. */
function ruleSentences(
  list: ListView,
  names: Map<string, string>,
  kind: 'create' | 'update',
): string[] {
  const out: string[] = [];
  for (const rule of list.rules) {
    const config = rule.config as Record<string, unknown>;
    switch (rule.kind) {
      case ListConstraintKind.UNIQUE: {
        const fields = (config.fields as string[]) ?? [];
        out.push(
          `Fails with a reason if that ${joinAnd(
            fields.map((key) => lower(labelOf(list, key))),
          )} is already taken.`,
        );
        break;
      }
      case ListConstraintKind.CAPACITY: {
        const field = list.fields.find((f) => f.key === config.field);
        const target = field
          ? (names.get(relationTarget(field)) ?? field.label)
          : '';
        out.push(
          `Fails if the ${lower(target || 'entry')} is full.`.replace(
            /\s+/g,
            ' ',
          ),
        );
        break;
      }
      case ListConstraintKind.LIMIT_PER_PERSON:
        out.push(
          `Fails if the person already has ${String(config.max)} ${lower(list.name)}.`,
        );
        break;
      case ListConstraintKind.TRANSITIONS: {
        if (kind !== 'update') break;
        const t = config as unknown as TransitionsConfig;
        const moves = Object.entries(t.allowed ?? {})
          .filter(([, to]) => to?.length)
          .map(
            ([from, to]) => `from ${human(from)} to ${joinOr(to.map(human))}`,
          );
        if (moves.length) {
          out.push(`${labelOf(list, t.field)} can change ${moves.join('; ')}.`);
        }
        break;
      }
    }
  }
  return out;
}

/**
 * RX1 I1: the dated list a booking list books from (Booked sessions → Free times): the target of
 * its writable relation to a dated list. Undefined for any other list.
 */
export function bookedFrom(
  list: ListView,
  dated: Map<string, 'date' | 'datetime'>,
): string | undefined {
  const field = writableFields(list).find(
    (f) => f.type === ListFieldType.RELATION && dated.has(relationTarget(f)),
  );
  return field ? relationTarget(field) : undefined;
}

/**
 * RX1 I1: each list people book from, with the names of the lists booked into from it (Free times
 * → Booked sessions).
 */
export function bookedInto(lists: ListView[]): Map<string, string[]> {
  const dated = datedLists(lists);
  const out = new Map<string, string[]>();
  for (const list of lists) {
    if (list.deleted_at) continue;
    const from = bookedFrom(list, dated);
    if (from) out.set(from, [...(out.get(from) ?? []), list.name]);
  }
  return out;
}

function findDescription(
  list: ListView,
  names: Map<string, string> = new Map(),
  dated: Map<string, 'date' | 'datetime'> = new Map(),
  into: Map<string, string[]> = new Map(),
): string {
  // RX1 I1: on the helpline, "book a session" found Booked sessions (what's booked), never Free
  // times (what's free), and "nothing is free" went out after an empty look at the wrong list.
  const from = bookedFrom(list, dated);
  const fromLine = from
    ? ` These are bookings already made, never what’s free: to see what’s free to book, use ` +
      `find_${from}${names.get(from) ? ` (${names.get(from)})` : ''}.`
    : '';
  const intoNames = into.get(list.key) ?? [];
  const intoLine = intoNames.length
    ? ` This is what has places left to book into ${joinAnd(intoNames)}: use it whenever they ` +
      `ask what’s free to book or want to book.`
    : '';
  const fields = filterableFields(list);
  const labels = fields.slice(0, DESCRIBED_FILTERS).map((f) => lower(f.label));
  const summable = fields.find((f) => NUMERIC_TYPES.has(f.type));
  const exact = fields.find((f) => f.type === ListFieldType.DATETIME);
  const filter = labels.length ? ` Filter by ${joinAnd(labels)};` : '';
  // SV3-50: "when is the next career guidance, is it free?" was answered from the setup answers
  // in the information (no fee there) while the Events list held the date and ₹0.
  const holds =
    fields.length > 1
      ? ` Each entry holds its ${joinAnd(fields.map((f) => lower(f.label)))}: look here for ` +
        `when, where, what it costs or how many places an entry has, even when your ` +
        `information mentions it.`
      : '';
  return (
    `Look up entries in ${list.name}.${filter} returns up to ${FIND_LIMIT_MAX} ` +
    `matches as passages to cite, with the total. Use aggregate to count` +
    (summable ? ` or to add up ${lower(summable.label)}.` : '.') +
    (exact
      ? ` When the person named a time, use ${exact.key}_at to find exactly that time.`
      : '') +
    holds +
    intoLine +
    fromLine +
    // TF1 F9: "what did I book?" in a new chat asked for their name instead of looking.
    (hasPersonField(list)
      ? ' It returns only the entries of the person in this chat, so when they ask about their own ' +
        '("what did I book?", "my request", "cancel that"), call it first, with memory on or off; ' +
        'never ask for their name or phone to find them.' +
        // TF1 round 2 (Sahyog N-9): "the status of my pension application from March" is the
        // government's record, not this list's.
        ` It holds only what was made here, in ${list.name}: never a government or other ` +
        "organisation's record (a pension, a certificate, a court case). When they ask about one of " +
        "those, say you can't see it and where they can check (the office or portal in the " +
        "information), and don't list their other entries instead."
      : '')
  ).replace(/\.\s+returns/, '. Returns');
}

function createDescription(list: ListView, names: Map<string, string>): string {
  const person = hasPersonField(list) ? ' for the person in this chat' : '';
  const required = offeredWriteFields(list)
    .filter((f) => f.required)
    .map((f) => lower(f.label));
  // A list whose new entries wait for the team (Site visits) says so, so the assistant can say the
  // team will confirm; every other booking is made, and it mustn't say that (chunk 8a).
  const requested = list.fields.some(
    (f) =>
      f.type === ListFieldType.SELECT &&
      typeof f.default === 'string' &&
      /^(requested|pending)$/i.test(f.default),
  );
  return [
    `Add an entry to ${list.name}${person}.`,
    // TF1 round 2 (Saathi B-3): "only after they've confirmed it" read as "wait", so "Can someone
    // call me back tomorrow evening?" got facts instead of a card. Calling it writes nothing yet.
    `Call it as soon as they ask for one, in any words or language ("can someone call me back?", "put me down for Saturday", "mujhe call karo kal shaam", "मुझे कल शाम कॉल करो"): it writes nothing yet, it shows them the details to confirm. Don't ask whether they want it: asking was their yes to starting.`,
    required.length
      ? `Needs ${joinAnd(required)}; if one is missing the tool says which: ask for that one detail in one short question, then call it again.`
      : '',
    ...ruleSentences(list, names, 'create'),
    requested ? 'New entries start as requested: the team confirms them.' : '',
  ]
    .filter(Boolean)
    .join(' ');
}

function updateDescription(list: ListView, names: Map<string, string>): string {
  const whose = hasPersonField(list)
    ? ' that belongs to the person in this chat'
    : '';
  return [
    `Change an entry in ${list.name}${whose}; id comes from find_${list.key}.`,
    ...ruleSentences(list, names, 'update'),
  ]
    .filter(Boolean)
    .join(' ');
}

// ---- which tools a list has, and which a run gets -------------------------------------------

/**
 * Which lists are dated, for the confirmed-time check (chunk 6, widened in 5b §9): a list with a
 * live date-and-time field is `datetime` (Slots, Tables, Classes, Events), even when a date field
 * comes first; one with only a date is `date`. Read from the definition, so a list made from
 * scratch is marked the same way.
 */
export function datedLists(
  lists: ListView[],
): Map<string, 'date' | 'datetime'> {
  const out = new Map<string, 'date' | 'datetime'>();
  for (const list of lists) {
    const fields = live(list);
    if (fields.some((f) => f.type === ListFieldType.DATETIME)) {
      out.set(list.key, 'datetime');
    } else if (fields.some((f) => f.type === ListFieldType.DATE)) {
      out.set(list.key, 'date');
    }
  }
  return out;
}

/**
 * The tools one list generates, whatever the bot's abilities: find when the agent may read it,
 * create and update when it may write it and at least one field is writable.
 */
export function listToolDefinitions(
  list: ListView,
  names: Map<string, string> = new Map(),
  dated: Map<string, 'date' | 'datetime'> = new Map(),
  into: Map<string, string[]> = new Map(),
): ListToolDefinition[] {
  const out: ListToolDefinition[] = [];
  if (list.deleted_at) return out;
  const listName = list.name.trim();
  if (list.agent_read) {
    out.push({
      name: listToolName('find', list.key),
      description: findDescription(list, names, dated, into),
      input_schema: findSchema(list),
      kind: 'find',
      ...(listName ? { list_name: listName } : {}),
    });
  }
  if (writableFields(list).length) {
    out.push({
      name: listToolName('create', list.key),
      description: createDescription(list, names),
      input_schema: writeSchema(list, false, dated),
      kind: 'create',
      ...(listName ? { list_name: listName } : {}),
      ...(takesDetails(list) ? { takes_details: true } : {}),
      ...(passesOn(list) ? { passes_on: true } : {}),
    });
    out.push({
      name: listToolName('update', list.key),
      description: updateDescription(list, names),
      input_schema: writeSchema(list, true, dated),
      kind: 'update',
      ...(listName ? { list_name: listName } : {}),
    });
  }
  return out;
}

/**
 * TF1 B4: a list of requests (a callback, an application, an enquiry) whose status has
 * "withdrawn": the person may withdraw their own open one even while Change is Never.
 * RX1 I2: a booking list (Booked sessions) whose status has "cancelled", while the bot books into
 * it: the person may cancel their own booking. Moving it stays off. Either way, only when the
 * list's moves (if it has any) reach that state from somewhere.
 */
export function cancelStateOf(
  list: ListView,
  booksInto: boolean,
): string | undefined {
  if (!hasPersonField(list)) return undefined;
  const status = list.fields.find(
    (f) =>
      !f.archived_at && f.key === 'status' && f.type === ListFieldType.SELECT,
  );
  if (!status) return undefined;
  const values = selectValues(status as never).map(String);
  const moves = list.rules.find(
    (r) =>
      r.kind === ListConstraintKind.TRANSITIONS &&
      (r.config as { field?: unknown }).field === 'status',
  );
  const reached = (state: string): boolean =>
    !moves ||
    Object.values(
      (moves.config as unknown as TransitionsConfig).allowed ?? {},
    ).some((to) => (to ?? []).map(String).includes(state));
  // TF1 B4, unchanged: withdrawn needs nothing else.
  if (values.includes(WITHDRAWN)) return WITHDRAWN;
  if (values.includes(CANCELLED) && reached(CANCELLED) && booksInto) {
    return CANCELLED;
  }
  return undefined;
}

export function withdrawable(
  list: ListView,
  stored?: ChatbotSettingsOverride | null,
): boolean {
  return Boolean(
    cancelStateOf(
      list,
      abilityFor(stored, listToolName('create', list.key)) === 'do_it',
    ),
  );
}

export const WITHDRAWN = 'withdrawn';
export const CANCELLED = 'cancelled';

/**
 * TF1 B4: the change tool cut down to one thing, for a request list whose Change is Never: set
 * the person's own entry to withdrawn (RX1 I2: or a booking to cancelled). Nothing else can be
 * changed through it.
 */
export function withdrawOnlyDefinition(list: ListView): ListToolDefinition {
  const listName = list.name.trim();
  // Built only once the caller knows it's offered (`withdrawable`).
  const state = cancelStateOf(list, true) ?? WITHDRAWN;
  const cancels = state === CANCELLED;
  return {
    name: listToolName('update', list.key),
    description: cancels
      ? `Cancel an entry in ${list.name} that belongs to the person in this chat, when they ask ` +
        `to cancel it; id comes from find_${list.key}. Only after they've confirmed it. ` +
        `This can't change anything else, and can't move it to another time: for that, ` +
        `cancel it if they want, then book a new one.`
      : `Withdraw an entry in ${list.name} that belongs to the person in this chat, when they ask ` +
        `to cancel or withdraw it; id comes from find_${list.key}. Only after they've confirmed it. ` +
        `This can't change anything else: for any other change, offer to pass it to the team.`,
    input_schema: {
      type: 'object',
      properties: {
        id: text(
          `The id of the entry to ${cancels ? 'cancel' : 'withdraw'}, from find_${list.key}`,
        ),
        status: choice(`Always "${state}"`, [state]),
      },
    },
    kind: 'update',
    ...(listName ? { list_name: listName } : {}),
  };
}

export interface OfferedListTools {
  definitions: ListToolDefinition[];
  /** Tools the bot has on but that didn't fit under the cap. */
  omitted: string[];
}

/**
 * The list tools a run is offered: each live list's tools whose ability is `do_it`, in list order,
 * at most 12. `knowsPerson` false (WhatsApp before its contact is known): lists with a person field
 * are left out, since their tools could only find nothing and refuse every write.
 */
export function offeredListTools(
  lists: ListView[],
  stored: ChatbotSettingsOverride | null | undefined,
  { knowsPerson }: { knowsPerson: boolean },
): OfferedListTools {
  const names = new Map(lists.map((l) => [l.key, l.name]));
  const dated = datedLists(lists);
  const into = bookedInto(lists);
  const on = lists
    .filter((list) => knowsPerson || !hasPersonField(list))
    .flatMap((list) =>
      withPlaybook(
        list,
        listToolDefinitions(list, names, dated, into).flatMap((def) =>
          abilityFor(stored, def.name) === 'do_it'
            ? [def]
            : // TF1 B4: Change is Never, but a request can still be withdrawn by its person.
              def.kind === 'update' && withdrawable(list, stored)
              ? [withdrawOnlyDefinition(list)]
              : [],
        ),
      ),
    );
  return {
    definitions: on.slice(0, MAX_LIST_TOOLS),
    omitted: on.slice(MAX_LIST_TOOLS).map((def) => def.name),
  };
}

/**
 * A list's offered tools with its playbook and the owner's line (Q3-fast Part 2b). The playbook
 * follows what the tools that are on can do, so a list whose writes are at Never is reference.
 */
export function withPlaybook(
  list: ListView,
  defs: ListToolDefinition[],
): ListToolDefinition[] {
  const playbook = playbookOf(list, defs);
  const instruction = String(
    (list.settings as { instruction?: unknown } | null)?.instruction ?? '',
  )
    .trim()
    .slice(0, MAX_LIST_INSTRUCTION);
  return defs.map((def) => ({
    ...def,
    ...(playbook ? { playbook } : {}),
    ...(playbook && instruction ? { instruction } : {}),
  }));
}

export function playbookOf(
  list: ListView,
  defs: ListToolDefinition[],
): ListPlaybook | undefined {
  if (!defs.length) return undefined;
  const create = defs.find((def) => def.kind === 'create');
  const books =
    create &&
    Object.values(create.input_schema.properties).some(
      (property) => (property as { dated?: unknown }).dated,
    );
  if (books) return 'booking';
  if (create?.takes_details) return 'details';
  if (hasPersonField(list) && defs.some((def) => def.kind === 'update')) {
    return 'orders';
  }
  if (defs.every((def) => def.kind === 'find')) return 'reference';
  return undefined;
}

// ---- input ---------------------------------------------------------------------------------------

/**
 * A call's input, checked against the tool's schema: only its properties, strings where it says
 * string, an enum value where it has one, a whole limit in range. Empty values are dropped: an
 * empty default means "not given".
 */
export function parseListToolInput(
  def: ListToolDefinition,
  input: Record<string, unknown>,
): Record<string, string | number> {
  const { properties } = def.input_schema;
  const unknown = Object.keys(input).filter((key) => !(key in properties));
  if (unknown.length) {
    throw new BadRequestException(`Unknown fields: ${unknown.join(', ')}`);
  }
  const out: Record<string, string | number> = {};
  for (const [key, value] of Object.entries(input)) {
    const property = properties[key];
    if (value === null || value === undefined || value === '') continue;
    if (property.type === 'integer') {
      if (
        typeof value !== 'number' ||
        !Number.isInteger(value) ||
        value < (property.minimum ?? -Infinity) ||
        value > (property.maximum ?? Infinity)
      ) {
        throw new BadRequestException(
          `${key} must be a whole number from ${property.minimum} to ${property.maximum}`,
        );
      }
      out[key] = value;
      continue;
    }
    if (typeof value !== 'string') {
      throw new BadRequestException(`${key} must be text`);
    }
    if (property.enum && !property.enum.includes(value)) {
      throw new BadRequestException(`${key} must be one of the listed values`);
    }
    out[key] = value.trim();
    if (out[key] === '') delete out[key];
  }
  return out;
}

/** A number as the model sent it ("85,00,000", " 50 "), or the text as it was if it isn't one. */
function numberOr(value: string): number | string {
  const n = Number(value.replace(/[,\s_]/g, ''));
  return value.trim() !== '' && Number.isFinite(n) ? n : value;
}

/** A value for one field, from the model's text: numbers and yes/no become their type. */
function fieldValue(f: FieldView, value: string): unknown {
  if (NUMERIC_TYPES.has(f.type)) return numberOr(value);
  if (f.type === ListFieldType.BOOLEAN) {
    return value === 'yes' ? true : value === 'no' ? false : value;
  }
  return value;
}

/** find's input as a query for the engine. */
export function toListQuery(
  list: ListView,
  input: Record<string, string | number>,
): ListQuery {
  const filters: ListFilter[] = [];
  for (const f of filterableFields(list)) {
    const eq = input[f.key];
    if (
      eq !== undefined &&
      (f.type === ListFieldType.SELECT ||
        f.type === ListFieldType.BOOLEAN ||
        f.type === ListFieldType.RELATION)
    ) {
      filters.push({
        field: f.key,
        op: 'eq',
        value: fieldValue(f, String(eq)),
      });
    }
    const contains = input[`${f.key}_contains`];
    if (contains !== undefined && CONTAINS_TYPES.has(f.type)) {
      filters.push({ field: f.key, op: 'contains', value: String(contains) });
    }
    const at = input[`${f.key}_at`];
    if (at !== undefined && f.type === ListFieldType.DATETIME) {
      // Exactly that instant, whatever its written form: from and to the same time.
      const value = fieldValue(f, String(at));
      filters.push({ field: f.key, op: 'from', value });
      filters.push({ field: f.key, op: 'to', value });
    }
    for (const op of ['from', 'to'] as const) {
      const bound = input[`${f.key}_${op}`];
      if (bound !== undefined && RANGE_TYPES.has(f.type)) {
        filters.push({ field: f.key, op, value: fieldValue(f, String(bound)) });
      }
    }
  }
  const aggregate = input.aggregate as string | undefined;
  const asked = (input.limit as number | undefined) ?? FIND_LIMIT_DEFAULT;
  const overTimes = filters.some(
    (f) =>
      (f.op === 'from' || f.op === 'to') &&
      list.fields.some(
        (field) =>
          field.key === f.field &&
          (field.type === ListFieldType.DATETIME ||
            field.type === ListFieldType.DATE),
      ),
  );
  return {
    filters,
    ...(input.sort ? { sort: String(input.sort) } : {}),
    limit: overTimes ? Math.max(asked, FIND_LIMIT_DAY) : asked,
    ...(aggregate
      ? {
          aggregate:
            aggregate === 'count'
              ? 'count'
              : `sum:${aggregate.slice('sum_'.length)}`,
        }
      : {}),
  };
}

/** create's or update's input as record data (update's `id` taken out). */
export function toListData(
  list: ListView,
  input: Record<string, string | number>,
): Record<string, unknown> {
  const data: Record<string, unknown> = {};
  for (const f of writableFields(list)) {
    const value = input[f.key];
    if (value !== undefined) data[f.key] = fieldValue(f, String(value));
  }
  return data;
}

// ---- results ------------------------------------------------------------------------------------

/**
 * One record as the agent reads it: a passage titled "{list}: {record title}", its id (which the
 * agent passes to update or a relation) and its readable fields as "label: value" lines, masked
 * where the definition says so (the engine already masked them). Cited like a document passage.
 */
export interface RecordPassage {
  record_id: string;
  list: string;
  title: string;
  record_title: string;
  text: string;
}

export function recordPassage(
  list: ListView,
  record: ListRecordView,
): RecordPassage {
  const lines = [`id: ${record.id}`];
  for (const f of readableFields(list)) {
    const value = record.display?.[f.key];
    if (value !== undefined && value !== null && value !== '') {
      lines.push(`${f.label}: ${value}`);
    }
  }
  // FX1 N19: the live count, so a place still free is never read as "full".
  if (typeof record.places_left === 'number') {
    lines.push(`Places left now: ${record.places_left}`);
  }
  return {
    record_id: record.id,
    list: list.name,
    title: `${list.name}: ${record.title}`,
    record_title: record.title,
    text: lines.join('\n'),
  };
}

/** Where a business is when its assistant hasn't said (chunk 6b): the pilots are in India. */
export const DEFAULT_TIME_ZONE = 'Asia/Kolkata';

/** Whether `zone` is an IANA time zone this runtime knows. */
export function isTimeZone(zone: unknown): zone is string {
  if (typeof zone !== 'string' || !zone.trim()) return false;
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}

/**
 * Where the assistant's business is (chunk 6b, item 9): its own Time zone setting, else the
 * hand-over hours' zone (what pilots set before 6b), else Asia/Kolkata. Lists, `{today}`, Repeat
 * weekly, the time check and memory's dates all use it. Hand-over hours keep their own zone.
 */
export function assistantZone(
  settings:
    | {
        timeZone?: unknown;
        handover?: { hours?: { timeZone?: unknown } | null } | null;
      }
    | null
    | undefined,
): string {
  if (isTimeZone(settings?.timeZone)) return settings!.timeZone as string;
  const hours = settings?.handover?.hours?.timeZone;
  return isTimeZone(hours) ? hours : DEFAULT_TIME_ZONE;
}

const INDIA_TIME_ZONES = new Set(['Asia/Kolkata', 'Asia/Calcutta']);

/**
 * Whether an assistant is in India, by its time zone (`assistantZone`): its crisis replies then
 * carry 112 and Tele-MANAS 14416 (`fixedCrisisInformation`). One with no zone set is in India,
 * like every other default here. Takes the chatbot's own settings (the `chatbots.settings` row).
 */
export function isIndiaAssistant(settings: unknown): boolean {
  return INDIA_TIME_ZONES.has(
    assistantZone((settings ?? null) as Parameters<typeof assistantZone>[0]),
  );
}

/**
 * Today where the business is, for the lists section (chunk 6): "Saturday 14 Nov 2026, 11:58
 * (Asia/Kolkata, UTC+05:30)". The agent works out "Thursday" or "tomorrow" from it, and writes
 * date-times with the offset. An unknown time zone falls back to the default.
 */
export function todayFor(now: Date, timeZone = DEFAULT_TIME_ZONE): string {
  let zone = timeZone;
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: zone });
  } catch {
    zone = DEFAULT_TIME_ZONE;
  }
  const part = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('en-GB', { timeZone: zone, ...options }).format(
      now,
    );
  const date = part({
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).replace(',', '');
  const time = part({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const offset =
    new Intl.DateTimeFormat('en-GB', {
      timeZone: zone,
      timeZoneName: 'longOffset',
    })
      .formatToParts(now)
      .find((p) => p.type === 'timeZoneName')
      ?.value.replace('GMT', 'UTC') || 'UTC';
  return `${date}, ${time} (${zone}, ${offset === 'UTC' ? 'UTC+00:00' : offset})`;
}

/** Copy deck §26: what a reply says when a run fails after a list write was done. */
export const listDoneLine = (recordTitle: string, list: string): string =>
  `Done: ${recordTitle} in ${list}.`;

/**
 * A change that set a status, said as that status (chunk 8a): "Cancelled: Thu 19 Nov 2026, 19:00
 * in Appointments." The status as the list shows it: `_` as a space, a capital first letter.
 */
export const listStatusLine = (
  status: string,
  recordTitle: string,
  list: string,
): string => {
  const said = status.replace(/_/g, ' ').trim();
  return `${said.charAt(0).toUpperCase()}${said.slice(1)}: ${recordTitle} in ${list}.`;
};
