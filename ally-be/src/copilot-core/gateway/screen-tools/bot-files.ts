import { listPurpose, listReadiness } from 'src/chatbot/lists/list-purpose';
import type { OwnerListView } from 'src/chatbot/lists/list-owner.service';
import type { CopilotRunClaims } from '../copilot-run-token.service';
import type { CopilotCoreDeps } from '../copilot-deps';

/**
 * AF2 steps 5–6: the whole bot as readable files, for the Copilot to read and compare before and
 * after a build, and the list checker. Read-only: every write goes through a tool and its card.
 * Entries people made, keys and contacts never appear; a list shows its own entries by count.
 */
export const BOT_FILES_TOOL = 'read_bot_files';

export interface BotFile {
  path: string;
  text: string;
}

/** Details that hold someone's personal data: the list must know whose entry it is. */
const PERSONAL_TYPES = new Set(['phone', 'email', 'relation']);

export interface ListCheck {
  list: string;
  ready: boolean;
  /** What it is for, in the words of TL-3's {job}. */
  job: string;
  /** What stops it, in plain words (TL-3's {missing}); empty when ready. */
  missing: string[];
}

/**
 * The list checker (step 6): whether a list can do its job. AF1's `listReadiness` (fields, the
 * switch its purpose needs) and, for a list the bot fills with personal details, whose entry it
 * is. Pure: it reads the list as the Lists screen gets it.
 */
export function checkList(list: OwnerListView): ListCheck {
  const fields = list.fields.filter((f) => !f.archived_at);
  const purpose = listPurpose({ ...list, fields });
  const job =
    purpose === 'fills'
      ? 'take entries'
      : purpose === 'looks_up'
        ? 'answer from its entries'
        : 'be used by the bot';
  const missing: string[] = [];
  const ready = listReadiness({ ...list, fields }, list.abilities);
  if (ready === 'no_fields') missing.push('it has no details yet');
  if (ready === 'cant_do_its_job')
    missing.push(
      purpose === 'fills' ? 'Add and Change are both off' : 'Look up is off',
    );
  if (purpose === 'fills') {
    const personal = fields.filter((f) => PERSONAL_TYPES.has(String(f.type)));
    if (personal.length && !list.settings?.person_field)
      missing.push(
        `it keeps ${personal.map((f) => f.label).join(', ')} but not whose entry it is`,
      );
  }
  if (purpose === 'staff_only' && list.record_count === 0)
    missing.push('the bot may not use it and it has no entries');
  return { list: list.name, ready: !missing.length, job, missing };
}

const lines = (...xs: (string | false | null | undefined)[]) =>
  xs.filter((x): x is string => typeof x === 'string').join('\n');

function listFile(list: OwnerListView): BotFile {
  const check = checkList(list);
  const fields = list.fields.filter((f) => !f.archived_at);
  return {
    path: `lists/${list.key}.md`,
    text: lines(
      `# ${list.name}`,
      '',
      '## Details',
      ...fields.map(
        (f) =>
          `- ${f.label} (${f.type}${f.required ? ', required' : ''}${
            f.agent_write ? ', the bot fills it in' : ''
          })`,
      ),
      '',
      '## Rules',
      ...(list.rules.length
        ? list.rules.map((r) => `- ${r.kind} ${JSON.stringify(r.config)}`)
        : ['- none']),
      '',
      '## What the bot may do',
      `- Look up: ${list.abilities.find === 'do_it' ? 'on' : 'off'}`,
      `- Add: ${list.abilities.create === 'do_it' ? 'on' : 'off'}`,
      `- Change: ${list.abilities.update === 'do_it' ? 'on' : 'off'}`,
      '',
      `Entries: ${list.record_count}`,
      '',
      check.ready
        ? 'Check: ready.'
        : `Check: can't ${check.job} yet: ${check.missing.join('; ')}.`,
    ),
  };
}

/** Each part the deps can read, as a file. A part that fails to read is left out, never invented. */
export async function botFiles(
  deps: CopilotCoreDeps,
  claims: CopilotRunClaims,
): Promise<BotFile[]> {
  const { chatbotId, userId } = claims;
  const files: BotFile[] = [];
  const tryAdd = async (make: () => Promise<BotFile | BotFile[] | null>) => {
    try {
      const got = await make();
      if (got) files.push(...(Array.isArray(got) ? got : [got]));
    } catch {
      // Not readable for this person or switched off: the file is simply absent.
    }
  };

  await tryAdd(async () => {
    const snapshot = await deps.registry.snapshot(chatbotId, userId);
    return {
      path: 'settings.md',
      text: lines(
        `# Settings${snapshot.live ? ' (live)' : ' (draft)'}`,
        '',
        ...snapshot.fields.map(
          (f) =>
            `## ${f.label} (${f.name})\n${
              typeof f.value === 'string'
                ? f.value
                : JSON.stringify(f.value, null, 1)
            }\n`,
        ),
      ),
    };
  });
  await tryAdd(async () =>
    deps.lists ? (await deps.lists.all(chatbotId, userId)).map(listFile) : null,
  );
  await tryAdd(async () => {
    if (!deps.quickReplies) return null;
    const { items } = await deps.quickReplies.read(chatbotId, userId);
    return {
      path: 'quick-replies.md',
      text: lines(
        '# Quick replies',
        '',
        ...items.map(
          (r) =>
            `- ${r.name}${r.state === 'own' ? '' : ' (from Ally)'}${
              r.active ? '' : ' (off)'
            }: ${r.responseText}`,
        ),
      ),
    };
  });
  return files;
}

/** read_bot_files: the file list with sizes, or one file whole. */
/** Characters of file text one read without a path carries (the gateway's cap is 12 000). */
const BOT_FILES_BUDGET = 8_000;

export async function readBotFiles(
  deps: CopilotCoreDeps,
  claims: CopilotRunClaims,
  args: Record<string, unknown>,
) {
  const files = await botFiles(deps, claims);
  const path = typeof args.path === 'string' ? args.path.trim() : '';
  if (path) {
    const file = files.find((f) => f.path === path);
    return file
      ? { ok: true, ...file }
      : { ok: false, error: 'no_such_file', files: files.map((f) => f.path) };
  }
  // AF2 (browser run): names alone left the model listing file names. The whole bot, each file
  // cut to its share of what one tool result may carry; `path` reads one file whole.
  const share = Math.max(
    400,
    Math.floor(BOT_FILES_BUDGET / Math.max(files.length, 1)),
  );
  return {
    ok: true,
    files: files.map((f) => ({
      path: f.path,
      text: f.text.length > share ? `${f.text.slice(0, share)}\n…` : f.text,
      ...(f.text.length > share ? { cut: true } : {}),
    })),
    lists: (deps.lists
      ? await deps.lists.all(claims.chatbotId, claims.userId).catch(() => [])
      : []
    ).map(checkList),
  };
}
