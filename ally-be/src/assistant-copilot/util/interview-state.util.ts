import { isPlaceholder } from 'src/bot-draft/name-placeholders';
import { AUTO_NAME_PATTERN } from 'src/bot-draft/blank/auto-name';
import {
  EMERGENCY_UNLOCK_REASONS,
  INTERVIEW_LIMITS,
  INTERVIEW_STAGE_LABELS,
  INTERVIEW_TOPICS,
  InterviewAnswerStyle,
  InterviewDontKnow,
  InterviewMode,
  InterviewStageId,
  InterviewTopic,
  InterviewUnlockReason,
  SOURCES_FIELD,
  topicById,
} from '../config/interview.config';

/**
 * The interview's stage machine (book plan P5), pure. Everything it decides comes from the SAVED
 * configuration plus a small record on the copilot session (`metadata.interview`): which topics
 * the author put off or skipped, which were confirmed, how many questions each stage has used,
 * and when the form unlocked. So a form edit counts at once, changing an answer back sends the
 * interview back to that stage (B3), a refresh or another device resumes in the same place, and
 * nothing depends on what the model remembers or claims.
 */

/** What the session keeps about the interview. */
export interface InterviewMeta {
  mode: InterviewMode;
  startedAt: string;
  startedBy?: number | null;
  /** The template a "make it yours" start came from. */
  templateId?: string | null;
  /** Never cleared once set: after unlock it never locks again (A4). */
  unlockedAt?: string | null;
  unlockReason?: InterviewUnlockReason | null;
  /** Topics settled as "add later" (the knowledge essential only). */
  later: string[];
  /** Topics skipped onto the to-do list (B5). */
  skipped: string[];
  /** Topics the author answered or confirmed that the saved values cannot show by themselves. */
  covered: string[];
  /** Questions asked per stage, against the stage's limit. */
  asked: Record<InterviewStageId, number>;
  /** The author asked to change an earlier answer: asked next, whatever its state. */
  revisit?: string | null;
  /** "Finish for now" (B6). Resume clears it. */
  finishedAt?: string | null;
}

/** A question a template leaves open (G5): asked in the copilot's words, all skippable. */
export interface TemplateOpenQuestion {
  key: string;
  ask: string;
  kind: string;
  choices?: string[];
  answered: boolean;
}

export interface InterviewTopicView {
  id: string;
  label: string;
  stage: InterviewStageId;
  done: boolean;
  /** Put off ("add later") or skipped to the to-do list. */
  later: boolean;
  skipped: boolean;
}

export interface InterviewNext {
  id: string;
  label: string;
  stage: InterviewStageId;
  ask: string;
  answerStyle: InterviewAnswerStyle;
  dontKnow: InterviewDontKnow;
  /** "Essentials 3 of 5": the topic's place in its stage, 1-based. */
  position: number;
  total: number;
  /** The author asked to change it (it may already be done). */
  revisit: boolean;
  /** The current value, cited when revisiting or confirming a default (B8). */
  current: unknown;
  hasDefault: boolean;
}

export interface InterviewState {
  /** An interview was started on this assistant. */
  started: boolean;
  mode: InterviewMode | null;
  stage: InterviewStageId | 'done';
  stageLabel: string;
  essentials: InterviewTopicView[];
  essentialsDone: number;
  essentialsTotal: number;
  deeper: InterviewTopicView[];
  /** A template start's open questions, as topics `template:<key>`. */
  templateQuestions: InterviewTopicView[];
  next: InterviewNext | null;
  /** The stage's question limit is used up with something still missing. */
  limitReached: boolean;
  unlocked: boolean;
  unlockReason: InterviewUnlockReason | null;
  /** The form opened through the emergency exit, not the essentials (a banner says why). */
  emergency: boolean;
  /** Things left to add (B5): skipped questions and put-off essentials. */
  todo: { id: string; label: string }[];
  /** "Filled so far" (B2). */
  filled: { id: string; label: string }[];
  /** "Finish for now" is offered once the essentials are done (B6). */
  canFinish: boolean;
  finished: boolean;
  asked: Record<InterviewStageId, number>;
  limits: Record<InterviewStageId, number>;
}

