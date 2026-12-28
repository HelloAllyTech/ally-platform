import { isNotAName, isPlaceholder } from 'src/bot-draft/name-placeholders';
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
import { valueWords } from '../history/change-sentence';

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
  /**
   * FX15 B-C15: the essentials already set when the interview started (a template's purpose, the
   * name from the create screen). They are never asked, so they aren't numbered as its steps.
   */
  before?: string[];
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
  /** RX1 C8a: the answer sits on a change card waiting for the author's Approve. */
  proposed?: boolean;
}

/** A template setup question as the interview reads it: its kind, and where its answer goes. */
export interface TemplateQuestionShape {
  key: string;
  ask: string;
  kind: string;
  fills?: { to: string }[];
}

export interface InterviewTopicView {
  id: string;
  label: string;
  stage: InterviewStageId;
  done: boolean;
  /** Put off ("add later") or skipped to the to-do list. */
  later: boolean;
  skipped: boolean;
  /**
   * RX1 C8a: not saved yet, but its answer is on a change card waiting for the author (the first
   * draft, or any other card). Never asked again; the author is reminded to approve the card.
   */
  proposed?: boolean;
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
  /**
   * RX1 C8a: every topic still open in this stage is on a waiting change card, so there is
   * nothing to ask until the author answers it.
   */
  waitingOnCard?: boolean;
  /** RX1 C8d: documents still being read. They never hold up the interview. */
  sourcesReading?: number;
}

/**
 * FX15 B-C15: the essentials the author is asked, in order: those set before the interview
 * started are left out, so the first question asked is step 1.
 */
export const essentialSteps = <T extends { id: string }>(
  essentials: readonly T[],
  meta: Pick<InterviewMeta, 'before'> | null | undefined,
): T[] => {
  const before = new Set(meta?.before ?? []);
  const steps = essentials.filter((t) => !before.has(t.id));
  return steps.length ? steps : [...essentials];
};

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
    before: list(value.before),
    asked: {
      essentials: Number(asked.essentials) || 0,
      deeper: Number(asked.deeper) || 0,
    },
    revisit: typeof value.revisit === 'string' ? value.revisit : null,
    finishedAt: typeof value.finishedAt === 'string' ? value.finishedAt : null,
  };
}

