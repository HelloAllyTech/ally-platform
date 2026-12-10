import type { ReplyLanguage } from '../engine/reply-language';
import { asksToRestart } from './session-progress';
import {
  parseSessionScript,
  sessionScriptProblems,
  storedSessionScript,
  type SessionScript,
  type SessionScriptProblem,
} from './session-script';

/**
 * Good Bots phase 5, the Session library (`session_library`): many guided sessions on one bot,
 * opened from a menu (a WhatsApp list message, a menu of buttons on web chat, or typing MENU),
 * with up to three suggested from what a person writes.
 *
 * Stored in `settings.sessionLibrary`. The bot's own session stays in `settings.session`, with its
 * editor, its sign-off, its Scorecard and its check-ups: a library entry with no script is that
 * session, placed where the owner wants it in the menu. Read at runtime, never migrated:
 * - a bot with its own session and no library has a library of one, which runs exactly as SS1;
 * - a bot with a library and no entry for its own session lists its own session first.
 *
 * Every session is run by SS1 (`session.service.ts`): this file only says which sessions there
 * are, what the menu shows, and what a message asks of the menu.
 */

export const SESSION_LIBRARY_LIMITS = {
  /** Sessions on one bot, its own included: two pages of the menu and a bit. */
  maxSessions: 20,
  /** A WhatsApp list row's title. */
  titleChars: 24,
  /** A WhatsApp list row's description. */
  descriptionChars: 72,
  /** One WhatsApp list message. Past it, each page holds 9 sessions and a More row. */
  pageRows: 10,
  /** Sessions suggested from what a person writes. */
  maxSuggested: 3,
} as const;

/** One entry as stored. */
export interface LibrarySessionSetting {
  /** Its name in the menu (24 characters: a WhatsApp list row). */
  title: string;
  /** What it is for, in a line: the suggestion reads it. */
  description?: string;
  /** Left out: the bot's own session (`settings.session`). */
  script?: SessionScript;
}

/** `settings.sessionLibrary`. */
export interface SessionLibrarySetting {
  sessions: LibrarySessionSetting[];
  /** Suggest up to three sessions from what a person writes (one small model call). Off unset. */
  suggest?: boolean;
}

/** One session of a bot's library, as the engine runs it. */
export interface LibrarySession {
  /** Its script's key: what a conversation's progress and the results name it by. */
  id: string;
  title: string;
  description: string | null;
  script: SessionScript;
  /** The bot's own session (`settings.session`). */
  own: boolean;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);

const text = (value: unknown): string =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';

