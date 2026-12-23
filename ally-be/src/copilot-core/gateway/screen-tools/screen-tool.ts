import type { CopilotRunClaims } from '../copilot-run-token.service';
import type { CopilotCoreDeps } from '../copilot-deps';

/**
 * AF2 step 4: a change tool over a screen that is not a registry field (a list, a test question,
 * a media file…). Each one, as `set_field` does, is a card first (nothing written), then the
 * screen's own service as the person who pressed Approve, at the card's before-value, then a
 * read-back of the part itself. Its Undo is the same tool with the inverse arguments, proposed
 * as a new card, since these screens keep no History of their own.
 */
export interface ScreenPart {
  /** What it is: `list`, `checkup`, `media`… */
  kind: string;
  /** Which one: the list's key, the case's id… */
  key: string;
  label: string;
}

/** The tool call that puts a change back: the same screen, the inverse arguments. */
export interface ScreenInverse {
  tool: string;
  args: Record<string, unknown>;
}

export interface ScreenDraft {
  part: ScreenPart;
  /** The card's words, as the screen shows them. */
  label: string;
  before: unknown;
  after: unknown;
  /** Exactly what Approve writes, so it writes what it showed. */
  plan: Record<string, unknown>;
  /** The part now: Approve refuses if it moved since. */
  version: string;
  /** The Undo, or null when the screen can't take it back (with why, for the receipt). */
  inverse: ScreenInverse | null;
  noUndo?: string;
  /** A change that opens up what the bot may do with people's data asks the stronger confirm. */
  kind?: 'change' | 'confirm';
  /** AF3-X step 5: what the card should say beside the change (an import's rows left out). */
  reason?: string;
}

export type ScreenRefusal = {
  refused: string;
  code: 'gone' | 'unchanged' | 'wrong_shape' | 'refused' | 'role';
};

export const isRefusal = (v: unknown): v is ScreenRefusal =>
  !!v && typeof v === 'object' && 'refused' in v;

export interface ScreenRead {
  /** The part as the card shows it (comparable with the card's `after`). */
  shown: unknown;
  version: string;
}

export interface ScreenWrite {
  waiting?: boolean;
  /** An inverse that only the write can know (a new rule's id). */
  inverse?: ScreenInverse | null;
}

export interface ScreenTool {
  name: string;
  propose(
    deps: CopilotCoreDeps,
    claims: CopilotRunClaims,
    args: Record<string, any>,
  ): Promise<ScreenDraft | ScreenRefusal>;
  write(
    deps: CopilotCoreDeps,
    claims: CopilotRunClaims,
    plan: Record<string, any>,
  ): Promise<ScreenWrite>;
  /** The part now, for the stale check before the write and the read-back after it. */
  read(
    deps: CopilotCoreDeps,
    claims: CopilotRunClaims,
    plan: Record<string, any>,
  ): Promise<ScreenRead>;
}

/** Text a model sent: trimmed, at most `max` characters. */
export const str = (value: unknown, max = 300): string =>
  typeof value === 'string' ? value.trim().slice(0, max) : '';

/** An object a model sent, or JSON text of one (strict output has no free maps). */
export const objectOf = (value: unknown): Record<string, any> | null => {
  if (typeof value === 'string' && value.trim().startsWith('{')) {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, any>)
    : null;
};

/** Same words, case and spaces aside. */
export const sameWords = (a: unknown, b: unknown): boolean =>
  String(a ?? '')
    .trim()
    .toLowerCase() ===
  String(b ?? '')
    .trim()
    .toLowerCase();

export const slugOf = (label: string): string =>
  label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60) || 'detail';
