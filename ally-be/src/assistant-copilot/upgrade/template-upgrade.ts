import { PurposeId } from '../../bot-draft/enum/bot-draft.enum';
import { realName } from '../../bot-draft/name-placeholders';
import {
  librarySessionVersionOf,
  STEP_GUIDE,
} from '../../bot-draft/templates/library-session-templates';
import { libraryTemplateById } from '../../bot-draft/templates/library-templates';
import type { SessionScript } from '../../chatbot/sessions/session-script';
import {
  SESSION_TEMPLATE_VERSION,
  scriptWithName,
  sessionVersionOf,
} from '../../chatbot/templates/session-templates';
import {
  templateById,
  type UseCaseTemplate,
} from '../../chatbot/templates/templates';
import { CONFIG_FIELDS } from '../config/config-fields';

/**
 * SS1 S10, the one-click upgrade: an assistant set up from a single-session template before guided
 * sessions (v1) becomes the guided-session version (v3). Pure: what would change and what the owner
 * chooses. The service reads the assistant and writes each part through the config registry, so
 * every part has its before value in History and can be undone on its own.
 *
 * A part the owner never edited is replaced: inside their text, when the template's text is still
 * there. A part they edited is shown beside the new text, and they choose; without a choice their
 * own text stays. Setup answers, contacts, languages, channels and lists are never touched, and no
 * document is removed (the step guide is named in a note: the session holds the steps now).
 */

/** The parts an upgrade may change, in the order they are written. */
export const UPGRADE_PARTS = [
  'session',
  'purpose',
  'alwaysRead',
  'instructions',
  'introduction',
  'tone',
  'extraNever',
] as const;
export type UpgradePart = (typeof UPGRADE_PARTS)[number];

export type UpgradeChoice = 'keep' | 'new';

/** A `chatbot_template_installs` row, newest first. */
export interface InstallRow {
  templateId: string;
  templateVersion: number | null;
  templateKind: 'code' | 'library';
  setupAnswers: Record<string, unknown>;
}

interface TemplateTexts {
  instructions: string;
  introduction: string | null;
  tone: string | null;
  rules: string[];
}

/** The template an assistant came from, then and now. */
export interface UpgradeSource {
  kind: 'code' | 'library';
  templateId: string;
  /** The use-case template it is built on: its starter checkup. */
  base: UseCaseTemplate;
  nextBase: UseCaseTemplate;
  name: string;
  from: number;
  to: number;
  setupAnswers: Record<string, unknown>;
  old: TemplateTexts;
  next: TemplateTexts;
  script: SessionScript;
  alwaysReadTitles: string[];
}

/** What the assistant has now. */
export interface UpgradeCurrent {
  assistantName: string;
  purpose: string | null;
  session: unknown;
  alwaysRead: string[] | null;
  instructions: string;
  introduction: string;
  tone: string;
  extraNever: string[];
}

export interface UpgradeChange {
  part: UpgradePart;
  label: string;
  current: unknown;
  next: unknown;
  /** The owner changed it from the template's text: they choose which to keep. */
  edited: boolean;
}

export interface UpgradePlan {
  changes: UpgradeChange[];
  notes: string[];
}

/** The newest install of a single-session template, as v1 and as its guided-session version. */
export function upgradeSourceFor(rows: InstallRow[]): UpgradeSource | null {
  for (const row of rows) {
    const source =
      row.templateKind === 'library' ? librarySource(row) : codeSource(row);
    if (source) return source;
  }
  return null;
}

function librarySource(row: InstallRow): UpgradeSource | null {
  const old = libraryTemplateById(row.templateId);
  const next = old ? librarySessionVersionOf(old) : null;
  const base = old ? templateById(old.base) : undefined;
  const nextBase = base ? sessionVersionOf(base) : null;
  if (!old || !next || !base || !nextBase?.session) return null;
  return {
    kind: 'library',
    templateId: old.id,
    base,
    nextBase,
    name: old.name,
    from: row.templateVersion ?? old.version,
    to: next.version,
    setupAnswers: row.setupAnswers ?? {},
    old: {
      instructions: old.persona.instructions,
      introduction: old.persona.greeting,
      tone: old.persona.tone,
      rules: old.rules,
    },
    next: {
      instructions: next.persona.instructions,
      introduction: next.persona.greeting,
      tone: next.persona.tone,
      rules: next.rules,
    },
    script: nextBase.session,
    alwaysReadTitles: next.alwaysRead ?? [],
  };
}