export const emptyInterviewMeta = (
  mode: InterviewMode,
  now: Date = new Date(),
): InterviewMeta => ({
  mode,
  startedAt: now.toISOString(),
  later: [],
  skipped: [],
  covered: [],
  asked: { essentials: 0, deeper: 0 },
  revisit: null,
  finishedAt: null,
  unlockedAt: null,
  unlockReason: null,
});

/** Reads a stored record leniently: a missing or malformed part reads as empty. */
export function readInterviewMeta(raw: unknown): InterviewMeta | null {
  if (!raw || typeof raw !== 'object') return null;
  const value = raw as Record<string, unknown>;
  if (value.mode !== 'scratch' && value.mode !== 'template') return null;
  const list = (v: unknown) =>
    Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  const asked = (value.asked ?? {}) as Record<string, unknown>;
  return {
    mode: value.mode,
    startedAt: String(value.startedAt ?? ''),
    startedBy: typeof value.startedBy === 'number' ? value.startedBy : null,
    templateId: typeof value.templateId === 'string' ? value.templateId : null,
    unlockedAt: typeof value.unlockedAt === 'string' ? value.unlockedAt : null,
    unlockReason: (value.unlockReason as InterviewUnlockReason) ?? null,
    later: list(value.later),
    skipped: list(value.skipped),
    covered: list(value.covered),
    asked: {
      essentials: Number(asked.essentials) || 0,
      deeper: Number(asked.deeper) || 0,
    },
    revisit: typeof value.revisit === 'string' ? value.revisit : null,
    finishedAt: typeof value.finishedAt === 'string' ? value.finishedAt : null,
  };
}

/** A default name ("Your assistant", "Your new Ally Chatbot 2511251") is not a name. */
const isDefaultName = (value: string): boolean =>
  /^your (?:good bot|assistant)$/i.test(value.trim()) ||
  AUTO_NAME_PATTERN.test(value.trim());

/** Whether a saved value answers a field: not empty, not a placeholder, not a default name. */
export function isFilled(field: string, value: unknown): boolean {
  if (value === null || value === undefined) return false;
  if (Array.isArray(value)) return value.some((v) => isFilled(field, v));
  if (typeof value === 'string') {
    const text = value.trim();
    if (!text || isPlaceholder(text)) return false;
    if (field === 'name' && isDefaultName(text)) return false;
    return true;
  }
  // A lever's value (Good Bots phase 1) answers when any of its parts does: an empty name in chat or
  // decline text beside an unset mode is not an answer.
  if (typeof value === 'object') {
    return Object.values(value).some((v) => isFilled(field, v));
  }
  return true;
}

/** An essential is done when the saved values answer it (or it was confirmed or put off). */
export function essentialDone(
  topic: InterviewTopic,
  values: Record<string, unknown>,
  hasSources: boolean,
  meta: InterviewMeta | null,
): boolean {
  if (meta?.later.includes(topic.id)) return true;
  const answered = topic.fields.some((field) =>
    field === SOURCES_FIELD ? hasSources : isFilled(field, values[field]),
  );
  if (!answered) return false;
  // Outside an interview (an assistant made another way) a saved value is an answer.
  if (topic.confirmDefault && meta) return meta.covered.includes(topic.id);
  return true;
}

const currentOf = (topic: InterviewTopic, values: Record<string, unknown>) =>
  topic.fields.length === 1 && topic.fields[0] !== SOURCES_FIELD
    ? (values[topic.fields[0]] ?? null)
    : (topic.fields
        .filter((f) => f !== SOURCES_FIELD)
        .map((f) => values[f])
        .find((v) => isFilled('', v)) ?? null);

export const templateTopicId = (key: string) => `template:${key}`;

/**
 * The interview's state. `values` are the config registry's current values by field name;
 * `hasSources` whether the assistant has any knowledge source; `meta` the session's record (null
 * when no interview was started); `templateQuestions` a template start's setup questions.
 */