/** Whether a saved value answers a field: not empty, not a placeholder, not a default name. */
export function isFilled(field: string, value: unknown): boolean {
  if (value === null || value === undefined) return false;
  if (Array.isArray(value)) return value.some((v) => isFilled(field, v));
  if (typeof value === 'string') {
    const text = value.trim();
    if (!text || isPlaceholder(text)) return false;
    // RX1 H2: "We" or "Untitled good bot 2" is not a name: the essential stays open.
    if (field === 'name' && isNotAName(text)) return false;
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
 * FX15 F8: the current value in the owner's words, as the change cards say it ("Only its
 * documents", "Warm"), never the stored one: the model cites it, and "Should it stay
 * documents_only?" reached the owner in the donors run.
 */
const spokenCurrent = (n: InterviewNext): unknown => {
  const field =
    topicById(n.id)?.fields.find((f) => f !== SOURCES_FIELD) ?? null;
  return typeof n.current === 'string' || Array.isArray(n.current)
    ? valueWords(field, n.current)
    : n.current;
};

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
  /**
   * RX1 C8a: what the change cards waiting for the author would set, by field (the first draft
   * card's parts, and any single change card). A topic they answer is "proposed": not asked again.
   */
  proposed?: Record<string, unknown>;
  /** RX1 C8d: documents still being read (pending, extracting, chunking, indexing). */
  sourcesReading?: number;
}): InterviewState {
  const { values, hasSources, meta } = input;
  const proposed = input.proposed ?? {};
  const onCard = (topic: InterviewTopic) =>
    topic.fields.some(
      (field) => field !== SOURCES_FIELD && isFilled(field, proposed[field]),
    );
  const essentials = INTERVIEW_TOPICS.filter((t) => t.stage === 'essentials');
  const deeper = INTERVIEW_TOPICS.filter((t) => t.stage === 'deeper');

  const withProposed = (view: InterviewTopicView, topic: InterviewTopic) =>
    !view.done && onCard(topic) ? { ...view, proposed: true } : view;
  const essentialViews: InterviewTopicView[] = essentials.map((topic) =>
    withProposed(
      {
        id: topic.id,
        label: topic.label,
        stage: 'essentials',
        done: essentialDone(topic, values, hasSources, meta),
        later: Boolean(meta?.later.includes(topic.id)),
        skipped: Boolean(meta?.skipped.includes(topic.id)),
      },
      topic,
    ),
  );
  const deeperViews: InterviewTopicView[] = deeper.map((topic) =>
    withProposed(
      {
        id: topic.id,
        label: topic.label,
        stage: 'deeper',
        done: Boolean(meta?.covered.includes(topic.id)),
        later: false,
        skipped: Boolean(meta?.skipped.includes(topic.id)),
      },
      topic,
    ),
  );
  const templateViews: InterviewTopicView[] =
    meta?.mode === 'template'
      ? (input.templateQuestions ?? []).map((q) => {
          const id = templateTopicId(q.key);
          const done = q.answered || Boolean(meta?.covered.includes(id));
          return {
            id,
            label: q.ask,
            stage: 'deeper' as const,
            done,
            later: false,
            skipped: Boolean(meta?.skipped.includes(id)),
            ...(!done && q.proposed ? { proposed: true } : {}),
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
  // FX15 F8 (D-14): a stage's limit is never below its own topics plus room for two
  // clarifications. The Donors template has 8 topics in Going deeper (4 template questions, tone,
  // answer mode, greeting, decline text) against a flat limit of 8, so one re-ask left the last
  // topic unaskable and the setup could not reach "All done".
  const limits = {
    essentials: Math.max(
      INTERVIEW_LIMITS.essentials.maxQuestions,
      essentialViews.length + INTERVIEW_LIMITS.clarifications,
    ),
    deeper: Math.max(
      INTERVIEW_LIMITS.deeper.maxQuestions,
      templateViews.length +
        deeperViews.length +
        INTERVIEW_LIMITS.clarifications,
    ),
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
    const inStage =
      topic.stage === 'essentials' ? essentialSteps(essentials, meta) : deeper;
    const at = inStage.indexOf(topic);
    const offset = topic.stage === 'deeper' ? templateViews.length : 0;
    return {
      id: topic.id,
      label: topic.label,
      stage: topic.stage,
      ask: topic.ask,
      answerStyle: topic.answerStyle,
      dontKnow: topic.dontKnow,
      position: at < 0 ? essentials.indexOf(topic) + 1 : offset + at + 1,
      total:
        topic.stage === 'essentials'
          ? at < 0
            ? essentials.length
            : inStage.length
          : templateViews.length + deeperViews.length,
      revisit,
      current: currentOf(topic, values),
      hasDefault: Boolean(topic.hasDefault || topic.confirmDefault),
    };
  };

  let next: InterviewNext | null = null;
  let limitReached = false;
  let waitingOnCard = false;
  if (meta && !meta.finishedAt) {
    if (
      meta.revisit &&
      (topicById(meta.revisit) || meta.revisit.startsWith('template:'))
    ) {
      next = nextFor(meta.revisit, true);
    } else if (
      stage === 'essentials' &&
      meta.mode === 'template' &&
      templateViews.some((v) => !v.done && !v.skipped && !v.proposed)
    ) {
      // Build lane (25 Dec): on a template, its own questions (the helpline's number, the
      // services) come first; they are what the template needs. The generic steps follow.
      const open = templateViews.find(
        (v) => !v.done && !v.skipped && !v.proposed,
      )!;
      if (asked.deeper >= limits.deeper) limitReached = true;
      else next = nextFor(open.id, false);
    } else if (stage === 'essentials') {
      // RX1 C8a: a topic whose answer is on a waiting card is not asked again.
      const open = essentialViews.find((v) => !v.done && !v.proposed);
      if (open) {
        if (asked.essentials >= limits.essentials) limitReached = true;
        else next = nextFor(open.id, false);
      } else {
        waitingOnCard = true;
      }
    } else if (stage === 'deeper') {
      const left = [...templateViews, ...deeperViews].filter(
        (v) => !v.done && !v.skipped,
      );
      const open = left.find((v) => !v.proposed);
      if (open) {
        if (asked.deeper >= limits.deeper) limitReached = true;
        else next = nextFor(open.id, false);
      } else if (left.length) {
        waitingOnCard = true;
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
    // FX20 D7 (B-C15): the pill counts the same steps as "question N of M" (`essentialSteps`):
    // what was set before the interview started is no step of it, in either.
    essentialsDone: essentialSteps(essentialViews, meta).filter((v) => v.done)
      .length,
    essentialsTotal: essentialSteps(essentialViews, meta).length,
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
    waitingOnCard,
    sourcesReading: input.sourcesReading ?? 0,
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
    : state.waitingOnCard
      ? 'Everything still open is on the change card waiting for the author: ask them to look at it and approve or edit it.'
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
  if (view.proposed && !view.done && !isRevisit) {
    return `"${view.label}" is already on the change card waiting for the author; do not ask it again. ${nextHint}`;
  }
  if (view.stage === 'deeper' && !state.canFinish) {
    return `The essentials come first. ${nextHint}`;
  }
  // RX1 C8c: the questions go in order. Another open topic waits its turn (the author can still
  // ask to change any answer, which makes it NEXT).
  if (state.next && !isRevisit && id !== state.next.id) {
    return `Not yet: the interview asks in order. ${nextHint}`;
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
  options: { draftWaiting?: boolean; book?: boolean } = {},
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
      : v.proposed
        ? 'on the waiting card'
        : v.skipped
          ? 'skipped'
          : 'open';
    return `- ${v.id} (${v.label}): ${mark}${value ? ` — now: ${value}` : ''}`;
  };
  lines.push('Essentials:', ...state.essentials.map(known));
  if (state.templateQuestions.length) {
    lines.push(
      'Template questions still open (ask in your own words, all skippable). FX15 D-10: when ' +
        'what it knows or what they told you already answers one, do not ask it: propose that ' +
        'answer with answer_template_question, in their words, and say where it came from.',
      ...state.templateQuestions.map(
        (v) =>
          `- ${v.id}: ${v.label} — ${v.done ? 'done' : v.proposed ? 'on the waiting card' : v.skipped ? 'skipped' : 'open'}`,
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
  // FX15 D-1: the organisation's facts the author gives are knowledge, not settings or rules.
  if (options.book && !state.finished) lines.push(FACTS_LINE);
  // RX1 C8d: a document still being read never stops the interview.
  if (state.sourcesReading && !state.finished) {
    lines.push(READING_LINE(state.sourcesReading));
  }
  if (state.next) {
    const n = state.next;
    lines.push(
      `NEXT: ask about "${n.id}" (${n.ask}). Style: ${n.answerStyle}. ` +
        `"I don't know yet": ${n.dontKnow}. Position: ${n.stage === 'essentials' ? 'Essentials' : 'Going deeper'} ${n.position} of ${n.total}.` +
        (n.revisit ? ' The author asked to change this earlier answer.' : '') +
        (n.current !== null && n.current !== undefined && n.current !== ''
          ? ` Current value: ${short(spokenCurrent(n))} — cite it and ask if it is still right.`
          : '') +
        (n.id === 'language' ? ` ${LANGUAGE_LINE}` : ''),
    );
  } else if (state.waitingOnCard && !state.finished) {
    lines.push(WAITING_ON_CARD_LINE);
  } else if (state.limitReached) {
    lines.push(
      'NEXT: the question limit for this stage is used up. Do not ask again: say plainly what is ' +
        'still missing and that they can fill it in the form.',
    );
  } else if (state.stage === 'done' || state.finished) {
    // FX15 F8 (D-14, item 1): the end is said by the code, not guessed. "Say what is on the
    // to-do list" with no list made the model invent "change cards still waiting" turn after turn
    // (donors run); with nothing put off it now ends on the brief's line. The line names
    // finish_turn: "end with exactly" alone got the line as bare prose, shown with the
    // working-notes warning (donors at 390).
    const todo = (state.todo ?? []).map((t) => t.label);
    lines.push(
      todo.length
        ? 'NEXT: nothing left to ask. Say in one short line what is set. Put off for later, in ' +
            `the form: ${todo.join(', ')}. End with one next step: the first of those. Send it ` +
            'as the message of finish_turn.'
        : 'NEXT: nothing left to ask, and nothing is waiting for the author. Call finish_turn ' +
            'with a message that says in one short line what is set, then ends with exactly: ' +
            '"All done — try it now." Do not mention cards or a to-do list.',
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
  'say; never a phone number they did not give. For instructions, keep every line it already ' +
  'has (such as which language it replies in) and add theirs. Nothing is saved until they ' +
  'approve it. In the same turn, ask NEXT.';

/**
 * FX15 D-1, D-6: pasted organisation details were spread over a phone, an exact answer and five
 * "never" rules ("Closed on Mondays."), and none of it was saved as knowledge.
 */
export const FACTS_LINE =
  'FACTS: facts the author gives about the organisation (address, fees, discounts, refunds, ' +
  'opening days, access, how to give, contacts) are what it knows: propose them with ' +
  'add_passage, in their words, one passage per subject, in the same turn, and say so. A ' +
  'setting takes only what that setting holds (the phone for reaching a person). Never turn a ' +
  'fact into one of its own rules ("never …") or an exact answer unless they ask for one, and ' +
  'never ask them to paste it again.';

/** RX1 C8f: the language question's recommendation follows who it serves, not the default. */
export const LANGUAGE_LINE =
  'Recommend from who it serves and what they told you: the recommended option has every ' +
  'language they said their people write in (for example English, Hindi and Hinglish), not ' +
  'only the current value.';

/** RX1 C8a: every open topic is on a waiting card. */
export const WAITING_ON_CARD_LINE =
  'NEXT: everything still open is on the change card waiting for the author. Do not ask it ' +
  'again: ask them to look at the card and approve or edit it.';

/** RX1 C8d: documents being read never stop the interview. */
export const READING_LINE = (count: number) =>
  `KNOWLEDGE: ${count} document${count === 1 ? ' is' : 's are'} still being read. That never ` +
  'holds up the interview: say so in a few words and ask NEXT in the same turn. Once read, ' +
  'research_knowledge finds what it says.';

function short(value: unknown): string {
  if (value === null || value === undefined || value === '') return '';
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  const flat = text.replace(/\s+/g, ' ');
  return flat.length > 120 ? `${flat.slice(0, 119)}…` : flat;
}

// ── RX1 C8a: a template question the bot's settings already answer ──────────────────────────

/** A phone number: at least eight digits, allowing spaces, dashes and a leading +. */
const PHONE = /\+?\d(?:[\s-]?\d){7,}/;
/** Opening hours: "10am", "10:30", "9 to 5 pm", "24/7", "24x7". */
const HOURS =
  /\b\d{1,2}(?::\d{2})?\s*(?:am|pm)\b|\b\d{1,2}[:.]\d{2}\b|\b24\s*[x/]\s*7\b/i;
/** A question that asks when they are open. */
const ASKS_HOURS = /\b(open|hours|timings?)\b/i;

/** Every bit of text in a saved value (an exact answer's question and answers, a lever's parts). */
function textOf(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return String(value);
  if (Array.isArray(value)) return value.map(textOf).join('\n');
  if (typeof value === 'object') {
    return Object.values(value as Record<string, unknown>)
      .map(textOf)
      .join('\n');
  }
  return '';
}

const plainWords = (text: string) =>
  text
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/**
 * Whether the bot's settings already hold the answer to a template question, wherever the copilot
 * or the author put it (RX1 C8a: the copilot never writes the install's setup answers, so the
 * name, number and hours were asked again):
 * - a question that fills the languages: the language essential is answered;
 * - a phone question (or one that fills the helpline): a phone number in how people reach a person,
 *   the notes it knows or an exact answer;
 * - an opening-hours question: hours in the same places;
 * - a question that fills a note: a line of the notes that starts with the question, the way the
 *   template's own install writes it.
 * `values` are the saved values, or the saved values with a waiting card's on top.
 */
export function templateAnswerFound(
  q: TemplateQuestionShape,
  values: Record<string, unknown>,
  opts: { languageAnswered: boolean; helplineSet?: boolean },
): boolean {
  const fills = (q.fills ?? []).map((f) => f.to);
  if (fills.includes('languages') && opts.languageAnswered) return true;
  // FX15 B-C5: a question that fills the helpline puts its number in every crisis reply. A phone
  // number elsewhere (the centre's details as an exact answer) doesn't, so it is answered only
  // when the helpline itself is set.
  if (fills.includes('helpline') && opts.helplineSet !== undefined) {
    return opts.helplineSet;
  }
  const places = textOf([
    values.humanContact,
    values.handover,
    values.ownerNotes,
    values.exactAnswers,
  ]);
  if (
    (q.kind === 'phone' || fills.includes('helpline')) &&
    PHONE.test(places)
  ) {
    return true;
  }
  if (ASKS_HOURS.test(q.ask) && q.kind !== 'yes_no' && HOURS.test(places)) {
    return true;
  }
  if (fills.includes('fact')) {
    const ask = plainWords(q.ask);
    if (
      ask &&
      textOf(values.ownerNotes)
        .split('\n')
        .some((line) => {
          const words = plainWords(line);
          return words.startsWith(ask) && words.length > ask.length;
        })
    ) {
      return true;
    }
  }
  return false;
}
