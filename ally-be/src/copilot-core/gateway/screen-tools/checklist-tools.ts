import { versionOf } from 'src/bot-draft/home/home-fields';
import type { CopilotRunClaims } from '../copilot-run-token.service';
import type { CopilotCoreDeps } from '../copilot-deps';
import { type ScreenRead, type ScreenTool, str } from './screen-tool';

/**
 * AF2 step 4 (AF2-PARITY.md J36): mark_checklist. Two checklist items only the owner can say are
 * done: they shared the chat page's link, or what the bot learned looks right to them. The
 * Copilot ticks one only when the person says so, on a card; a tick stays (the checklist keeps
 * the first time), so there is no Undo.
 */
export const CHECKLIST_TOOLS = ['mark_checklist'] as const;

const MARKS = {
  shared: { key: 'shared', label: 'You shared the link' },
  learned_checked: {
    key: 'learnedChecked',
    label: 'What it learned looks right',
  },
} as const;
type Mark = keyof typeof MARKS;

const PART = { kind: 'checklist', key: 'checklist', label: 'Checklist' };

const markOf = (value: unknown): Mark | null => {
  const v = str(value, 40)
    .toLowerCase()
    .replace(/[\s-]+/g, '_');
  if (['shared', 'share', 'link', 'shared_link'].includes(v)) return 'shared';
  if (['learned', 'learned_checked', 'learnt', 'learned_ok'].includes(v))
    return 'learned_checked';
  return null;
};

async function readShown(
  deps: CopilotCoreDeps,
  claims: CopilotRunClaims,
  plan: Record<string, any>,
): Promise<ScreenRead> {
  const marks = await deps.checklist!.marks(claims.chatbotId, claims.userId);
  const shown = Boolean(marks[MARKS[plan.mark as Mark].key]);
  return { shown, version: versionOf({ shown } as never) };
}

const markChecklist: ScreenTool = {
  name: 'mark_checklist',
  async propose(deps, claims, args) {
    if (!deps.checklist)
      return {
        refused: 'The checklist is not on for this bot.',
        code: 'refused',
      };
    const mark = markOf(args.mark ?? args.value ?? args.op);
    if (!mark) {
      return {
        refused:
          'Only "shared" (you shared the link) or "learned" (what it learned looks right) can be ticked here.',
        code: 'wrong_shape',
      };
    }
    const now = await readShown(deps, claims, { mark });
    if (now.shown)
      return { refused: 'It is ticked already.', code: 'unchanged' };
    return {
      part: PART,
      label: MARKS[mark].label,
      before: false,
      after: true,
      plan: { mark },
      version: now.version,
      inverse: null,
      noUndo: 'A ticked item stays ticked.',
    };
  },
  async write(deps, claims, plan) {
    await deps.checklist!.mark(claims.chatbotId, claims.userId, plan.mark);
    return {};
  },
  read: readShown,
};

export const CHECKLIST_SCREEN_TOOLS: ScreenTool[] = [markChecklist];
