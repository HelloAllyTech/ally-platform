import { ConflictException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { versionOf } from 'src/bot-draft/home/home-fields';
import type { CopilotRunClaims } from '../copilot-run-token.service';
import type { CopilotCoreDeps } from '../copilot-deps';
import { LIST_SCREEN_TOOLS } from './list-tools';
import { PAGE_SCREEN_TOOLS } from './page-tools';
import { RULE_SCREEN_TOOLS } from './rule-tools';
import { SHELF_SCREEN_TOOLS } from './shelf-tools';
import { NOTE_SCREEN_TOOLS } from './note-tools';
import { REPORT_SCREEN_TOOLS } from '../../reports/report-tools';
import { RELEASE_SCREEN_TOOLS } from '../../releases/release-tools';
import { CHECKLIST_SCREEN_TOOLS } from './checklist-tools';
import { CHECKUP_SCREEN_TOOLS } from './checkup-tools';
import { QUICK_REPLY_SCREEN_TOOLS } from './quick-reply-tools';
import { SOURCE_SCREEN_TOOLS } from './source-tools';
import { CARE_SCREEN_TOOLS } from './care-tools';
import { BOT_SCREEN_TOOLS } from './bot-tools';
import { MEDIA_SCREEN_TOOLS } from './media-tools';
import { PLAN_SCREEN_TOOLS } from './plan-tools';
import { ROW_SCREEN_TOOLS } from './row-tools';
import { SAFETY_SCREEN_TOOLS } from './safety-tools';
import {
  type ScreenInverse,
  type ScreenPart,
  type ScreenTool,
  isRefusal,
} from './screen-tool';

/** Every screen tool (AF2 step 4), by name. */
export const SCREEN_TOOLS: Readonly<Record<string, ScreenTool>> =
  Object.fromEntries(
    [
      ...LIST_SCREEN_TOOLS,
      ...PAGE_SCREEN_TOOLS,
      ...RULE_SCREEN_TOOLS,
      ...SHELF_SCREEN_TOOLS,
      ...NOTE_SCREEN_TOOLS,
      ...CHECKLIST_SCREEN_TOOLS,
      ...CHECKUP_SCREEN_TOOLS,
      ...QUICK_REPLY_SCREEN_TOOLS,
      ...SOURCE_SCREEN_TOOLS,
      ...CARE_SCREEN_TOOLS,
      ...BOT_SCREEN_TOOLS,
      ...MEDIA_SCREEN_TOOLS,
      ...PLAN_SCREEN_TOOLS,
      ...ROW_SCREEN_TOOLS,
      ...SAFETY_SCREEN_TOOLS,
      // AF3-R: reports and watches in the person's own thread.
      ...REPORT_SCREEN_TOOLS,
      // AF3-L: publish a live bot's waiting changes after its diff, and roll back.
      ...RELEASE_SCREEN_TOOLS,
    ].map((t) => [t.name, t]),
  );

export const SCREEN_TOOL_NAMES: readonly string[] = Object.keys(SCREEN_TOOLS);

export const isScreenTool = (name: string): boolean =>
  Object.prototype.hasOwnProperty.call(SCREEN_TOOLS, name);

/** What a screen card keeps (`CopilotCoreCard.graph.screen`). */
export interface ScreenCardPlan {
  tool: string;
  plan: Record<string, any>;
  part: ScreenPart;
  inverse: ScreenInverse | null;
  noUndo?: string;
  /** An Undo card: the change it takes back. */
  undoes?: string;
}

/**
 * A screen change the Copilot made, kept on the person's Copilot session: these screens keep no
 * History, so this is what `read_history` lists and `undo_change` takes back (with the inverse).
 */
export interface ScreenChangeRow {
  id: string;
  tool: string;
  part: ScreenPart;
  label: string;
  before: unknown;
  after: unknown;
  at: string;
  inverse: ScreenInverse | null;
  noUndo?: string;
  undone: boolean;
  undoes: string | null;
}

/** How many screen changes a session keeps for Undo. */
export const SCREEN_CHANGES_KEPT = 30;

export const screenChangesOf = (
  metadata: Record<string, any> | null | undefined,
): ScreenChangeRow[] =>
  Array.isArray(metadata?.screenChanges) ? metadata!.screenChanges : [];

/** Key order is not compared: a card read back from jsonb has its keys reordered. */
export const sameShown = (a: unknown, b: unknown) =>
  versionOf(a ?? null) === versionOf(b ?? null);

/**
 * Write an accepted screen card as the person: refused when the part moved since the card
 * (never overwritten), then the screen's own call, then a read-back of the part.
 */
export async function writeScreen(
  deps: CopilotCoreDeps,
  claims: CopilotRunClaims,
  screen: ScreenCardPlan,
  card: { label: string; after: unknown; before: unknown },
  beforeHash: string,
): Promise<{ ok: boolean; shown: unknown; row: ScreenChangeRow }> {
  const tool = SCREEN_TOOLS[screen.tool];
  const now = await tool.read(deps, claims, screen.plan);
  if (now.version !== beforeHash) {
    throw new ConflictException({
      errorCode: 'stale_field',
      message: 'It changed after the card was made.',
    });
  }
  const written = await tool.write(deps, claims, screen.plan);
  const back = await tool.read(deps, claims, screen.plan);
  const ok = sameShown(back.shown, card.after);
  const inverse =
    written.inverse !== undefined ? written.inverse : screen.inverse;
  const row: ScreenChangeRow = {
    id: randomUUID(),
    tool: screen.tool,
    part: screen.part,
    label: card.label,
    before: card.before,
    after: back.shown,
    at: new Date().toISOString(),
    inverse,
    ...(inverse ? {} : { noUndo: screen.noUndo }),
    undone: false,
    undoes: screen.undoes ?? null,
  };
  if (ok) await keepRow(deps, claims, row);
  return { ok, shown: back.shown, row };
}

/** Keep the change for Undo, and mark the change an Undo took back. */
async function keepRow(
  deps: CopilotCoreDeps,
  claims: CopilotRunClaims,
  row: ScreenChangeRow,
): Promise<void> {
  if (!deps.sessions.patchMetadata) return;
  const session = await deps.sessions.ensure(claims.chatbotId, claims.userId);
  const rows = screenChangesOf(session.metadata).map((r) =>
    r.id === row.undoes ? { ...r, undone: true } : r,
  );
  await deps.sessions.patchMetadata(session.id, {
    screenChanges: [row, ...rows].slice(0, SCREEN_CHANGES_KEPT),
  });
}

export { isRefusal };
