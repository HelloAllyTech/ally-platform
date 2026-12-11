import { HttpException } from '@nestjs/common';
import { configField } from '../../assistant-copilot/config/config-fields';
import { mergeFor } from '../../assistant-copilot/config/lever-merges';
import { leverEntry } from '../../assistant-copilot/levers/lever-catalogue';
import { parseValue } from '../../assistant-copilot/service/config-registry.service';
import {
  LEVER_KEYS,
  isLever,
  type Lever,
  type LeverKey,
  type LeverPhase,
  type LeverValue,
} from '../../assistant-copilot/levers/lever.types';
import { PurposeId } from '../../bot-draft/enum/bot-draft.enum';
import { packFor } from '../../bot-draft/safety-pack/safety-packs';
import { noticeKeepsMeaning } from '../safety/chat-notice';
import { ageCheckProblem } from '../age-check/age-check';
import type { UseCaseTemplate } from './templates';

/**
 * Good Bots: lever presets a template carries (`UseCaseTemplate.levers`), keyed by lever catalogue
 * key (`assistant-copilot/levers/lever-catalogue.ts`), each value in that lever's `value` shape.
 *
 * A template presets how a bot behaves, never what belongs to one organisation: so only the levers
 * in `TEMPLATE_LEVERS` may be preset. Its name, documents, helplines, people, WhatsApp, look,
 * budget and model are each organisation's own; its instructions, lists, session steps, safety
 * pack and check-ups are template fields of their own already.
 *
 * A live lever's preset is written through the config registry when the template is installed
 * (`assistant-copilot/templates/template-lever.service.ts`), so it meets every check a builder's
 * change meets. A planned lever's preset is kept on the template, and applied once its phase ships.
 */
export type TemplateLevers = Partial<Record<LeverKey, unknown>>;

/** The levers a template may preset. */
export const TEMPLATE_LEVERS: readonly LeverKey[] = [
  // about
  'greeting',
  'how_it_sounds',
  'languages',
  'who_its_for',
  // knowledge
  'always_read',
  'exact_answers',
  'how_much_it_reads',
  // answers
  'own_rules',
  'topics_to_avoid',
  'answer_mode',
  'when_it_doesnt_know',
  'reply_style',
  'voice_replies',
  'suggested_questions',
  // conversations
  'session_library',
  // Not practice_step: a practice step is a step in the session script, which is a template
  // field of its own, so a template carries it there.
  'opening_questions',
  'follow_ups',
  'reminders',
  'commands',
  // safety and privacy
  'risk_ladder',
  'age_check',
  'audience_age',
  'start_notice',
  'what_it_keeps',
  'run_mode',
  // channels
  'who_can_chat',
  'fixed_messages',
  // running
  'success_measure',
  'feedback_from_people',
];

/**
 * In a `parts` value, `floor: true` makes the template's value a minimum an organisation can't go
 * below. Only on a lever whose catalogue entry has a template floor (`age_check`).
 */
export const FLOOR_MARK = 'floor';

export interface TemplateLeverIssue {
  severity: 'error' | 'warning';
  path: string;
  message: string;
}

/** A live lever's preset, ready for the registry. */
export interface TemplateLeverWrite {
  key: LeverKey;
  label: string;
  /** The registry field that writes it (its own first field: a merged lever's main field). */
  field: string;
  value: unknown;
  /** Its control class: `confirm` and `floor_bound` levers ask first on a bot that exists. */
  asksFirst: boolean;
}