export function computeInterviewState(input: {
  values: Record<string, unknown>;
  hasSources: boolean;
  meta: InterviewMeta | null;
  templateQuestions?: TemplateOpenQuestion[];
}): InterviewState {
  const { values, hasSources, meta } = input;
  const essentials = INTERVIEW_TOPICS.filter((t) => t.stage === 'essentials');
  const deeper = INTERVIEW_TOPICS.filter((t) => t.stage === 'deeper');

  const essentialViews: InterviewTopicView[] = essentials.map((topic) => ({
    id: topic.id,
    label: topic.label,
    stage: 'essentials',
    done: essentialDone(topic, values, hasSources, meta),
    later: Boolean(meta?.later.includes(topic.id)),
    skipped: Boolean(meta?.skipped.includes(topic.id)),
  }));
  const deeperViews: InterviewTopicView[] = deeper.map((topic) => ({
    id: topic.id,
    label: topic.label,
    stage: 'deeper',
    done: Boolean(meta?.covered.includes(topic.id)),
    later: false,
    skipped: Boolean(meta?.skipped.includes(topic.id)),
  }));
  const templateViews: InterviewTopicView[] =
    meta?.mode === 'template'
      ? (input.templateQuestions ?? []).map((q) => {
          const id = templateTopicId(q.key);
          return {
            id,
            label: q.ask,
            stage: 'deeper' as const,
            done: q.answered || Boolean(meta?.covered.includes(id)),
            later: false,
            skipped: Boolean(meta?.skipped.includes(id)),
          };
        })
      : [];

  const essentialsDone = essentialViews.filter((v) => v.done).length;
  const allEssentials = essentialsDone === essentialViews.length;

  // A4: unlocks at the essentials (or at once on a template start), and never locks again.
  const unlockReason: InterviewUnlockReason | null =
    meta?.unlockReason ??
    (allEssentials
      ? meta?.mode === 'template'
        ? 'template'
        : 'essentials'
      : meta?.mode === 'template'
        ? 'template'
        : null);
  const unlocked = !meta || Boolean(meta.unlockedAt) || unlockReason !== null;

  const asked = meta?.asked ?? { essentials: 0, deeper: 0 };
  const limits = {
    essentials: INTERVIEW_LIMITS.essentials.maxQuestions,
    deeper: INTERVIEW_LIMITS.deeper.maxQuestions,
  };

  const stage: InterviewStageId | 'done' = !allEssentials
    ? 'essentials'
    : [...templateViews, ...deeperViews].some((v) => !v.done && !v.skipped)
      ? 'deeper'
      : 'done';

  const nextFor = (topicId: string, revisit: boolean): InterviewNext | null => {
    const template = topicId.startsWith('template:')
      ? (input.templateQuestions ?? []).find(
          (q) => templateTopicId(q.key) === topicId,
        )
      : null;
    if (template) {
      return {
        id: topicId,
        label: template.ask,
        stage: 'deeper',
        ask: `${template.ask}${template.choices?.length ? ` (choices: ${template.choices.join(', ')})` : ''}`,
        answerStyle: template.choices?.length ? 'options' : 'typed',
        dontKnow: 'todo',
        position: templateViews.findIndex((v) => v.id === topicId) + 1,
        total: templateViews.length + deeperViews.length,
        revisit,
        current: null,
        hasDefault: false,
      };
    }
    const topic = topicById(topicId);
    if (!topic) return null;
    const inStage = topic.stage === 'essentials' ? essentials : deeper;
    const offset = topic.stage === 'deeper' ? templateViews.length : 0;
    return {
      id: topic.id,
      label: topic.label,
      stage: topic.stage,
      ask: topic.ask,
      answerStyle: topic.answerStyle,
      dontKnow: topic.dontKnow,
      position: offset + inStage.indexOf(topic) + 1,
      total:
        topic.stage === 'essentials'
          ? essentials.length
          : templateViews.length + deeperViews.length,
      revisit,
      current: currentOf(topic, values),
      hasDefault: Boolean(topic.hasDefault || topic.confirmDefault),
    };
  };

  let next: InterviewNext | null = null;
  let limitReached = false;
  if (meta && !meta.finishedAt) {
    if (
      meta.revisit &&
      (topicById(meta.revisit) || meta.revisit.startsWith('template:'))
    ) {
      next = nextFor(meta.revisit, true);
    } else if (stage === 'essentials') {
      const open = essentialViews.find((v) => !v.done);
      if (open) {
        if (asked.essentials >= limits.essentials) limitReached = true;
        else next = nextFor(open.id, false);
      }
    } else if (stage === 'deeper') {
      const open = [...templateViews, ...deeperViews].find(
        (v) => !v.done && !v.skipped,
      );
      if (open) {
        if (asked.deeper >= limits.deeper) limitReached = true;
        else next = nextFor(open.id, false);
      }
    }
  }

  const todo = [
    ...essentialViews.filter(
      (v) => v.later && !isAnswered(v, values, hasSources),
    ),
    ...[...templateViews, ...deeperViews].filter((v) => v.skipped && !v.done),
  ].map((v) => ({ id: v.id, label: v.label }));

  const filled = [...essentialViews, ...templateViews, ...deeperViews]
    .filter((v) => v.done && !v.later)
    .map((v) => ({ id: v.id, label: v.label }));

  return {
    started: Boolean(meta),
    mode: meta?.mode ?? null,
    stage,
    stageLabel: stage === 'done' ? '' : INTERVIEW_STAGE_LABELS[stage],
    essentials: essentialViews,
    essentialsDone,
    essentialsTotal: essentialViews.length,
    deeper: deeperViews,
    templateQuestions: templateViews,
    next,
    limitReached,
    unlocked,
    unlockReason: meta ? unlockReason : null,
    emergency: Boolean(
      unlockReason && EMERGENCY_UNLOCK_REASONS.includes(unlockReason),
    ),
    todo,
    filled,
    canFinish: allEssentials,
    finished: Boolean(meta?.finishedAt),
    asked,
    limits,
  };
}

