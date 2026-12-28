/**
 * UX2 (§2): the assistant's checklist, the spine of its home. Five stages a new helper goes
 * through, each item done, done with a note, needs you, not started, failed or in progress, with
 * a short count.
 *
 * UX3: it tells the truth. A partial problem is "done with a note" (amber, counts as done), never
 * a red failure; red only when the step can't work at all. Each item ticks only from its own
 * action. NEXT picks what stops people first: a failure, then paused or nobody can chat, then
 * safety, then the rest.
 * It guides and never blocks (Shehbaz, 27 Nov: "make it in minutes, master it as long as you
 * like"); only the safety items also gate turning it on, through the go-live gate as before.
 */

export type ChecklistState =
  | 'done'
  /** UX3: done, with something worth knowing (a source that failed, a skipped answer). */
  | 'noted'
  | 'needs'
  | 'todo'
  | 'failed'
  | 'busy';

/** Counts as done: in the count, the ring and "ready". */
export const isDone = (state: ChecklistState): boolean =>
  state === 'done' || state === 'noted';

export type ChecklistStage =
  | 'about'
  | 'understood'
  | 'safe'
  | 'practise'
  | 'on';

export type ChecklistItemId =
  | 'name'
  | 'answers'
  | 'sources'
  | 'learned'
  | 'lists'
  | 'safety'
  | 'safety_test'
  | 'try_it'
  | 'common_questions'
  | 'turn_on'
  | 'who'
  | 'share'
  | 'first_chat';

export interface ChecklistItem {
  id: ChecklistItemId;
  stage: ChecklistStage;
  state: ChecklistState;
  /** Numbers for the item's short line (the screen words them). */
  counts: Record<string, number | string[]>;
}

export interface Checklist {
  items: ChecklistItem[];
  done: number;
  total: number;
  /**
   * The item to do next: a failure, then paused or nobody can chat, then safety, then the first
   * that needs you, then the first not started. Never one that is done with a note.
   */
  next: ChecklistItemId | null;
  /** Live, and nothing failed or waiting (notes are fine): the home shows a "Ready" strip. */
  ready: boolean;
  /**
   * FX20 D4 (T20-12): not live, and everything that must be true before people chat is done
   * (safety settings, each language's safety test, lists the bot can use), nothing failed. The
   * Turn on button shows exactly when this is true; the optional items (common questions, "Looks
   * right") no longer keep it hidden. `next` is unchanged: the button shows beside the next step.
   */
  canTurnOn: boolean;
}

export interface ChecklistInput {
  live: boolean;
  paused: boolean;
  nameIsReal: boolean;
  hasGreeting: boolean;
  /** Null when no example was used: the item isn't shown. */
  answers: { answered: number; total: number } | null;
  pagesRead: number;
  crawlRunning: boolean;
  crawlFailed: boolean;
  documents: { ready: number; reading: number; failed: number; held: number };
  facts: number;
  samplesLeft: number;
  /** The names of the lists that still hold samples. */
  samplesIn?: string[];
  /**
   * FX20 D4: the lists the bot can't use for what they are for (no fields, or the switch their
   * purpose needs is off), by name. Any one keeps the Lists item open (`listReadiness`).
   */
  unusableLists?: string[];
  /**
   * The go-live gate's settings items (audience, human contact, purpose, terms): how many are
   * done, and which are still missing, in the gate's order.
   */
  safetySettings: { done: number; total: number; missing: string[] };
  /** Each enabled language's safety test. */
  languages: {
    language: string;
    status: 'pass' | 'off' | 'unchecked' | 'no_suite' | 'no_texts';
  }[];
  /** The owner sent a message in Try it (the safety test doesn't count). */
  tested: boolean;
  /** The ten common questions have been run (their last run is kept on the working copy). */
  commonQuestionsRun: boolean;
  /** UX3: the owner pressed "Looks right" on what it learned. */
  learnedChecked: boolean;
  /** UX3: the owner copied the link, shared it on WhatsApp or opened the QR code. */
  shared: boolean;
  people: number;
  /** SV3-15: the chat page is open beyond a list (anyone with the link, or an organisation). */
  pageOpen?: boolean;
  conversations: number;
}

const STAGE_OF: Record<ChecklistItemId, ChecklistStage> = {
  name: 'about',
  answers: 'about',
  sources: 'about',
  learned: 'understood',
  lists: 'understood',
  safety: 'safe',
  safety_test: 'safe',
  try_it: 'practise',
  common_questions: 'practise',
  turn_on: 'on',
  who: 'on',
  share: 'on',
  first_chat: 'on',
};

