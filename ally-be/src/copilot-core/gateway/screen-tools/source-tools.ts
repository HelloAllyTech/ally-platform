import { versionOf } from 'src/bot-draft/home/home-fields';
import type { CopilotRunClaims } from '../copilot-run-token.service';
import type {
  CopilotCoreDeps,
  CopilotSource,
  CopilotSourcesDeps,
} from '../copilot-deps';
import {
  type ScreenRead,
  type ScreenRefusal,
  type ScreenTool,
  isRefusal,
  sameWords,
  str,
} from './screen-tool';

/**
 * AF2 step 4 (AF2-PARITY.md J03, J04, J06, J08, J09): what the bot reads, as Knowledge →
 * Sources shows it. `add_source` adds pasted text, a web page, or a copy from Ally's library,
 * renames one of its own, or brings back a removed page (Undo). `remove_source` takes a source
 * off the bot, or forgets a website that couldn't be read. `reread_source` reads one again. A
 * file upload stays by hand (it comes from the person's device); passages typed by hand are
 * changed one by one with the passage tools.
 */
export const SOURCE_TOOLS = [
  'add_source',
  'remove_source',
  'reread_source',
] as const;

/** Pasted text longer than this is a file: upload it on the Knowledge screen. */
export const SOURCE_TEXT_MAX = 50_000;

const PART = { kind: 'knowledge_sources', key: 'sources', label: 'Knowledge' };

const refuse = (
  refused: string,
  code: ScreenRefusal['code'] = 'wrong_shape',
): ScreenRefusal => ({ refused, code });

/** The service's own words when it refuses. */
const refusalOf = (error: unknown): ScreenRefusal => {
  const e = error as { response?: { message?: unknown }; message?: unknown };
  const said = e?.response?.message ?? e?.message;
  const text = Array.isArray(said) ? said.join(' ') : String(said ?? '');
  return refuse(text.slice(0, 300) || 'Knowledge refused that.');
};

const sourcesOf = (deps: CopilotCoreDeps): CopilotSourcesDeps | null =>
  deps.sources ?? null;

const active = (all: readonly CopilotSource[]) =>
  all.filter((s) => !s.archived && !s.removed);

/** What the bot reads, as the card shows it: each source's title. */
export const sourcesShown = (all: readonly CopilotSource[]): string[] =>
  active(all)
    .map((s) => s.title)
    .sort();

const isUrl = (v: string) => /^https?:\/\/[^\s/]+\.[^\s]+$/i.test(v);

/** One source the person named: by title, address or id, among those it reads now. */
function sourceNamed(
  all: readonly CopilotSource[],
  named: unknown,
): CopilotSource | ScreenRefusal {
  const v = str(named, 500);
  if (!v) return refuse('Which source? Give its title or address.');
  const live = active(all);
  const found =
    live.find((s) => s.id === v) ??
    live.find((s) => s.url && sameWords(s.url, v)) ??
    live.find((s) => sameWords(s.title, v));
  if (found) return found;
  return refuse(
    live.length
      ? `No source "${v}". It reads: ${live.map((s) => `"${s.title}"`).join(', ')}.`
      : 'It reads no sources yet.',
    'gone',
  );
}

const TYPED =
  'Passages typed by hand are changed one by one: edit or remove the passage itself.';

/** The reread card's words: read again, or when it was last read. */
const readLine = (s: CopilotSource, again: boolean) =>
  again
    ? `${s.title}: being read again`
    : `${s.title}: last read ${s.lastReadAt ? s.lastReadAt.slice(0, 10) : 'never'}`;

const readingNow = (s: CopilotSource) =>
  ['pending', 'processing', 'indexing'].includes(String(s.status));

async function readSources(
  deps: CopilotCoreDeps,
  claims: CopilotRunClaims,
  plan: Record<string, any>,
): Promise<ScreenRead> {
  const api = sourcesOf(deps)!;
  let shown: unknown;
  if (plan.op === 'reread') {
    const all = await api.list(claims.chatbotId, claims.userId);
    const s = all.find((x) => x.id === plan.id);
    // Read again once it is reading, or once it has a newer read than the card saw.
    const again =
      !!s && (readingNow(s) || (s.lastReadAt ?? null) !== (plan.since ?? null));
    shown = s ? readLine(s, again) : null;
  } else if (plan.op === 'forget_failed') {
    shown = (await api.crawlFailed(claims.chatbotId, claims.userId))
      ? 'Website: could not be read'
      : 'Website: forgotten';
  } else {
    shown = sourcesShown(await api.list(claims.chatbotId, claims.userId));
  }
  return { shown, version: versionOf({ shown } as never) };
}