/** A planned lever's preset, kept until its phase ships. */
export interface TemplateLeverLater {
  key: LeverKey;
  label: string;
  phase: LeverPhase;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const ALLOWED = new Set<string>(TEMPLATE_LEVERS);
const KNOWN = new Set<string>(LEVER_KEYS);

/** A value's problems against a lever's value shape, as messages. */
function shapeProblems(
  shape: LeverValue,
  value: unknown,
  label: string,
  allowFloor: boolean,
): string[] {
  switch (shape.kind) {
    case 'boolean':
      return typeof value === 'boolean' ? [] : [`${label} is true or false.`];
    case 'choice':
      return typeof value === 'string' && shape.values.includes(value)
        ? []
        : [`${label} is one of: ${shape.values.join(', ')}.`];
    case 'number':
      return typeof value === 'number' &&
        Number.isFinite(value) &&
        value >= shape.min &&
        value <= shape.max
        ? []
        : [`${label} is a number from ${shape.min} to ${shape.max}.`];
    case 'text':
      if (typeof value !== 'string') return [`${label} is text.`];
      return value.length > shape.maxChars
        ? [`${label} can be at most ${shape.maxChars} characters.`]
        : [];
    case 'list': {
      if (!Array.isArray(value)) return [`${label} is a list.`];
      if (value.length > shape.maxItems) {
        return [`${label} can have at most ${shape.maxItems} items.`];
      }
      if (shape.item === 'record') {
        return value.every(isRecord)
          ? []
          : [`Each item of ${label.toLowerCase()} is a record.`];
      }
      const bad = value.findIndex(
        (item) =>
          typeof item !== 'string' ||
          !item.trim() ||
          (shape.maxCharsEach !== undefined &&
            item.length > shape.maxCharsEach),
      );
      return bad < 0
        ? []
        : [
            shape.maxCharsEach !== undefined
              ? `Item ${bad + 1} of ${label.toLowerCase()} needs text of at most ${shape.maxCharsEach} characters.`
              : `Item ${bad + 1} of ${label.toLowerCase()} needs text.`,
          ];
    }
    case 'parts': {
      if (!isRecord(value)) return [`${label} is a set of named parts.`];
      const out: string[] = [];
      for (const [part, partValue] of Object.entries(value)) {
        if (part === FLOOR_MARK) {
          if (!allowFloor) {
            out.push(`A template can’t make ${label.toLowerCase()} a floor.`);
          } else if (partValue !== true) {
            out.push(`${label}: a floor is marked floor: true.`);
          }
          continue;
        }
        const partShape = shape.parts[part];
        if (!partShape) {
          out.push(
            `${label} has no part “${part}”. Its parts: ${Object.keys(shape.parts).join(', ')}.`,
          );
          continue;
        }
        out.push(
          ...shapeProblems(partShape, partValue, `${label}: ${part}`, false),
        );
      }
      return out;
    }
    case 'collection':
      if (!Array.isArray(value)) return [`${label} is a list.`];
      return shape.maxItems !== undefined && value.length > shape.maxItems
        ? [`${label} can have at most ${shape.maxItems} items.`]
        : [];
  }
}

const templateFloor = (lever: Readonly<Lever>) =>
  (lever.floors ?? []).some((f) => f.setBy === 'template');

/**
 * What is wrong with a template's lever presets. Errors block publishing: an unknown, retired or
 * organisation-only lever, a value of the wrong shape, a start notice the platform would refuse,
 * a success measure the template can't give. A planned lever is a warning: kept, applied later.
 */
export function templateLeverIssues(
  t: Record<string, unknown>,
): TemplateLeverIssue[] {
  const issues: TemplateLeverIssue[] = [];
  const err = (path: string, message: string) =>
    issues.push({ severity: 'error', path, message });
  const warn = (path: string, message: string) =>
    issues.push({ severity: 'warning', path, message });
  const levers = t.levers;
  if (levers === undefined) return issues;
  if (!isRecord(levers)) {
    err('levers', 'Levers are a set of lever names and their values.');
    return issues;
  }
  for (const [key, value] of Object.entries(levers)) {
    const path = `levers.${key}`;
    const entry = KNOWN.has(key) ? leverEntry(key as LeverKey) : undefined;
    if (!entry) {
      err(path, `There is no lever called “${key}”.`);
      continue;
    }
    if (entry.status.kind === 'merged_into') {
      err(
        path,
        `${entry.label} is now part of “${leverEntry(entry.status.into)?.label ?? entry.status.into}”: set that instead.`,
      );
      continue;
    }
    if (entry.status.kind === 'cut') {
      err(path, `${entry.label} was removed. ${entry.status.instead}`);
      continue;
    }
    if (!isLever(entry)) continue;
    if (!ALLOWED.has(key)) {
      err(
        path,
        `A template can’t preset ${entry.label.toLowerCase()}: it is each organisation’s own, or a template field of its own.`,
      );
      continue;
    }
    for (const message of shapeProblems(
      entry.value,
      value,
      entry.label,
      templateFloor(entry),
    )) {
      err(path, message);
    }
    if (entry.status.kind === 'planned') {
      warn(
        path,
        `${entry.label} isn’t built yet (phase ${entry.status.phase}): it is kept on the template and applied once it is.`,
      );
    }
  }

  // Rules the registry would refuse at install, said here so staff see them before publishing.
  const pack = typeof t.pack === 'string' ? packFor(t.pack as never) : null;
  const notice = levers.start_notice;
  if (typeof notice === 'string' && notice.trim()) {
    if (pack?.disclaimer && !notice.includes(pack.disclaimer)) {
      err(
        'levers.start_notice',
        `With this safety pack the start notice must include its own words: “${pack.disclaimer}”`,
      );
    }
    if (!noticeKeepsMeaning(notice)) {
      err(
        'levers.start_notice',
        'The start notice must still say an AI answers and people may read the chat.',
      );
    }
  }
  const measure = levers.success_measure;
  const lists = Array.isArray(t.lists) ? t.lists : [];
  if (measure === 'session_finished' && t.purpose !== PurposeId.SESSION) {
    err(
      'levers.success_measure',
      'Session finished is only for a guided-session template.',
    );
  }
  if (
    measure === 'booked' &&
    !lists.some((l) => isRecord(l) && l.create === 'do_it')
  ) {
    err(
      'levers.success_measure',
      'Booked needs a list the bot can add entries to.',
    );
  }
  if (measure === 'rated_helpful') {
    warn(
      'levers.success_measure',
      'Rated helpful works once feedback from people is built; until then the suggested measure is used.',
    );
  }
  // Scripted only and Safety only are switches for a running good bot (Ally can force one); a
  // template that set one would start every new bot unable to answer.
  if ('run_mode' in levers && levers.run_mode !== 'normal') {
    err(
      'levers.run_mode',
      'A template leaves Run mode at normal. Scripted only and Safety only are for a good bot that is running.',
    );
  }
  // Good Bots phase 5: an age check that is on must say its minimum age and agree with who the
  // template serves. One that serves under-18s leaves it off: on a bot whose people include
  // under-18s, only its owner turns an age check on (`templateLeverService.apply` keeps to it too).
  const age = levers.age_check;
  if (isRecord(age) && age.on === true) {
    const value = Object.fromEntries(
      Object.entries(age).filter(([part]) => part !== FLOOR_MARK),
    );
    const problem = ageCheckProblem(value);
    // COPY: needs approval (both messages below)
    if (problem) {
      err('levers.age_check', problem);
    } else if (levers.audience_age === 'includes_minors') {
      err(
        'levers.age_check',
        'A template that serves under-18s leaves the age check off: only a good bot’s owner can turn one on for people under 18.',
      );
    } else if (
      levers.audience_age === 'adults' &&
      (value.minimumAge as number) < 18
    ) {
      err(
        'levers.age_check',
        'An adults-only template’s age check turns away everyone under 18: set the minimum age to 18 or more.',
      );
    }
  }
  // Last, each live preset through the registry's own write, unless a rule above already refused
  // it: the catalogue's shape and the write can disagree (follow-ups was a list to the one and a
  // record to the other).
  const failed = new Set(
    issues.filter((i) => i.severity === 'error').map((i) => i.path),
  );
  const { writes } = templateLeverPlan(
    { levers: levers as TemplateLevers },
    'Organisation',
  );
  for (const write of writes) {
    const path = `levers.${write.key}`;
    if (failed.has(path)) continue;
    const problem = liveWriteProblem(write);
    if (problem) {
      err(
        path,
        `${write.label} would be refused when a good bot is made: ${problem}`,
      );
    }
  }
  return issues;
}

/** Every string in a value with `{name}` made the organisation's name. */
export function withName<T>(value: T, name: string): T {
  const walk = (v: unknown): unknown =>
    typeof v === 'string'
      ? v.replace(/\{name\}/g, name)
      : Array.isArray(v)
        ? v.map(walk)
        : isRecord(v)
          ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]))
          : v;
  return walk(value) as T;
}