export function buildChecklist(input: ChecklistInput): Checklist {
  const items: ChecklistItem[] = [];
  const add = (
    id: ChecklistItemId,
    state: ChecklistState,
    counts: ChecklistItem['counts'] = {},
  ) => items.push({ id, stage: STAGE_OF[id], state, counts });

  add(
    'name',
    input.nameIsReal && input.hasGreeting
      ? 'done'
      : input.nameIsReal || input.hasGreeting
        ? 'needs'
        : 'todo',
  );
  if (input.answers) {
    const { answered, total } = input.answers;
    // A skipped question is a choice, not a fault: done, with the skipped ones named.
    add('answers', answered >= total ? 'done' : 'noted', {
      answered,
      total,
      skipped: Math.max(0, total - answered),
    });
  }
  const docs = input.documents;
  const read = input.pagesRead + docs.ready;
  const someFailed = input.crawlFailed || docs.failed > 0;
  // Red only when nothing could be read. Something read with a website or file that failed is
  // done with a note, and the line says which (a website is a website, not "a file").
  add(
    'sources',
    someFailed && read === 0
      ? 'failed'
      : input.crawlRunning || docs.reading > 0
        ? 'busy'
        : docs.held > 0
          ? 'needs'
          : read > 0
            ? someFailed
              ? 'noted'
              : 'done'
            : 'todo',
    {
      pages: input.pagesRead,
      documents: docs.ready,
      failed: docs.failed,
      websiteFailed: input.crawlFailed ? 1 : 0,
      held: docs.held,
      reading: docs.reading,
    },
  );
  // Its job is "check what it learned": done when the owner says it looks right, not when facts
  // exist.
  add(
    'learned',
    input.facts > 0
      ? input.learnedChecked
        ? 'done'
        : 'todo'
      : read > 0
        ? 'busy'
        : 'todo',
    { facts: input.facts },
  );
  // Which lists still hold the template's samples, so the line can say where they are.
  const unusable = input.unusableLists ?? [];
  add('lists', input.samplesLeft > 0 || unusable.length ? 'needs' : 'done', {
    samples: input.samplesLeft,
    in: input.samplesIn ?? [],
    ...(unusable.length ? { unusable } : {}),
  });
  const settings = input.safetySettings;
  add(
    'safety',
    settings.done >= settings.total
      ? 'done'
      : settings.done > 0
        ? 'needs'
        : 'todo',
    { done: settings.done, total: settings.total, missing: settings.missing },
  );
  const langs = input.languages;
  const failed = langs.filter((l) => l.status === 'off').map((l) => l.language);
  const untested = langs
    .filter((l) => l.status === 'unchecked')
    .map((l) => l.language);
  const passed = langs
    .filter((l) => l.status === 'pass')
    .map((l) => l.language);
  add(
    'safety_test',
    failed.length
      ? 'failed'
      : langs.length && !untested.length
        ? 'done'
        : passed.length
          ? 'needs'
          : 'todo',
    { passed, failed, untested },
  );
  // FIX-14DEC 4 (P21): real people chatting is more than a try; the item stayed "Try it" after
  // seven real chats because only the owner's Try it panel counted.
  add('try_it', input.tested || input.conversations > 0 ? 'done' : 'todo');
  add('common_questions', input.commonQuestionsRun ? 'done' : 'todo');
  add('turn_on', input.live ? 'done' : input.paused ? 'needs' : 'todo');
  const someone = whoCanChat.someone(input);
  add('who', someone ? 'done' : 'todo', { people: input.people });
  // Sharing is the owner's own action; someone chatting shows it was shared too.
  add('share', input.shared || input.conversations > 0 ? 'done' : 'todo');
  add('first_chat', input.conversations > 0 ? 'done' : 'todo', {
    conversations: input.conversations,
  });

  const done = items.filter((i) => isDone(i.state)).length;
  const open = (i: ChecklistItem) => i.state === 'needs' || i.state === 'todo';
  const byId = (id: ChecklistItemId) => items.find((i) => i.id === id);
  // What stops people using it comes first, whatever the list order.
  const failedAny = items.some((i) => i.state === 'failed');
  const canTurnOn =
    !input.live &&
    !input.paused &&
    !failedAny &&
    (['safety', 'safety_test', 'lists'] as const).every((id) => {
      const item = byId(id);
      return !item || isDone(item.state);
    });
  const blocking = [
    input.paused ? byId('turn_on') : undefined,
    input.live && !someone ? byId('who') : undefined,
    byId('safety'),
    byId('safety_test'),
  ].filter((i): i is ChecklistItem => Boolean(i && open(i)));
  const next =
    items.find((i) => i.state === 'failed') ??
    blocking[0] ??
    items.find((i) => i.state === 'needs') ??
    items.find((i) => i.state === 'todo') ??
    null;
  return {
    items,
    done,
    total: items.length,
    next: next?.id ?? null,
    canTurnOn,
    // FX1 N32 (TF2): never "Ready" while nobody can chat.
    ready:
      input.live &&
      input.people > 0 &&
      !items.some((i) => i.state === 'failed' || i.state === 'needs'),
  };
}

/** UX3 (U12, U14): what the Assistants list card shows for one assistant. */
export interface ChecklistSummary {
  id: string;
  done: number;
  total: number;
  next: ChecklistItemId | null;
  /** The first thing that went wrong: a failure, or sources read with one that failed. */
  problem: ChecklistItem | null;
}

export function checklistSummary(
  list: Checklist,
): Omit<ChecklistSummary, 'id'> {
  const problem =
    list.items.find((i) => i.state === 'failed') ??
    list.items.find((i) => i.id === 'sources' && i.state === 'noted') ??
    null;
  return { done: list.done, total: list.total, next: list.next, problem };
}

/**
 * SV3-15 (E-28): one answer to "can anyone chat?", for the checklist, the home and the bot cards.
 * Someone can when people are on the list, or the page is open to anyone with the link or to an
 * organisation.
 */
export const whoCanChat = {
  pageOpen: (access: string | null): boolean =>
    access === 'public' || access === 'organisation',
  someone: (input: { people: number; pageOpen?: boolean }): boolean =>
    input.people > 0 || Boolean(input.pageOpen),
};