function card(
  label: string,
  before: unknown,
  after: unknown,
  plan: Record<string, unknown>,
  inverse: { tool: string; args: Record<string, unknown> } | null,
  noUndo?: string,
) {
  return {
    part: PART,
    label,
    before,
    after,
    plan,
    version: versionOf({ shown: before } as never),
    inverse,
    ...(noUndo ? { noUndo } : {}),
  };
}

const addSource: ScreenTool = {
  name: 'add_source',
  async propose(deps, claims, args) {
    const api = sourcesOf(deps);
    if (!api) return refuse('Knowledge is not on for this bot.', 'refused');
    try {
      const all = await api.list(claims.chatbotId, claims.userId);
      const before = sourcesShown(all);
      const op = str(args.op, 20).toLowerCase() || (args.url ? 'page' : 'text');

      if (op === 'text') {
        const title = str(args.title, 300);
        const text = typeof args.text === 'string' ? args.text.trim() : '';
        if (!title || !text)
          return refuse('Give the text a title and the words it should read.');
        if (text.length > SOURCE_TEXT_MAX)
          return refuse(
            'That is long for pasted text: upload it as a file on the Knowledge screen.',
          );
        return card(
          `Add "${title}" to what it reads`,
          before,
          [...before, title].sort(),
          { op: 'text', title, text },
          null,
        );
      }

      if (op === 'page') {
        const url = str(args.url ?? args.value, 500);
        if (!isUrl(url))
          return refuse(
            "Give the page's full address, starting with https://.",
          );
        if (active(all).some((s) => s.url && sameWords(s.url, url)))
          return refuse('It reads that page already.', 'unchanged');
        const title = str(args.title, 300) || url;
        return card(
          `Read the page ${url}`,
          before,
          [...before, title].sort(),
          { op: 'page', url, title },
          null,
        );
      }

      if (op === 'pool') {
        const wanted = str(args.source ?? args.title, 300);
        const pool = await api.pool(claims.chatbotId, claims.userId);
        const doc =
          pool.find((d) => d.id === wanted) ??
          pool.find((d) => sameWords(d.title, wanted));
        if (!doc)
          return refuse(
            pool.length
              ? `Ally's library has no "${wanted}". It has: ${pool
                  .slice(0, 12)
                  .map((d) => `"${d.title}"`)
                  .join(', ')}.`
              : "Ally's library is empty.",
            'gone',
          );
        return card(
          `Copy "${doc.title}" from Ally's library`,
          before,
          [...before, doc.title].sort(),
          { op: 'pool', id: doc.id },
          null,
        );
      }

      if (op === 'rename') {
        const source = sourceNamed(all, args.source);
        if (isRefusal(source)) return source;
        if (source.kind === 'typed' || source.kind === 'shared')
          return refuse('Only its own documents and pages can be renamed.');
        const title = str(args.title, 300);
        if (!title) return refuse('Give the new title.');
        if (title === source.title)
          return refuse('It has that title already.', 'unchanged');
        return card(
          `Rename "${source.title}" to "${title}"`,
          before,
          before.map((t) => (t === source.title ? title : t)).sort(),
          { op: 'rename', id: source.id, title },
          {
            tool: 'add_source',
            args: { op: 'rename', source: source.id, title: source.title },
          },
        );
      }

      if (op === 'restore') {
        // The Undo of a removed website page: the removal's own event.
        const event = str(args.event ?? args.value, 80);
        const back = (await api.list(claims.chatbotId, claims.userId)).find(
          (s) => s.removed && s.eventId === event,
        );
        if (!back)
          return refuse('That page can no longer be brought back.', 'gone');
        return card(
          `Bring back "${back.title}"`,
          before,
          [...before, back.title].sort(),
          { op: 'restore', event },
          { tool: 'remove_source', args: { source: back.id } },
        );
      }
    } catch (error) {
      return refusalOf(error);
    }
    return refuse(
      "Add pasted text, a web page, or a copy from Ally's library; or rename one of its own.",
    );
  },
  async write(deps, claims, plan) {
    const api = sourcesOf(deps)!;
    const { chatbotId, userId } = claims;
    const undoOf = (id: string) => ({
      inverse: { tool: 'remove_source', args: { source: id } },
    });
    if (plan.op === 'text')
      return undoOf(
        await api.addText(chatbotId, userId, {
          title: plan.title,
          text: plan.text,
        }),
      );
    if (plan.op === 'page')
      return undoOf(
        await api.addPage(chatbotId, userId, {
          title: plan.title,
          url: plan.url,
        }),
      );
    if (plan.op === 'pool') {
      const ids = await api.addFromPool(chatbotId, userId, String(plan.id));
      return ids.length === 1 ? undoOf(ids[0]) : {};
    }
    if (plan.op === 'rename') {
      await api.rename(chatbotId, userId, String(plan.id), String(plan.title));
      return {};
    }
    if (plan.op === 'restore') {
      await api.restore(chatbotId, userId, String(plan.event));
      return {};
    }
    throw new Error(`add_source: unknown op ${String(plan.op)}`);
  },
  read: (deps, claims, plan) => readSources(deps, claims, plan),
};