/**
 * A template's presets split for install: the live ones as registry writes, the planned ones kept
 * for later. Presets a template may not carry are dropped (a published template has passed
 * `templateLeverIssues`, so there are none).
 */
export function templateLeverPlan(
  template: Pick<UseCaseTemplate, 'levers'>,
  name: string,
): { writes: TemplateLeverWrite[]; later: TemplateLeverLater[] } {
  const writes: TemplateLeverWrite[] = [];
  const later: TemplateLeverLater[] = [];
  for (const key of TEMPLATE_LEVERS) {
    if (!template.levers || !(key in template.levers)) continue;
    const entry = leverEntry(key);
    if (!entry || !isLever(entry)) continue;
    if (entry.status.kind === 'planned') {
      later.push({ key, label: entry.label, phase: entry.status.phase });
      continue;
    }
    const [field] = entry.status.fields;
    if (!field) continue;
    const raw = template.levers[key];
    // The floor mark is the template's, not part of the value the registry stores.
    const value = isRecord(raw)
      ? Object.fromEntries(
          Object.entries(raw).filter(([part]) => part !== FLOOR_MARK),
        )
      : raw;
    writes.push({
      key,
      label: entry.label,
      field,
      value: withName(value, name),
      asksFirst:
        entry.control.class === 'confirm' ||
        entry.control.class === 'floor_bound',
    });
  }
  return { writes, later };
}

