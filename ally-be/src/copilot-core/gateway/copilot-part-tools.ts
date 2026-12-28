import { ConflictException } from '@nestjs/common';
import { maskPersonalText } from 'src/knowledge-base/privacy/pii-scan';
import { versionOf } from 'src/bot-draft/home/home-fields';
import type { CopilotRunClaims } from './copilot-run-token.service';
import type { CopilotCoreDeps, CopilotPassage } from './copilot-deps';

/**
 * AF2 step 3: the change tools that are not one registry field (AF2-PARITY.md). Each one, as
 * `set_field` does, is a card first (nothing written), then the screen's own service as the
 * person who pressed Approve, at the card's before-value, then a read-back of the part itself.
 *
 * - `edit_passage`: words in one or more passages replaced (the Knowledge screen's edit).
 * - `add_passage`: a passage typed in (the copilot's add, which waits for Apply on a live bot).
 * - `remove_passage`: a passage that stops answering (the Knowledge screen's delete).
 *
 * `restore_change` is a field change (History's "Restore this version") and lives with the field
 * tools in the gateway. Undo of every one is History's own Undo (`undo_change`).
 */
export const PASSAGE_TOOLS = [
  'edit_passage',
  'add_passage',
  'remove_passage',
] as const;
export type PassageTool = (typeof PASSAGE_TOOLS)[number];

export const isPassageTool = (name: string): name is PassageTool =>
  (PASSAGE_TOOLS as readonly string[]).includes(name);

/** How many passages one edit card may change (one fact in every place it lives, J08). */
export const EDIT_MAX_PASSAGES = 6;
/** The book's own limit on a passage's length (`AddBookChunkDto`). */
export const PASSAGE_MAX_CHARS = 4000;

/** What a passage card keeps: exactly what Approve will write, so it writes what it showed. */
export interface PassagePlan {
  op: 'edit' | 'add' | 'remove';
  /** edit: each passage's new words; remove: the passage; add: none. */
  passages: Array<{ id: string; text: string | null }>;
  /** add: the words typed in. */
  text?: string;
}

export type PassageRefusal = {
  refused: string;
  code: 'gone' | 'unchanged' | 'wrong_shape' | 'refused';
};

export interface PassageProposal {
  label: string;
  /** Shown on the card, masked as the Knowledge screen masks it. */
  before: string | null;
  after: string | null;
  /** The passages' words now: Approve refuses if they moved since. */
  version: string;
  plan: PassagePlan;
  /** For the panel's knowledge card (`PendingKnowledgeChange`). */
  knowledge: {
    op: 'edit' | 'add' | 'delete';
    passageIds: string[];
    text?: string;
  };
}

const ids = (args: Record<string, any>): string[] =>
  [
    ...(Array.isArray(args.passage_ids) ? args.passage_ids : []),
    ...(args.passage_id ? [args.passage_id] : []),
  ]
    .map((id) => String(id ?? '').trim())
    .filter(Boolean)
    .filter((id, i, all) => all.indexOf(id) === i);

/** Every place `old` is in `text`: as written, else ignoring case. Null when it is not there. */
export function replaceWords(
  text: string,
  old: string,
  next: string,
): string | null {
  if (!old) return null;
  if (text.includes(old)) return text.split(old).join(next);
  const escaped = old.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(escaped, 'gi');
  return pattern.test(text) ? text.replace(pattern, next) : null;
}

const versionOfPassages = (passages: Array<CopilotPassage | null>) =>
  versionOf(passages.map((p) => (p ? [p.id, p.live, p.text] : null)));

const shown = (text: string | null) =>
  text == null ? null : maskPersonalText(text);

async function readPassages(
  deps: CopilotCoreDeps,
  claims: CopilotRunClaims,
  passageIds: string[],
): Promise<Array<CopilotPassage | null>> {
  return Promise.all(
    passageIds.map((id) => deps.book!.passage(claims.chatbotId, id)),
  );
}

/**
 * A passage card from the plan's args: the words now and after, read from the book, never from
 * what the plan says they are. Refused (never a card) when Approve could not write it.
 */
