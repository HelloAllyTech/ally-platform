/**
 * The composer agent's rules (chunk 10f), pure so the service and the evals share them. The model
 * proposes a list of actions; code keeps only actions it can carry out against what it sent (an
 * open question to answer, a listed earlier answer, a listed person, a listed idea), and falls
 * back to the simple rule when nothing usable is left.
 */

export const COMPOSER_ACTION_KINDS = [
  'answer',
  'new_idea',
  'question_back',
  'correction',
  'pass',
  'not_sure',
  'skip',
  'same_as',
  'undo_previous',
] as const;
export type ComposerActionKind = (typeof COMPOSER_ACTION_KINDS)[number];

/** Actions that settle the open question: only one per message. */
const ON_QUESTION: ReadonlySet<ComposerActionKind> = new Set([
  'answer',
  'question_back',
  'pass',
  'not_sure',
  'skip',
]);

/** Actions the reply must name in one line (a person might not expect them). */
export const UNEXPECTED: ReadonlySet<ComposerActionKind> = new Set([
  'new_idea',
  'correction',
  'same_as',
  'pass',
  'undo_previous',
]);

/** Actions Undo can reverse. Answers are fixed with a correction instead. */
export const COMPOSER_UNDOABLE: ReadonlySet<ComposerActionKind> = new Set([
  'new_idea',
  'same_as',
]);

export const COMPOSER_AGENT_LIMITS = {
  MAX_ACTIONS: 3,
  TEXT_MAX: 4000,
  REPLY_MAX: 600,
  MAX_TOKENS: 700,
  TIMEOUT_MS: 20_000,
  /** Calls per person per IST day; past it, the simple rule applies. */
  DAILY_CAP: 300,
  /** Context sizes. */
  CONVERSATION_TURNS: 12,
  OTHER_IDEAS: 25,
  IDEA_SUMMARY_CHARS: 200,
  LOOKED_UP: 6,
  /** On Home with no idea in view, "the previous action" is the asker's last turn this recent. */
  PREVIOUS_WINDOW_MS: 30 * 60_000,
} as const;

export const PRODUCT_HUB_COMPOSER_AGENT_TASK_ID = 'product-hub-composer-agent';

export interface PlannedAction {
  kind: ComposerActionKind;
  /** An id code sent: a question, a person (as a string) or an idea; '' when none. */
  target: string;
  text: string;
}

/** What code sent the model, so a target can only be something it was shown. */
export interface ComposerPlanContext {
  /** The open question's id, when one waits for this person. */
  questionId: string | null;
  /** The idea the chat is about (needed to link it to another). */
  ideaId: string | null;
  answeredIds: ReadonlySet<string>;
  otherIdeaIds: ReadonlySet<string>;
  peopleIds: ReadonlySet<number>;
  /** An undoable earlier turn exists. */
  hasPrevious: boolean;
}

export interface ComposerPlan {
  actions: PlannedAction[];
  reply: string;
  /** False when the model's answer was unreadable or left nothing usable: the simple rule ran. */
  fromModel: boolean;
}

const str = (v: unknown, max: number) =>
  typeof v === 'string' ? v.trim().slice(0, max) : '';

/** The simple rule: a waiting question means the message answers it; otherwise a new idea. */
export function simpleRule(
  ctx: Pick<ComposerPlanContext, 'questionId'>,
  words: string,
): PlannedAction[] {
  return ctx.questionId
    ? [{ kind: 'answer', target: ctx.questionId, text: words }]
    : [{ kind: 'new_idea', target: '', text: words }];
}

/** Keeps one action if code can carry it out against `ctx`, filling what the model left out. */
function keep(
  a: PlannedAction,
  ctx: ComposerPlanContext,
  words: string,
): PlannedAction | null {
  switch (a.kind) {
    case 'answer':
    case 'not_sure':
    case 'skip':
    case 'question_back':
      if (!ctx.questionId) return null;
      if (a.kind === 'answer' && !a.text) a.text = words;
      return { ...a, target: ctx.questionId };
    case 'pass':
      if (!ctx.questionId || !ctx.peopleIds.has(Number(a.target))) return null;
      return a;
    case 'correction':
      return ctx.answeredIds.has(a.target) && a.text ? a : null;
    case 'same_as':
      return ctx.ideaId &&
        a.target !== ctx.ideaId &&
        ctx.otherIdeaIds.has(a.target)
        ? a
        : null;
    case 'new_idea':
      return { ...a, text: a.text || words };
    case 'undo_previous':
      return ctx.hasPrevious ? { ...a, target: '', text: '' } : null;
  }
}