/**
 * Why the registry would refuse a live preset's write, or null: its value split into its fields by
 * the lever's merge, and each field's value parsed as a write of that field parses it. Checked on a
 * bot with nothing set; a check against the bot's own values (the owner and confirm rules) is the
 * install's.
 */
export function liveWriteProblem(
  write: Pick<TemplateLeverWrite, 'field' | 'value'>,
): string | null {
  if (!configField(write.field)) return null;
  try {
    const merge = mergeFor(write.field);
    const parts: [string, unknown][] = merge
      ? Object.entries(merge.split(write.value, {}, { live: false }))
      : [[write.field, write.value]];
    for (const [name, part] of parts) {
      const field = configField(name);
      if (field) parseValue(field, part);
    }
    return null;
  } catch (e) {
    const said =
      e instanceof HttpException
        ? (e.getResponse() as { message?: unknown }).message
        : (e as Error).message;
    return Array.isArray(said) ? said.join(' ') : String(said ?? 'refused');
  }
}

/** What an install did with a template's presets (`InstallResult.levers`). */
export interface TemplateLeverOutcome {
  /** Written through the registry; each is in the History with its Undo. */
  applied: { key: LeverKey; label: string }[];
  /** Already set this way. */
  same: { key: LeverKey; label: string }[];
  /** On a bot that exists: something its builder set is kept, never replaced. */
  kept: { key: LeverKey; label: string }[];
  /** On a bot that exists: a lever that asks first, offered, not written. */
  toConfirm: { key: LeverKey; label: string; field: string; value: unknown }[];
  /** Refused by the registry's own checks, with its reason. Never forced. */
  refused: { key: LeverKey; label: string; message: string }[];
  /** Not built yet: kept on the template for its phase. */
  later: TemplateLeverLater[];
}

/** What an install hands the lever applier (registered by the copilot module, which owns the registry). */
export interface TemplateLeverInstall {
  chatbotId: string;
  template: UseCaseTemplate;
  userId: number;
  /** A new bot in setup (everything applied) or a bot that exists (nothing it has is replaced). */
  setup: boolean;
  /** The organisation's name, for `{name}`. */
  name: string;
}