/**
 * Why the copilot may not ask about `topicId` now, or null when it may. Checked before a question
 * reaches the author (the validated turn sends it back) and again when it is recorded:
 * - an unknown topic, or none given while the interview runs;
 * - an essential already answered, unless the author asked to change it (B8: it never asks for
 *   what is already given);
 * - a Going-deeper topic before the essentials are in;
 * - past the stage's question limit (B3).
 */
export function questionProblem(
  state: InterviewState,
  topicId: string | null | undefined,
): string | null {
  if (!state.started || state.finished) return null;
  const id = String(topicId ?? '').trim();
  const nextHint = state.next
    ? `Ask about "${state.next.id}" (${state.next.label}).`
    : state.limitReached
      ? 'The question limit is used up: say what is missing and that they can add it in the form.'
      : 'Nothing is left to ask: say what is set and what is on the to-do list.';
  if (!id) {
    return `Pass the interview topic this question is about (topic). ${nextHint}`;
  }
  const all = [
    ...state.essentials,
    ...state.templateQuestions,
    ...state.deeper,
  ];
  const view = all.find((v) => v.id === id);
  if (!view) return `No interview topic "${id}". ${nextHint}`;
  const isRevisit = Boolean(state.next?.revisit && state.next.id === id);
  if (view.stage === 'essentials' && view.done && !view.later && !isRevisit) {
    return `"${view.label}" is already answered; do not ask it again unless the author asks to change it. ${nextHint}`;
  }
  if (view.stage === 'deeper' && !state.canFinish) {
    return `The essentials come first. ${nextHint}`;
  }
  if (!isRevisit && state.asked[view.stage] >= state.limits[view.stage]) {
    return 'The question limit for this stage is used up. Do not ask again: say what is still missing and that they can add it in the form.';
  }
  return null;
}

/**
 * A reply that says the assistant is ready to try while the form is still locked (the Builder
 * interview's "premature ready" gap, ally-builder-interview-gaps): readiness is decided in code
 * from the saved essentials, never by the model saying so.
 */