const removeSource: ScreenTool = {
  name: 'remove_source',
  async propose(deps, claims, args) {
    const api = sourcesOf(deps);
    if (!api) return refuse('Knowledge is not on for this bot.', 'refused');
    try {
      const op = str(args.op, 20).toLowerCase();
      if (op === 'forget_failed') {
        if (!(await api.crawlFailed(claims.chatbotId, claims.userId)))
          return refuse('No website failed to read.', 'unchanged');
        return card(
          "Forget the website that couldn't be read",
          'Website: could not be read',
          'Website: forgotten',
          { op: 'forget_failed' },
          null,
          'Add the website again to try it again.',
        );
      }
      const all = await api.list(claims.chatbotId, claims.userId);
      const source = sourceNamed(all, args.source ?? args.title ?? args.url);
      if (isRefusal(source)) return source;
      if (source.kind === 'typed') return refuse(TYPED, 'refused');
      if (!source.canRemove)
        return refuse(
          'That source can only be removed on the Knowledge screen.',
          'refused',
        );
      const before = sourcesShown(all);
      const after = [...before];
      after.splice(after.indexOf(source.title), 1);
      return card(
        `Stop reading "${source.title}"`,
        before,
        after,
        { op: 'remove', id: source.id },
        null,
        // A website page comes back with its own Undo (the write knows the event).
        source.kind === 'website_page'
          ? undefined
          : source.kind === 'shared'
            ? "It stays in Ally's library: copy it again to bring it back."
            : 'It is archived: add it again to bring it back.',
      );
    } catch (error) {
      return refusalOf(error);
    }
  },
  async write(deps, claims, plan) {
    const api = sourcesOf(deps)!;
    if (plan.op === 'forget_failed') {
      await api.forgetFailed(claims.chatbotId, claims.userId);
      return {};
    }
    const { eventId } = await api.remove(
      claims.chatbotId,
      claims.userId,
      String(plan.id),
    );
    return eventId
      ? {
          inverse: {
            tool: 'add_source',
            args: { op: 'restore', event: eventId },
          },
        }
      : {};
  },
  read: (deps, claims, plan) => readSources(deps, claims, plan),
};

const rereadSource: ScreenTool = {
  name: 'reread_source',
  async propose(deps, claims, args) {
    const api = sourcesOf(deps);
    if (!api) return refuse('Knowledge is not on for this bot.', 'refused');
    try {
      const all = await api.list(claims.chatbotId, claims.userId);
      const source = sourceNamed(all, args.source ?? args.title ?? args.url);
      if (isRefusal(source)) return source;
      if (source.kind === 'typed') return refuse(TYPED, 'refused');
      if (!source.canReread)
        return refuse(
          "Only its own pages and files are read again; a copy from Ally's library is kept as it is.",
          'refused',
        );
      if (readingNow(source))
        return refuse('It is being read already.', 'unchanged');
      return card(
        `Read "${source.title}" again`,
        readLine(source, false),
        readLine(source, true),
        { op: 'reread', id: source.id, since: source.lastReadAt ?? null },
        null,
        'Reading again keeps nothing to undo: what it says comes from the page as it is now.',
      );
    } catch (error) {
      return refusalOf(error);
    }
  },
  async write(deps, claims, plan) {
    await sourcesOf(deps)!.reread(
      claims.chatbotId,
      claims.userId,
      String(plan.id),
    );
    return {};
  },
  read: (deps, claims, plan) => readSources(deps, claims, plan),
};

export const SOURCE_SCREEN_TOOLS: ScreenTool[] = [
  addSource,
  removeSource,
  rereadSource,
];