export type TemplateLeverApplier = (
  install: TemplateLeverInstall,
) => Promise<TemplateLeverOutcome>;

/** Reads a bot's template-safe lever values, for "save a bot as a template". */
export type TemplateLeverReader = (
  chatbotId: string,
) => Promise<TemplateLevers>;

/**
 * Levers a bot's own value isn't copied from when it is saved as a template: who can use it, its
 * exact answers and the documents it always reads are its organisation's.
 */
export const NOT_FROM_A_BOT: ReadonlySet<LeverKey> = new Set<LeverKey>([
  'who_can_chat',
  'exact_answers',
  'always_read',
]);

/** Nothing set: no value, blank text, an empty list, or a set of parts none of which is set. */
const isEmpty = (v: unknown): boolean =>
  v === null ||
  v === undefined ||
  (typeof v === 'string' && !v.trim()) ||
  (Array.isArray(v) && v.length === 0) ||
  (isRecord(v) && Object.values(v).every(isEmpty));

/**
 * Levers whose default is a choice an author makes, not what a bot does before it is set: for
 * these a stored value equal to the default is the author's and is kept. Feedback's default (asks
 * after neither) turns off the chat page's thumbs, which ask while it is unset; "When it doesn't
 * know" unset replies with its own words, while its default offers a person.
 */
const DEFAULT_IS_A_CHOICE: ReadonlySet<LeverKey> = new Set<LeverKey>([
  'feedback_from_people',
  'when_it_doesnt_know',
]);

const same = (a: unknown, b: unknown): boolean =>
  JSON.stringify(a) === JSON.stringify(b);

/**
 * Whether a preset is already the bot's value: for a set of parts, each part the preset names
 * matches (a merged lever's write changes only the parts it names).
 */
export function alreadySet(current: unknown, next: unknown): boolean {
  if (isRecord(next) && isRecord(current)) {
    return Object.entries(next).every(([k, v]) => same(current[k], v));
  }
  return same(current, next);
}

/** Whether a bot's value is still its starting one: empty, or the lever's default value. */
export function untouched(key: LeverKey, current: unknown): boolean {
  if (isEmpty(current)) return true;
  if (DEFAULT_IS_A_CHOICE.has(key)) return false;
  const entry = leverEntry(key);
  if (!entry || !isLever(entry) || !('value' in entry.default)) return false;
  return alreadySet(current, entry.default.value);
}

/** A bot's lever values as a template keeps them: template-safe, set, and its name made `{name}`. */
export function templateLeversFromBot(
  values: Partial<Record<LeverKey, unknown>>,
): TemplateLevers {
  const out: TemplateLevers = {};
  for (const key of TEMPLATE_LEVERS) {
    if (NOT_FROM_A_BOT.has(key) || !(key in values)) continue;
    const value = values[key];
    if (untouched(key, value)) continue;
    out[key] = value;
  }
  return out;
}

/** One lever a template may preset, as the Templates admin editor shows it. */
export interface TemplateLeverMeta {
  key: LeverKey;
  label: string;
  group: string;
  /** Its visible effect, in one sentence. */
  changes: string;
  value: LeverValue;
  /** Live (applied at install) or planned (kept until its phase). */
  status: 'live' | 'planned';
  phase: LeverPhase | null;
  /** On a bot that exists it is offered, not written. */
  asks_first: boolean;
  /** A template may make its value a floor. */
  floor: boolean;
}

export function templateLeverMeta(): TemplateLeverMeta[] {
  return TEMPLATE_LEVERS.flatMap((key) => {
    const entry = leverEntry(key);
    if (!entry || !isLever(entry)) return [];
    return [
      {
        key,
        label: entry.label,
        group: entry.group,
        changes: entry.changes,
        value: entry.value,
        status: entry.status.kind === 'planned' ? 'planned' : 'live',
        phase: entry.status.kind === 'planned' ? entry.status.phase : null,
        asks_first:
          entry.control.class === 'confirm' ||
          entry.control.class === 'floor_bound',
        floor: templateFloor(entry),
      },
    ];
  });
}