/**
 * Reads the model's JSON into actions code can carry out. Drops unknown kinds and targets code
 * didn't send, keeps one action on the open question, puts undo first, caps the list, and falls
 * back to the simple rule when nothing usable is left.
 */
export function readComposerPlan(
  text: string | null | undefined,
  ctx: ComposerPlanContext,
  words: string,
): ComposerPlan {
  let obj: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(text ?? '');
    if (parsed && typeof parsed === 'object')
      obj = parsed as Record<string, unknown>;
  } catch {
    obj = {};
  }
  const raw = Array.isArray(obj.actions) ? obj.actions : [];
  const out: PlannedAction[] = [];
  const seen = new Set<string>();
  let onQuestion = false;
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const r = item as Record<string, unknown>;
    const kind = r.kind as ComposerActionKind;
    if (!COMPOSER_ACTION_KINDS.includes(kind)) continue;
    const a = keep(
      {
        kind,
        target:
          typeof r.target === 'number' ? String(r.target) : str(r.target, 80),
        text: str(r.text, COMPOSER_AGENT_LIMITS.TEXT_MAX),
      },
      ctx,
      words,
    );
    if (!a) continue;
    if (ON_QUESTION.has(a.kind)) {
      if (onQuestion) continue;
      onQuestion = true;
    }
    const key = `${a.kind}|${a.target}|${a.text}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(a);
  }
  out.sort(
    (a, b) =>
      Number(b.kind === 'undo_previous') - Number(a.kind === 'undo_previous'),
  );
  const actions = out.slice(0, COMPOSER_AGENT_LIMITS.MAX_ACTIONS);
  if (!actions.length) {
    return { actions: simpleRule(ctx, words), reply: '', fromModel: false };
  }
  return {
    actions,
    reply: str(obj.reply, COMPOSER_AGENT_LIMITS.REPLY_MAX),
    fromModel: true,
  };
}

/** What one carried-out action changed (stored on the turn; Undo reads it). */
export interface ActionResult {
  kind: ComposerActionKind;
  target: string;
  text: string;
  status: 'done' | 'failed';
  /** The idea a new_idea created, the idea linked to, the person passed to (names for replies). */
  ideaId?: string;
  title?: string;
  name?: string;
  undoable: boolean;
  undoneAt?: string | null;
  error?: string;
}

/**
 * The one line code says when the model's reply is empty but an action needs naming, so a
 * misread is always visible. Plain answers need no line.
 */
export function whatIDid(results: ActionResult[]): string {
  const lines: string[] = [];
  const done = results.filter((r) => r.status === 'done');
  const answered = done.find((r) => r.kind === 'answer');
  const created = done.find((r) => r.kind === 'new_idea');
  if (answered && created) {
    return `Saved your answer, and started '${created.title ?? 'that'}' as its own idea.`;
  }
  for (const r of done) {
    if (r.kind === 'new_idea')
      lines.push(`Started '${r.title ?? 'that'}' as its own idea.`);
    if (r.kind === 'correction') lines.push(`Updated your earlier answer.`);
    if (r.kind === 'same_as')
      lines.push(`Linked this to '${r.title ?? 'that idea'}'.`);
    if (r.kind === 'pass')
      lines.push(`Passed the question to ${r.name ?? 'them'}.`);
    if (r.kind === 'undo_previous') lines.push('Undone.');
  }
  return lines.join(' ');
}

/** Whether a reply is needed from code: an unexpected action ran and the model said nothing. */
export function needsLine(reply: string, results: ActionResult[]): boolean {
  return (
    !reply.trim() &&
    results.some((r) => r.status === 'done' && UNEXPECTED.has(r.kind))
  );
}

/** Failures said plainly, so nothing goes missing silently. */
export function failedLine(results: ActionResult[]): string {
  const failed = results.filter((r) => r.status === 'failed');
  if (!failed.length) return '';
  return failed.some((r) => r.kind === 'answer')
    ? "Your answer couldn't be saved. Try again."
    : "Part of that couldn't be done. Try again, or use the buttons.";
}