const READY_CLAIM =
  /\b(ready to (try|test|use)|you can (now )?(try|test) (it|your (?:good bot|assistant))|try it now|(your (?:good bot|assistant)|it) ?(is|'s) (now )?ready)\b/i;

export function claimsInterviewReady(message: string): boolean {
  return READY_CLAIM.test(String(message ?? ''));
}

/** A put-off essential that has since been answered for real is no longer on the to-do list. */
function isAnswered(
  view: InterviewTopicView,
  values: Record<string, unknown>,
  hasSources: boolean,
): boolean {
  const topic = topicById(view.id);
  if (!topic) return false;
  return topic.fields.some((field) =>
    field === SOURCES_FIELD ? hasSources : isFilled(field, values[field]),
  );
}

/**
 * The block the copilot reads on every interview turn, built from the state (never from its own
 * memory): where the interview stands, what to ask next and in what style, what is already known.
 */
export function renderInterviewBlock(
  state: InterviewState,
  values: Record<string, unknown>,
  /** Good Bots phase 2: a batch card (the first draft) is waiting for the author's answer. */
  options: { draftWaiting?: boolean } = {},
): string {
  const lines: string[] = [];
  lines.push(
    `<interview mode="${state.mode}" stage="${state.stage}" formUnlocked="${state.unlocked}"` +
      ` essentialsDone="${state.essentialsDone}/${state.essentialsTotal}">`,
  );
  const known = (v: InterviewTopicView) => {
    const topic = topicById(v.id);
    const field = topic?.fields.find((f) => f !== SOURCES_FIELD);
    const value = field ? short(values[field]) : '';
    const mark = v.done
      ? v.later
        ? 'later'
        : 'done'
      : v.skipped
        ? 'skipped'
        : 'open';
    return `- ${v.id} (${v.label}): ${mark}${value ? ` — now: ${value}` : ''}`;
  };
  lines.push('Essentials:', ...state.essentials.map(known));
  if (state.templateQuestions.length) {
    lines.push(
      'Template questions still open (ask in your own words, all skippable):',
      ...state.templateQuestions.map(
        (v) =>
          `- ${v.id}: ${v.label} — ${v.done ? 'done' : v.skipped ? 'skipped' : 'open'}`,
      ),
    );
  }
  lines.push('Going deeper:', ...state.deeper.map(known));
  // Good Bots phase 2: the first draft is one card, proposed as soon as the author's words carry
  // it, rather than one saved answer at a time. Nothing is written until they approve it; the
  // essentials then count as done from the saved values, and NEXT asks only what is still open.
  if (state.stage === 'essentials' && !state.finished) {
    lines.push(
      options.draftWaiting
        ? 'FIRST DRAFT: a card with the first draft is waiting for the author. Do not propose ' +
            'another; ask NEXT.'
        : FIRST_DRAFT_LINE,
    );
  }
  if (state.next) {
    const n = state.next;
    lines.push(
      `NEXT: ask about "${n.id}" (${n.ask}). Style: ${n.answerStyle}. ` +
        `"I don't know yet": ${n.dontKnow}. Position: ${n.stage === 'essentials' ? 'Essentials' : 'Going deeper'} ${n.position} of ${n.total}.` +
        (n.revisit ? ' The author asked to change this earlier answer.' : '') +
        (n.current !== null && n.current !== undefined && n.current !== ''
          ? ` Current value: ${short(n.current)} — cite it and ask if it is still right.`
          : ''),
    );
  } else if (state.limitReached) {
    lines.push(
      'NEXT: the question limit for this stage is used up. Do not ask again: say plainly what is ' +
        'still missing and that they can fill it in the form.',
    );
  } else if (state.stage === 'done' || state.finished) {
    lines.push(
      'NEXT: nothing left to ask. Say what is set and what is on the to-do list.',
    );
  }
  lines.push('</interview>');
  return lines.join('\n');
}

/** The block's first-draft instruction (code-built, so a prompt edit cannot drop it). */
export const FIRST_DRAFT_LINE =
  'FIRST DRAFT: as soon as the author has said what it is for, propose the whole first draft ' +
  'as ONE propose_changes card (title "First draft"), not one change at a time: what it is for ' +
  '(purposeNote), who it serves, its name, languages, instructions, tone, greeting, suggested ' +
  'questions and topics to avoid. Put in each one their words support and nothing they did not ' +
  'say; never a phone number they did not give. Nothing is saved until they approve it. In the ' +
  'same turn, ask NEXT.';

function short(value: unknown): string {
  if (value === null || value === undefined || value === '') return '';
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  const flat = text.replace(/\s+/g, ' ');
  return flat.length > 120 ? `${flat.slice(0, 119)}…` : flat;
}
