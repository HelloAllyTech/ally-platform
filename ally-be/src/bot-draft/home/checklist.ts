/**
 * UX2 (§2): the assistant's checklist, the spine of its home. Five stages a new helper goes
 * through, each item done, needs you, not started, failed or in progress, with a short count.
 * It guides and never blocks (Shehbaz, 27 Nov: "make it in minutes, master it as long as you
 * like"); only the safety items also gate turning it on, through the go-live gate as before.
 */

export type ChecklistState = 'done' | 'needs' | 'todo' | 'failed' | 'busy';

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
  /** The item to do next: a failure first, then the first one not done, in order. */
  next: ChecklistItemId | null;
  /** Live, and nothing failed or waiting: the home shows a "Ready" strip. */
  ready: boolean;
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
  /** The go-live gate's settings items (audience, human contact, purpose, terms), done or not. */
  safetySettingsDone: boolean;
  /** Each enabled language's safety test. */
  languages: {
    language: string;
    status: 'pass' | 'off' | 'unchecked' | 'no_suite';
  }[];
  tested: boolean;
  checkupRuns: number;
  people: number;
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
    add('answers', answered >= total ? 'done' : 'needs', { answered, total });
  }
  const docs = input.documents;
  const read = input.pagesRead + docs.ready;
  // Done once anything has been read: a file that couldn't be read is named in the line, not a
  // red "didn't work" over sources that work. Red only when nothing could be read.
  add(
    'sources',
    (input.crawlFailed || docs.failed > 0) && read === 0
      ? 'failed'
      : input.crawlRunning || docs.reading > 0
        ? 'busy'
        : docs.held > 0
          ? 'needs'
          : read > 0
            ? 'done'
            : 'todo',
    {
      pages: input.pagesRead,
      documents: docs.ready,
      failed: docs.failed,
      held: docs.held,
      reading: docs.reading,
    },
  );
  add('learned', input.facts > 0 ? 'done' : read > 0 ? 'busy' : 'todo', {
    facts: input.facts,
  });
  // Which lists still hold the template's samples, so the line can say where they are.
  add('lists', input.samplesLeft > 0 ? 'needs' : 'done', {
    samples: input.samplesLeft,
    in: input.samplesIn ?? [],
  });
  add('safety', input.safetySettingsDone ? 'done' : 'todo');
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
  add('try_it', input.tested ? 'done' : 'todo');
  add('common_questions', input.checkupRuns > 0 ? 'done' : 'todo');
  add('turn_on', input.live ? 'done' : input.paused ? 'needs' : 'todo');
  add('who', input.people > 0 ? 'done' : 'todo', { people: input.people });
  add('share', input.conversations > 0 ? 'done' : 'todo');
  add('first_chat', input.conversations > 0 ? 'done' : 'todo', {
    conversations: input.conversations,
  });

  const done = items.filter((i) => i.state === 'done').length;
  const next =
    items.find((i) => i.state === 'failed') ??
    items.find((i) => i.state === 'needs') ??
    items.find((i) => i.state !== 'done' && i.state !== 'busy') ??
    null;
  return {
    items,
    done,
    total: items.length,
    next: next?.id ?? null,
    ready:
      input.live &&
      !items.some((i) => i.state === 'failed' || i.state === 'needs'),
  };
}