export async function proposePassage(
  deps: CopilotCoreDeps,
  claims: CopilotRunClaims,
  tool: PassageTool,
  args: Record<string, any>,
): Promise<PassageProposal | PassageRefusal> {
  if (!deps.book) {
    return { refused: 'Knowledge cannot be changed here.', code: 'refused' };
  }
  if (tool === 'add_passage') {
    const text = String(args.text ?? '').trim();
    if (!text)
      return { refused: 'Give the words to add.', code: 'wrong_shape' };
    if (text.length > PASSAGE_MAX_CHARS) {
      return {
        refused: 'That is too long for one passage.',
        code: 'wrong_shape',
      };
    }
    return {
      label: 'Knowledge',
      before: null,
      after: shown(text),
      version: versionOf(null),
      plan: { op: 'add', passages: [], text },
      knowledge: { op: 'add', passageIds: [], text },
    };
  }
  const wanted = ids(args).slice(
    0,
    tool === 'remove_passage' ? 1 : EDIT_MAX_PASSAGES,
  );
  if (!wanted.length) {
    return { refused: 'Which passage?', code: 'wrong_shape' };
  }
  const now = await readPassages(deps, claims, wanted);
  // Only passages a read in this run could name, still answering, and not held for review.
  if (now.some((p) => !p || !p.live || p.held)) {
    return { refused: 'That passage was not found.', code: 'gone' };
  }
  const passages = now as CopilotPassage[];
  const label = passages[0].sourceTitle || 'Knowledge';
  if (tool === 'remove_passage') {
    return {
      label,
      before: shown(passages[0].text),
      after: null,
      version: versionOfPassages(passages),
      plan: { op: 'remove', passages: [{ id: passages[0].id, text: null }] },
      knowledge: { op: 'delete', passageIds: [passages[0].id] },
    };
  }
  const old = String(args.old ?? '');
  const next = String(args.new ?? '');
  if (!old.trim()) {
    return { refused: 'Give the words to change.', code: 'wrong_shape' };
  }
  const edits = passages.map((p) => ({
    passage: p,
    text: replaceWords(p.text, old, next),
  }));
  // Every passage named must hold the words: a card never claims a change it cannot make.
  if (edits.some((e) => e.text === null)) {
    return {
      refused: 'Those words are not in that passage.',
      code: 'wrong_shape',
    };
  }
  const changed = edits.filter((e) => e.text !== e.passage.text);
  if (!changed.length) {
    return { refused: 'It already says that.', code: 'unchanged' };
  }
  if (changed.some((e) => e.text!.length > PASSAGE_MAX_CHARS)) {
    return {
      refused: 'That is too long for one passage.',
      code: 'wrong_shape',
    };
  }
  return {
    label,
    before: changed.map((e) => shown(e.passage.text)).join('\n\n'),
    after: changed.map((e) => shown(e.text)).join('\n\n'),
    version: versionOfPassages(passages),
    plan: {
      op: 'edit',
      passages: changed.map((e) => ({ id: e.passage.id, text: e.text })),
    },
    knowledge: {
      op: 'edit',
      passageIds: changed.map((e) => e.passage.id),
      text: changed[0].text!,
    },
  };
}

export interface PassageWrite {
  /** The passages as they are after the write, read back from the book. */
  back: Array<CopilotPassage | null>;
  /** What the read-back must show for the card to be done. */
  ok: boolean;
  waiting: boolean;
  operationId: string;
}

/**
 * Write an accepted passage card through the book, as the person. The passages are read first: if
 * any moved since the card (`version`), nothing is written (hook 3). Then each is read back.
 */
export async function writePassage(
  deps: CopilotCoreDeps,
  claims: CopilotRunClaims,
  plan: PassagePlan,
  version: string,
  options: { operationId: string; copilotMessageId: string | null },
): Promise<PassageWrite> {
  if (!deps.book)
    throw new ConflictException('Knowledge cannot be changed here.');
  const book = deps.book;
  if (plan.op !== 'add') {
    const now = await readPassages(
      deps,
      claims,
      plan.passages.map((p) => p.id),
    );
    if (versionOfPassages(now) !== version) {
      throw new ConflictException({
        errorCode: 'stale_field',
        message: 'It changed after the card was made.',
      });
    }
  }
  if (plan.op === 'add') {
    const added = await book.add(
      claims.chatbotId,
      claims.userId,
      plan.text ?? '',
      options,
    );
    // A passage waiting for Apply is in the waiting list, not the book people get yet.
    const back = added.waiting
      ? []
      : await readPassages(deps, claims, added.chunkIds);
    return {
      back,
      ok: added.waiting
        ? added.chunkIds.length > 0
        : back.length > 0 && back.every((p) => p?.live),
      waiting: added.waiting,
      operationId: options.operationId,
    };
  }
  if (plan.op === 'remove') {
    await book.remove(
      claims.chatbotId,
      claims.userId,
      plan.passages[0].id,
      options,
    );
    const back = await readPassages(deps, claims, [plan.passages[0].id]);
    return {
      back,
      ok: back.every((p) => !p?.live),
      waiting: false,
      operationId: options.operationId,
    };
  }
  const made: string[] = [];
  for (const passage of plan.passages) {
    const result = await book.edit(
      claims.chatbotId,
      claims.userId,
      passage.id,
      passage.text ?? '',
      options,
    );
    made.push(result.chunkId);
  }
  const back = await readPassages(deps, claims, made);
  return {
    back,
    ok: back.every((p, i) => p?.live && p.text === plan.passages[i].text),
    waiting: false,
    operationId: options.operationId,
  };
}