function codeSource(row: InstallRow): UpgradeSource | null {
  const base = templateById(row.templateId);
  const nextBase = base ? sessionVersionOf(base) : null;
  if (!base || !nextBase?.session) return null;
  return {
    kind: 'code',
    templateId: base.id,
    base,
    nextBase,
    name: base.name,
    // A built-in template's install has no version: the first one.
    from: row.templateVersion ?? 1,
    to: SESSION_TEMPLATE_VERSION,
    setupAnswers: row.setupAnswers ?? {},
    old: {
      instructions: base.instructions,
      introduction: null,
      tone: null,
      rules: [],
    },
    next: {
      instructions: nextBase.instructions,
      introduction: null,
      tone: null,
      rules: [],
    },
    script: nextBase.session,
    alwaysReadTitles: [],
  };
}

const label = (part: UpgradePart) =>
  CONFIG_FIELDS.find((f) => f.name === part)?.label ?? part;

const fill = (text: string, name: string) =>
  text.replace(/\{name\}/g, () => name);

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The template's text with any name in place of `{name}`: the name is captured. */
function withAnyName(text: string): RegExp {
  const [first, ...rest] = text.split('{name}').map(escape);
  return new RegExp(rest.length ? `${first}(.+?)${rest.join('\\1')}` : first);
}

/** The template's own text found inside the owner's, and the name it was filled with. */
function found(current: string, template: string) {
  const match = current.match(withAnyName(template));
  return match ? { text: match[0], name: match[1] ?? null } : null;
}

/** What upgrading would change, given what the assistant has and its documents. */
export function planUpgrade(
  source: UpgradeSource,
  current: UpgradeCurrent,
  documents: { id: string; title: string }[],
): UpgradePlan {
  const instructionsAt = found(current.instructions, source.old.instructions);
  const name =
    instructionsAt?.name ?? realName(current.assistantName, 'the organisation');
  const changes: UpgradeChange[] = [];
  const add = (
    part: UpgradePart,
    next: unknown,
    edited: boolean,
    now: unknown = current[part],
  ) => changes.push({ part, label: label(part), current: now, next, edited });

  const script = scriptWithName(source.script, name);
  if (current.session == null) add('session', script, false);
  else if (!same(current.session, script)) add('session', script, true);

  if (current.purpose !== PurposeId.SESSION) {
    add('purpose', PurposeId.SESSION, false);
  }

  const alwaysRead = source.alwaysReadTitles
    .map((title) => documents.find((d) => d.title === title)?.id)
    .filter((id): id is string => Boolean(id))
    .slice(0, 3);
  const nowReading = current.alwaysRead ?? [];
  if (alwaysRead.length && !same(nowReading, alwaysRead)) {
    add('alwaysRead', alwaysRead, nowReading.length > 0);
  }

  const text = (part: 'instructions' | 'introduction') => {
    const before = source.old[part];
    const after = source.next[part];
    if (before == null || after == null || before === after) return;
    const now = current[part] ?? '';
    const at = found(now, before);
    if (at) {
      add(
        part,
        now.replace(at.text, () => fill(after, at.name ?? name)),
        false,
      );
    } else if (!now.includes(fill(after, name))) {
      add(part, fill(after, name), true);
    }
  };
  text('instructions');
  text('introduction');

  const { tone: oldTone, rules: oldRules } = source.old;
  const { tone: nextTone, rules: nextRules } = source.next;
  if (nextTone && oldTone !== nextTone && current.tone !== nextTone) {
    add('tone', nextTone, current.tone !== oldTone);
  }
  if (!same(oldRules, nextRules)) {
    const rules = [
      ...current.extraNever.filter(
        (r) => !oldRules.includes(r) || nextRules.includes(r),
      ),
      ...nextRules.filter((r) => !current.extraNever.includes(r)),
    ].slice(0, 20);
    if (!same(rules, current.extraNever)) add('extraNever', rules, false);
  }

  const notes = documents
    .filter((d) => STEP_GUIDE.test(d.title))
    .map(
      (d) =>
        `Your document "${d.title}" is kept. The guided session holds the steps now, so you can remove it in Knowledge if you don't want two versions.`,
    );
  return {
    changes: UPGRADE_PARTS.flatMap((part) =>
      changes.filter((c) => c.part === part),
    ),
    notes,
  };
}

/** The writes an upgrade makes: every part not edited, and each edited one the owner chose. */
export function chosenWrites(
  plan: UpgradePlan,
  choices: Partial<Record<UpgradePart, UpgradeChoice>> = {},
): UpgradeChange[] {
  return plan.changes.filter((c) => !c.edited || choices[c.part] === 'new');
}

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}
