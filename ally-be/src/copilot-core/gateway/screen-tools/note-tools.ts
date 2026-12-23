import { versionOf } from 'src/bot-draft/home/home-fields';
import { checkMemoryLine } from 'src/copilot-core/memory/copilot-memory';
import type { CopilotRunClaims } from '../copilot-run-token.service';
import type { CopilotCoreDeps } from '../copilot-deps';
import { type ScreenRead, type ScreenTool, str } from './screen-tool';

/**
 * AF2 step 4 (AF2-PARITY.md J49): write_note. A decision the person asks the Copilot to keep ("we
 * chose X because Y") goes into the bot's NOTES.md (§9), the file the Copilot reads at every
 * start, through the memory's own line check: a line with a phone number, an email or an identity
 * number is refused, not masked. The file keeps every revision; a note is never taken back here.
 */
export const NOTE_TOOLS = ['write_note'] as const;

const PART = { kind: 'copilot_notes', key: 'NOTES.md', label: 'Notes' };

const REFUSED: Record<string, string> = {
  empty: 'What should I note?',
  too_long: 'That note is too long: say it in one or two lines.',
  personal_data:
    'A note never keeps a phone number, an email or an ID number. Say it without them.',
};

async function readShown(
  deps: CopilotCoreDeps,
  claims: CopilotRunClaims,
  plan: Record<string, any>,
): Promise<ScreenRead> {
  const file = await deps.memory!.read({
    scope: 'bot',
    chatbotId: claims.chatbotId,
  });
  const lines = file.body.split('\n').map((l) => l.replace(/^- /, ''));
  const shown = lines.includes(plan.line) ? [plan.line] : [];
  return { shown, version: versionOf({ shown } as never) };
}

const writeNote: ScreenTool = {
  name: 'write_note',
  async propose(deps, claims, args) {
    if (!deps.memory)
      return { refused: 'Notes are not kept for this bot.', code: 'refused' };
    const text = str(args.text ?? args.value, 600);
    const reason = str(args.reason, 300);
    const check = checkMemoryLine(reason ? `${text} (why: ${reason})` : text);
    if (!check.ok)
      return { refused: REFUSED[check.reason], code: 'wrong_shape' };
    const now = await readShown(deps, claims, { line: check.line });
    if (now.shown && (now.shown as string[]).length)
      return { refused: 'That is noted already.', code: 'unchanged' };
    return {
      part: PART,
      label: 'A note for this bot',
      before: [],
      after: [check.line],
      plan: { line: check.line },
      version: now.version,
      inverse: null,
      noUndo: 'Notes keep every version: ask me to note the correction.',
    };
  },
  async write(deps, claims, plan) {
    const saved = await deps.memory!.append(
      { scope: 'bot', chatbotId: claims.chatbotId },
      plan.line,
      { kind: 'builder', userId: claims.userId, reason: 'asked' },
    );
    if (!saved.ok) throw new Error(REFUSED[saved.reason]);
    return {};
  },
  read: readShown,
};

export const NOTE_SCREEN_TOOLS: ScreenTool[] = [writeNote];