/** As a person's words are compared: case, punctuation and spacing aside (Indic marks kept). */
export const normaliseWords = (value: string | null | undefined): string =>
  (value ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** A title that fits a list row, cut at a word where it can be. */
export function menuTitleOf(title: string): string {
  const max = SESSION_LIBRARY_LIMITS.titleChars;
  const clean = text(title);
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > max / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/** The stored entries, as given: an array is the sessions alone (a template's preset). */
function entriesOf(value: unknown): unknown[] | null {
  if (Array.isArray(value)) return value;
  if (isRecord(value) && Array.isArray(value.sessions)) return value.sessions;
  return null;
}

/**
 * The sessions a bot runs, in menu order. Empty for a bot with none. A stored entry that no longer
 * validates is left out, as SS1 leaves out a script that no longer validates; so is a second entry
 * with a session's key or title, and anything past the limit.
 */
export function libraryOf(
  settings: { session?: unknown; sessionLibrary?: unknown } | null | undefined,
): LibrarySession[] {
  const own = storedSessionScript(settings?.session);
  const out: LibrarySession[] = [];
  const ids = new Set<string>();
  const titles = new Set<string>();
  const add = (entry: LibrarySession) => {
    const title = normaliseWords(entry.title);
    if (!title || ids.has(entry.id) || titles.has(title)) return;
    ids.add(entry.id);
    titles.add(title);
    out.push(entry);
  };
  const ownEntry = (title: string | null, description: string | null) =>
    own
      ? {
          id: own.key,
          title: menuTitleOf(title || own.title),
          description,
          script: own,
          own: true,
        }
      : null;
  const stored = entriesOf(settings?.sessionLibrary) ?? [];
  const listsOwn = stored.some(
    (raw) => isRecord(raw) && (raw.script === undefined || raw.script === null),
  );
  // Its own session comes first unless the library places it.
  if (own && !listsOwn) add(ownEntry(null, null)!);
  for (const raw of stored) {
    if (!isRecord(raw)) continue;
    const title = text(raw.title);
    const description = text(raw.description) || null;
    if (raw.script === undefined || raw.script === null) {
      const entry = ownEntry(title, description);
      if (entry) add(entry);
      continue;
    }
    const script = storedSessionScript(raw.script);
    // The bot's own session keeps its key: a library session can't take it.
    if (!script || script.key === own?.key) continue;
    add({
      id: script.key,
      title: menuTitleOf(title || script.title),
      description,
      script,
      own: false,
    });
  }
  return out.slice(0, SESSION_LIBRARY_LIMITS.maxSessions);
}

/** Whether the owner turned on suggestions from what a person writes. */
export const suggestsSessions = (
  settings: { sessionLibrary?: unknown } | null | undefined,
): boolean =>
  isRecord(settings?.sessionLibrary) &&
  settings.sessionLibrary.suggest === true;

// ── validation ──────────────────────────────────────────────────────────────────────────────

/** Words that are the menu's own, so no session may be called by them. */
const MENU_WORDS = new Set([
  'menu',
  'main menu',
  'मेनू',
  'मेन्यू',
  'menu dikhao',
  'menu dikhaiye',
]);
/** The button that opens the menu, and what it is typed as. Only when no session is running. */
const SEE_WORDS = new Set([
  'see sessions',
  'all sessions',
  'sessions',
  'सत्र देखें',
  'सभी सत्र',
  'sessions dekhein',
  'sessions dekhen',
]);
const MORE =
  /^(?:more sessions|more|aur sessions|और सत्र)(?: (\d{1,2}) (\d{1,2}))?$/;

const reserved = (title: string): boolean => {
  const said = normaliseWords(title);
  return (
    MENU_WORDS.has(said) ||
    SEE_WORDS.has(said) ||
    MORE.test(said) ||
    asksToRestart(title)
  );
};

/**
 * Every problem with a library value, in plain words; empty when it can be saved. Null clears it
 * (back to the bot's one session). Each script is checked by SS1's own rules. Whether the bot has
 * its own session to list is checked with the settings save, which knows (`libraryWithSession`).
 */
export function sessionLibraryProblems(value: unknown): SessionScriptProblem[] {
  const problems: SessionScriptProblem[] = [];
  const add = (path: string, message: string) =>
    problems.push({ path, message });
  if (value === null || value === undefined) return problems;
  const entries = entriesOf(value);
  if (!entries) {
    add(
      'sessionLibrary',
      'A session library is { sessions: [{ title, description, script }], suggest }.',
    );
    return problems;
  }
  if (isRecord(value) && value.suggest !== undefined) {
    if (typeof value.suggest !== 'boolean') {
      add('suggest', 'Suggesting sessions is on or off.');
    }
  }
  const L = SESSION_LIBRARY_LIMITS;
  if (entries.length > L.maxSessions) {
    add(
      'sessions',
      `A library holds up to ${L.maxSessions} sessions; this one has ${entries.length}.`,
    );
  }
  const keys = new Set<string>();
  const titles = new Set<string>();
  let ownEntries = 0;
  entries.forEach((raw, index) => {
    const at = `sessions[${index}]`;
    if (!isRecord(raw)) {
      add(at, 'Each session needs a title and its script.');
      return;
    }
    const title = text(raw.title);
    if (!title) add(`${at}.title`, `Session ${index + 1} needs a menu name.`);
    else if (title.length > L.titleChars) {
      add(
        `${at}.title`,
        `“${title}” is ${title.length} characters; a menu name fits ${L.titleChars}.`,
      );
    } else if (reserved(title)) {
      add(
        `${at}.title`,
        `“${title}” is one of the menu’s own words; give the session another name.`,
      );
    } else if (titles.has(normaliseWords(title))) {
      add(`${at}.title`, `Two sessions are called “${title}”.`);
    }
    titles.add(normaliseWords(title));
    if (raw.description !== undefined && raw.description !== null) {
      if (typeof raw.description !== 'string') {
        add(`${at}.description`, 'A description is a line of text.');
      } else if (text(raw.description).length > L.descriptionChars) {
        add(
          `${at}.description`,
          `Keep the description to ${L.descriptionChars} characters.`,
        );
      }
    }
    if (raw.script === undefined || raw.script === null) {
      ownEntries += 1;
      if (ownEntries === 2) {
        add(
          `${at}.script`,
          'Only the bot’s own session is listed without its script, and only once.',
        );
      }
      return;
    }
    for (const problem of sessionScriptProblems(raw.script)) {
      add(`${at}.script.${problem.path}`, problem.message);
    }
    const key = isRecord(raw.script) ? text(raw.script.key) : '';
    if (key && keys.has(key)) {
      add(
        `${at}.script.key`,
        `Two sessions have the short name “${key}”; each needs its own.`,
      );
    }
    keys.add(key);
  });
  return problems;
}

export class SessionLibraryInvalid extends Error {
  constructor(readonly problems: SessionScriptProblem[]) {
    super(problems.map((p) => `${p.path}: ${p.message}`).join('; '));
  }
}

/**
 * A library as it is saved: trimmed, each script parsed by SS1, `suggest` only when on. A library
 * script carries no sign-off: an owner signs off the bot's own session (`signOff`), which a
 * library session has no route for, so one sent with it is never taken. Null for no library.
 */
export function parseSessionLibrary(
  value: unknown,
): SessionLibrarySetting | null {
  const problems = sessionLibraryProblems(value);
  if (problems.length) throw new SessionLibraryInvalid(problems);
  const entries = entriesOf(value);
  if (!entries) return null;
  const sessions = (entries as Record<string, unknown>[]).map(
    (raw): LibrarySessionSetting => {
      const description = text(raw.description);
      const entry: LibrarySessionSetting = {
        title: text(raw.title),
        ...(description ? { description } : {}),
      };
      if (raw.script === undefined || raw.script === null) return entry;
      const { signedOff: _signedOff, ...script } = parseSessionScript(
        raw.script,
      );
      void _signedOff;
      return { ...entry, script };
    },
  );
  const suggest = isRecord(value) && value.suggest === true;
  return { sessions, ...(suggest ? { suggest: true } : {}) };
}

/**
 * The problems only a whole settings save can see: an entry without a script needs the bot's own
 * session, a library session can't take its key, and the menu holds `maxSessions` in all.
 */
export function libraryWithSession(
  library: unknown,
  session: unknown,
): SessionScriptProblem[] {
  const entries = entriesOf(library);
  if (!entries) return [];
  const own = storedSessionScript(session);
  const problems: SessionScriptProblem[] = [];
  const listsOwn = entries.some(
    (raw) => isRecord(raw) && (raw.script === undefined || raw.script === null),
  );
  if (listsOwn && !own) {
    problems.push({
      path: 'sessions',
      message:
        'A session without its script stands for the bot’s own session, and this bot has none yet.',
    });
  }
  entries.forEach((raw, index) => {
    const key =
      isRecord(raw) && isRecord(raw.script) ? text(raw.script.key) : '';
    if (own && key === own.key) {
      problems.push({
        path: `sessions[${index}].script.key`,
        message: `“${key}” is the short name of the bot’s own session; give this one another.`,
      });
    }
  });
  const total = entries.length + (own && !listsOwn ? 1 : 0);
  if (total > SESSION_LIBRARY_LIMITS.maxSessions) {
    problems.push({
      path: 'sessions',
      message: `With its own session the menu would have ${total} sessions; it holds ${SESSION_LIBRARY_LIMITS.maxSessions}.`,
    });
  }
  return problems;
}

// ── the menu ────────────────────────────────────────────────────────────────────────────────

export interface MenuPage {
  /** The labels, each a tap that sends its words: the sessions, then More past one list. */
  options: string[];
  page: number;
  pages: number;
}

/**
 * One page of the menu. Ten sessions or fewer fit one WhatsApp list; past that each page holds
 * nine and a More row that opens the next, the last page's going back to the first. Web chat gets
 * the same pages as buttons.
 */
export function menuPage(
  library: readonly LibrarySession[],
  page: number,
  language: ReplyLanguage,
): MenuPage {
  const rows = SESSION_LIBRARY_LIMITS.pageRows;
  if (library.length <= rows) {
    return { options: library.map((s) => s.title), page: 1, pages: 1 };
  }
  const per = rows - 1;
  const pages = Math.ceil(library.length / per);
  const at = Math.min(Math.max(1, Math.trunc(page) || 1), pages);
  const next = at === pages ? 1 : at + 1;
  return {
    options: [
      ...library.slice((at - 1) * per, at * per).map((s) => s.title),
      moreSessionsLabel(language, next, pages),
    ],
    page: at,
    pages,
  };
}

/** What a message asks of the menu, if anything. */
export type LibraryAsk =
  /** MENU: anywhere, a session running or not. */
  | { kind: 'menu' }
  /** The See sessions button, or its words: only when no session is running. */
  | { kind: 'see' }
  /** A More row. */
  | { kind: 'page'; page: number }
  /** A session's menu name. */
  | { kind: 'pick'; session: LibrarySession };

export function libraryAsk(
  said: string | null | undefined,
  library: readonly LibrarySession[],
): LibraryAsk | null {
  const words = normaliseWords(said);
  if (!words) return null;
  if (MENU_WORDS.has(words)) return { kind: 'menu' };
  if (SEE_WORDS.has(words)) return { kind: 'see' };
  const more = MORE.exec(words);
  if (more) return { kind: 'page', page: more[1] ? Number(more[1]) : 2 };
  const session = library.find((s) => normaliseWords(s.title) === words);
  return session ? { kind: 'pick', session } : null;
}

/**
 * What the suggestion's answer names, in the library: unknown ids are dropped, and so are repeats
 * and anything past three. Anything that isn't `{"sessions": [...]}` is none.
 */
export function suggestedSessions(
  answer: string | null | undefined,
  library: readonly LibrarySession[],
): LibrarySession[] {
  let ids: unknown;
  try {
    const raw = String(answer ?? '')
      .replace(/^```(?:json)?|```$/g, '')
      .trim();
    ids = (JSON.parse(raw) as { sessions?: unknown })?.sessions;
  } catch {
    return [];
  }
  if (!Array.isArray(ids)) return [];
  const byId = new Map(library.map((s) => [s.id, s]));
  const out: LibrarySession[] = [];
  for (const id of ids) {
    const session = typeof id === 'string' ? byId.get(id.trim()) : undefined;
    if (session && !out.includes(session)) out.push(session);
    if (out.length >= SESSION_LIBRARY_LIMITS.maxSuggested) break;
  }
  return out;
}

/** The library as the suggestion reads it: one line each, id, menu name and what it is for. */
export function libraryLines(library: readonly LibrarySession[]): string {
  return library
    .map((s) =>
      [
        `${s.id}: ${s.title}`,
        s.description ?? (s.script.title !== s.title ? s.script.title : ''),
      ]
        .filter(Boolean)
        .join(' — '),
    )
    .join('\n');
}

// ── copy ────────────────────────────────────────────────────────────────────────────────────

type Lines = Record<ReplyLanguage, string>;
const pick = (lines: Lines, language: ReplyLanguage): string =>
  lines[language] ?? lines.en;

// COPY: needs approval (Good Bots phase 5, Session library: every line and label below)

/** The menu's section title on WhatsApp (24 characters). */
export const menuLabel = (language: ReplyLanguage): string =>
  pick({ en: 'Sessions', hi: 'सत्र', 'hi-latn': 'Sessions' }, language);

/** With the whole menu: what to do with it, and that MENU brings it back. */
export const menuLine = (language: ReplyLanguage): string =>
  pick(
    {
      en: 'Which session would you like to do? Pick one, or type MENU any time to see this list again.',
      hi: 'आप कौन-सा सत्र करना चाहेंगे? एक चुनें, या यह सूची फिर से देखने के लिए कभी भी MENU लिखें।',
      'hi-latn':
        'Aap kaunsa session karna chahenge? Ek chunein, ya yeh list phir se dekhne ke liye kabhi bhi MENU likhein.',
    },
    language,
  );

/** MENU part-way through a session: it ends here, with its takeaway and safety step. */
export const leftSessionLine = (language: ReplyLanguage): string =>
  pick(
    {
      en: 'We’ll leave this session here.',
      hi: 'हम यह सत्र यहीं छोड़ते हैं।',
      'hi-latn': 'Hum yeh session yahin chhodte hain.',
    },
    language,
  );

/** The end of a session on a bot with a library (in place of "tap Start again"). */
export const libraryFinishedLine = (language: ReplyLanguage): string =>
  pick(
    {
      en: 'This session is finished. Type MENU any time to pick another session, or this one again.',
      hi: 'यह सत्र पूरा हुआ। कोई दूसरा सत्र या यही फिर से चुनने के लिए कभी भी MENU लिखें।',
      'hi-latn':
        'Yeh session poora hua. Koi doosra session ya yahi phir se chunne ke liye kabhi bhi MENU likhein.',
    },
    language,
  );

/** The one button under a reply when no session is running (20 characters: a reply button). */
export const seeSessionsLabel = (language: ReplyLanguage): string =>
  pick(
    { en: 'See sessions', hi: 'सत्र देखें', 'hi-latn': 'Sessions dekhein' },
    language,
  );

/** The More row: the page it opens, of how many (24 characters: a list row). */
export const moreSessionsLabel = (
  language: ReplyLanguage,
  page: number,
  pages: number,
): string =>
  pick(
    {
      en: `More sessions (${page}/${pages})`,
      hi: `और सत्र (${page}/${pages})`,
      'hi-latn': `Aur sessions (${page}/${pages})`,
    },
    language,
  );

/** Above the sessions suggested from what a person wrote. */
export const suggestedLine = (
  language: ReplyLanguage,
  count: number,
): string =>
  count === 1
    ? pick(
        {
          en: 'This session might help. Type MENU to see them all.',
          hi: 'यह सत्र मदद कर सकता है। सभी सत्र देखने के लिए MENU लिखें।',
          'hi-latn':
            'Yeh session madad kar sakta hai. Saare sessions dekhne ke liye MENU likhein.',
        },
        language,
      )
    : pick(
        {
          en: 'These sessions might help. Type MENU to see them all.',
          hi: 'ये सत्र मदद कर सकते हैं। सभी सत्र देखने के लिए MENU लिखें।',
          'hi-latn':
            'Yeh sessions madad kar sakte hain. Saare sessions dekhne ke liye MENU likhein.',
        },
        language,
      );
