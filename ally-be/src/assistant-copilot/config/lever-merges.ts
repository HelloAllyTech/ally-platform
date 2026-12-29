import {
  isRunMode,
  ownRunMode,
  RUN_MODES,
  type RunMode,
} from '../../chatbot/run-mode/run-mode';
import {
  isRiskLevel,
  normaliseRiskLadder,
  RISK_LEVEL_LABELS,
  RISK_LEVELS,
  RISK_STEP_LABELS,
  riskLadderProblem,
  type RiskLevel,
  type RiskStep,
  STEPS_FOR,
} from '../../chatbot/risk-ladder/risk-ladder';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import {
  AGE_CHECK_LIMITS,
  ageCheckProblem,
  storedAgeCheck,
} from '../../chatbot/age-check/age-check';
import { BOT_DRAFT_TONES } from '../../bot-draft/enum/bot-draft.enum';
import { versionOf } from '../../bot-draft/home/home-fields';
import {
  KNOWN_LANGUAGE_NAMES,
  LANGUAGE_REGISTRY,
  languageCodeOf,
  languageItems,
} from '../../chatbot/languages/language-registry';
import { BotPageAccess } from '../../chatbot/enum/bot-page.enum';
import {
  HANDOVER_DEFAULTS,
  HANDOVER_LIMITS,
} from '../../chatbot/handover/handover';
import { ChatbotAccessMode } from '../../chatbot/enum/chatbot.enum';
import {
  NO_ANSWER_MODES,
  SAFETY_DEFAULTS,
  SAFETY_LIMITS,
} from '../../chatbot/safety/safety-settings';
import {
  READING_LEVELS,
  REPLY_LAYOUTS,
  REPLY_LENGTHS,
  REPLY_STYLE_PARTS,
  replyStyleOf,
  replyStyleProblem,
} from '../../chatbot/reply-style/reply-style';
import {
  FEEDBACK_PARTS,
  feedbackOf,
  feedbackProblem,
} from '../../chatbot/feedback/feedback-asks';
import {
  SESSION_LIBRARY_LIMITS,
  type LibrarySessionSetting,
} from '../../chatbot/sessions/session-library';
import {
  DEFAULT_CHECK_IN,
  DEFAULT_FOLLOW_UP_QUIET_HOURS,
  FOLLOW_UPS_COST_NOTE,
  FOLLOW_UPS_LIMITS,
  WHATSAPP_WINDOW_HOURS,
  addsATemplate,
  followUpsOf,
  followUpsProblem,
  type FollowUpCheckIn,
} from '../../chatbot/follow-ups/follow-ups';
import {
  MODEL_TIERS,
  modelFor,
  modelTierOf,
  READING_PRESETS,
  readingOf,
  retrievalFor,
  type ModelTier,
  type ReadingPreset,
  type RetrievalSettings,
} from './lever-presets';

/**
 * Good Bots phase 1, the lever merges: where two or three registry fields answer one question, the
 * copilot and the form see one lever (the field the lever catalogue names in `status.fields`), whose
 * value is composed from every field behind it. Nothing is migrated: a read composes the stored
 * parts, a write splits the lever's value back into the parts it changes, and each part is written
 * through its own service and checked by its own rules (`ConfigRegistryService.writeParts`).
 *
 * The rules of every merge live here and only here [FP-2669]; the registry, the copilot's tools and
 * the form read them. Where two parts can disagree, `compose` shows the value the bot actually uses,
 * and says which code decides.
 */

/** Each family field's stored value, as the registry reads it (a held waiting value in its place). */
export type PartValues = Record<string, unknown>;

export interface MergeContext {
  /** The bot has gone live. */
  live: boolean;
  /** The platform's retrieval numbers, which "balanced" stands for. */
  platformRetrieval?: RetrievalSettings | null;
}

/** One part of a lever, as the form edits it. `key` is a path into the value; null for the value itself. */
export interface LeverFormPart {
  key: string | null;
  label: string;
  kind: 'text' | 'long' | 'lines' | 'choice' | 'toggle' | 'number';
  choices?: readonly { value: string | null; label: string }[];
  min?: number;
  max?: number;
}

export interface LeverMerge {
  /** The registry field the lever is written through (the catalogue's `status.fields`). */
  main: string;
  /** Every registry field behind it, main first. */
  fields: readonly string[];
  /** For the copilot: the value's shape, in a few words. */
  hint: string | null;
  /** How the form edits it, part by part. */
  form?: readonly LeverFormPart[];
  compose(values: PartValues, ctx: MergeContext): unknown;
  /**
   * The stored values a lever value writes: only the parts it changes. A value naming some parts
   * leaves the others as they are. Throws `invalid_value` for a value of the wrong shape and
   * `set_by_ally` for a custom setting.
   */
  split(value: unknown, values: PartValues, ctx: MergeContext): PartValues;
  /**
   * A stored value of one family field as a lever value that changes that part alone, or null when
   * it can't be one (a confirm card asked before the merge is converted with it).
   */
  asLever(field: string, value: unknown): unknown;
}

// COPY: needs approval. The reason shown for a custom reading level or model, as the brief words it.
/** SV3-34: JSON text holding an object, as an object; anything else null. */
function jsonRecord(text: string): Record<string, unknown> | null {
  const t = text.trim();
  if (!t.startsWith('{')) return null;
  try {
    const v = JSON.parse(t) as unknown;
    return v && typeof v === 'object' && !Array.isArray(v)
      ? (v as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export const SET_BY_ALLY = 'Set by Ally.';

/** 403 `set_by_ally`: a custom reading level or model is Ally's to change, never the registry's. */
export const setByAlly = (field: string) =>
  new ForbiddenException({
    errorCode: 'set_by_ally',
    message: SET_BY_ALLY,
    details: { field },
  });

function invalid(field: string, message: string): never {
  throw new BadRequestException({
    errorCode: 'invalid_value',
    message,
    details: { field },
  });
}

const same = (a: unknown, b: unknown) =>
  versionOf(a ?? null) === versionOf(b ?? null);
const isRecord = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const has = (value: Record<string, unknown>, key: string) =>
  Object.prototype.hasOwnProperty.call(value, key);
const str = (value: unknown) => (typeof value === 'string' ? value : '');
const strings = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((v): v is string => typeof v === 'string')
    : [];
const record = (field: string, value: unknown, message: string) =>
  isRecord(value) ? value : invalid(field, message);

// ── 1. Name, with an optional different name in chat ────────────────────────────────────────

interface NameValue {
  name: string;
  nameInChat: string | null;
}

const NAME: LeverMerge = {
  main: 'name',
  fields: ['name', 'assistantName'],
  hint: '{ name, nameInChat }: nameInChat is a different name it uses in chat, or null for the same name',
  form: [
    // COPY: needs approval
    { key: 'name', label: 'Name', kind: 'text' },
    // COPY: needs approval
    {
      key: 'nameInChat',
      label: 'Name it uses in chat, if different',
      kind: 'text',
    },
  ],
  // Both are used, for different things, so neither wins: the name is the bot's own (its page's
  // title, WhatsApp's {assistant_name}, alerts); in chat it introduces itself as `persona.displayName`,
  // which publish and Apply set from assistantName and which falls back to the name when empty
  // (`realName`, bot-draft-publish.service.ts). So nameInChat shows assistantName only where it differs.
  compose: (v): NameValue => {
    const name = str(v.name).trim();
    const inChat = str(v.assistantName).trim();
    return { name, nameInChat: inChat && inChat !== name ? inChat : null };
  },
  split: (value, v) => {
    const now = NAME.compose(v, { live: false }) as NameValue;
    // SV3-34 (E-34): a { name, nameInChat } that arrives as JSON text is read as one, never stored
    // as the name ("{\"name\":\"Saathi Helpline\",…}" showed on Credits).
    const parsed = typeof value === 'string' ? jsonRecord(value) : null;
    const next =
      typeof value === 'string' && !parsed
        ? { name: value }
        : record(
            'name',
            parsed ?? value,
            'The name needs { name, nameInChat }.',
          );
    const name = has(next, 'name') ? str(next.name).trim() : now.name;
    if (!name) invalid('name', 'The name can’t be empty.');
    const inChat = has(next, 'nameInChat')
      ? str(next.nameInChat).trim() || null
      : now.nameInChat;
    const out: PartValues = {};
    if (name !== str(v.name).trim()) out.name = name;
    const stored = str(v.assistantName).trim();
    // No different name: it follows the name. A live bot's name in chat is never empty (the home
    // field requires it), so it takes the name; an empty one (an early draft) already falls back.
    const target = inChat ?? (stored ? name : stored);
    if (target !== stored) out.assistantName = target;
    return out;
  },
  asLever: (field, value) =>
    field === 'assistantName'
      ? { nameInChat: value }
      : field === 'name'
        ? { name: value }
        : null,
};

// ── 2. How it sounds ────────────────────────────────────────────────────────────────────────

export const toneLabel = (tone: string) =>
  tone[0].toUpperCase() + tone.slice(1);

const HOW_IT_SOUNDS: LeverMerge = {
  main: 'tone',
  fields: ['tone', 'voice'],
  hint: BOT_DRAFT_TONES.join(' | '),
  form: [
    {
      key: null,
      // COPY: needs approval
      label: 'How it sounds',
      kind: 'choice',
      choices: BOT_DRAFT_TONES.map((tone) => ({
        value: tone,
        label: toneLabel(tone),
      })),
    },
  ],
  // The lever is the tone, the style its answers are written in: the prompt's "Your tone" line
  // (ally-ai prompt.py). The voice is its template's wording of the fixed replies (decline, contact
  // line, crisis lead: `voiceText`, voice-text.ts) and its role and never-words in the instructions
  // (knowledge-request.ts). Neither overrides the other, so a bot whose template's voice and tone
  // differ keeps both, as today; the voice stays as its template set it and is no longer edited here.
  compose: (v) => v.tone ?? null,
  split: (value, v) => {
    const tone = isRecord(value) ? value.tone : value;
    if (!(BOT_DRAFT_TONES as readonly unknown[]).includes(tone)) {
      invalid(
        'tone',
        `How it sounds is one of: ${BOT_DRAFT_TONES.join(', ')}.`,
      );
    }
    return tone === v.tone ? {} : { tone };
  },
  asLever: (field, value) => (field === 'tone' ? value : null),
};

/** RX1 C2: "en English, hi Hindi, hi-Latn Hinglish, …", for the copilot's hint. */
const languageCodeList = (): string =>
  LANGUAGE_REGISTRY.map((e) => `${e.code} ${e.label}`).join(', ');

// ── 3. Languages, the first one main ────────────────────────────────────────────────────────

const LANGUAGES: LeverMerge = {
  main: 'languages',
  fields: ['languages', 'language'],
  hint: `array of language codes, the main one first, e.g. ["en","hi","hi-Latn"]; ${languageCodeList()}`,
  // The list decides: its first language is the replies' fallback, and publish and every Apply of
  // the list set the chat page's language from it (`pageLanguage`, bot-draft-publish.service.ts;
  // working-copy.service.ts). A page language picked apart before the merge (English or Hindi) still
  // wins on the chat page alone (`pageLanguageOf`) until the list is next applied; the list is shown.
  compose: (v) => strings(v.languages),
  split: (value, v) => {
    const listed = Array.isArray(value) || typeof value === 'string';
    if (
      !listed ||
      (Array.isArray(value) && value.some((x) => typeof x !== 'string'))
    ) {
      invalid(
        'languages',
        'Languages are a list of language codes, the main one first.',
      );
    }
    // RX1 C2: names or codes, in any case ("English, Hindi and Hinglish"), as stored codes.
    const items = languageItems(value);
    const unknown = items.filter((item) => !languageCodeOf(item));
    if (unknown.length) {
      // COPY: needs approval (RX1 C2)
      invalid(
        'languages',
        `It doesn’t know ${unknown.map((u) => `“${u}”`).join(', ')} as a language. ` +
          `Choose from ${KNOWN_LANGUAGE_NAMES()}.`,
      );
    }
    const list = [...new Set(items.map((item) => languageCodeOf(item)!))];
    if (!list.length) invalid('languages', 'Choose at least one language.');
    return same(list, strings(v.languages)) ? {} : { languages: list };
  },
  asLever: (field, value) => (field === 'languages' ? value : null),
};

// ── 4. Who can chat, per channel ────────────────────────────────────────────────────────────

export const ACCESS_LABELS: Record<ChatbotAccessMode, string> = {
  // COPY: needs approval
  [ChatbotAccessMode.ANYONE]: 'Anyone',
  // COPY: needs approval
  [ChatbotAccessMode.RECOGNISED]: 'People Ally recognises',
  // COPY: needs approval
  [ChatbotAccessMode.LISTED]: 'Only people on its list',
};
export const PAGE_ACCESS_LABELS: Record<BotPageAccess, string> = {
  // COPY: needs approval
  [BotPageAccess.PUBLIC]: 'Anyone with the link',
  // COPY: needs approval
  [BotPageAccess.ORGANISATION]: 'People in the organisations on its list',
  // COPY: needs approval
  [BotPageAccess.INVITE]: 'Only invited emails',
};

const WHO_CAN_CHAT: LeverMerge = {
  main: 'accessMode',
  fields: ['accessMode', 'pageAccess', 'whatsappAccess'],
  hint: `{ whatsapp: ${Object.values(ChatbotAccessMode).join(' | ')}, chatPage: ${Object.values(BotPageAccess).join(' | ')} }`,
  form: [
    {
      key: 'whatsapp',
      // COPY: needs approval
      label: 'On WhatsApp',
      kind: 'choice',
      choices: Object.values(ChatbotAccessMode).map((mode) => ({
        value: mode,
        label: ACCESS_LABELS[mode],
      })),
    },
    // SV3-14 (E-21; decision 2): who can open the chat page is set on Share alone, at once.
    // Settings showed a second control here that waited for Publish and disagreed with it.
  ],
  compose: (v) => ({
    // WhatsApp checks its own column, else the bot's (`accessModeFor`, chatbot-audience.service.ts).
    whatsapp: v.whatsappAccess ?? v.accessMode ?? null,
    // The chat page answers as if the bot's mode were "anyone": the page's own access has already
    // decided who may chat there (bot-page-public.service.ts). So pageAccess is the page's.
    chatPage: v.pageAccess ?? null,
  }),
  split: (value, v) => {
    const now = WHO_CAN_CHAT.compose(v, { live: false }) as Record<
      string,
      unknown
    >;
    const next =
      typeof value === 'string'
        ? { whatsapp: value }
        : record(
            'accessMode',
            value,
            'Who can chat needs { whatsapp, chatPage }.',
          );
    const out: PartValues = {};
    if (has(next, 'whatsapp') && next.whatsapp !== now.whatsapp) {
      if (!Object.values(ChatbotAccessMode).includes(next.whatsapp as never)) {
        invalid(
          'accessMode',
          `Who can chat on WhatsApp must be one of: ${Object.values(ChatbotAccessMode).join(', ')}.`,
        );
      }
      // The bot's own mode, which keeps WhatsApp's column in step (`ChatbotService.update`).
      out.accessMode = next.whatsapp;
    }
    if (has(next, 'chatPage') && next.chatPage !== now.chatPage) {
      if (!Object.values(BotPageAccess).includes(next.chatPage as never)) {
        invalid(
          'accessMode',
          `Who can chat on the chat page must be one of: ${Object.values(BotPageAccess).join(', ')}.`,
        );
      }
      out.pageAccess = next.chatPage;
    }
    return out;
  },
  asLever: (field, value) =>
    field === 'accessMode' || field === 'whatsappAccess'
      ? { whatsapp: value }
      : field === 'pageAccess'
        ? { chatPage: value }
        : null,
};

// ── 5. Chat page look ───────────────────────────────────────────────────────────────────────

const CHAT_PAGE_LOOK: LeverMerge = {
  main: 'pageLook',
  fields: ['pageLook', 'design', 'branding'],
  hint: null,
  // The page wears its brand (pageLook): saving the page overwrites the branding's accent colour
  // with it (bot-page.service.ts), and `design` was never a look: it only stands in for the purpose
  // when none is set (`purposeOf`). So the look shown is pageLook's. Read-only, as before.
  compose: (v) => v.pageLook ?? null,
  split: () => {
    throw new ForbiddenException({
      errorCode: 'read_only_field',
      message: 'The chat page look is changed on Share → Chat page → Look.',
      details: { field: 'pageLook' },
    });
  },
  asLever: () => null,
};

// ── 6. Reaching a person ────────────────────────────────────────────────────────────────────

/** Each part of "Reaching a person", and where it is stored. */
const CONTACT_PARTS = { phone: 'phone', email: 'email', link: 'url' } as const;
const HANDOVER_PARTS = {
  replyWithin: 'replyWithin',
  handBackAfterMinutes: 'autoHandBackMinutes',
  emailAfterMinutes: 'emailAfterMinutes',
} as const;

const REACHING_A_PERSON: LeverMerge = {
  main: 'handover',
  fields: ['handover', 'humanContact'],
  hint: '{ phone, email, link, replyWithin, handBackAfterMinutes, emailAfterMinutes }',
  form: [
    // COPY: needs approval
    { key: 'phone', label: 'Phone', kind: 'text' },
    // COPY: needs approval
    { key: 'email', label: 'Email', kind: 'text' },
    // COPY: needs approval
    { key: 'link', label: 'Link', kind: 'text' },
    // COPY: needs approval
    {
      key: 'replyWithin',
      label: 'The team usually replies within',
      kind: 'text',
    },
    {
      key: 'handBackAfterMinutes',
      // COPY: needs approval
      label: 'Back to the good bot after (minutes with no messages)',
      kind: 'number',
      min: HANDOVER_LIMITS.autoHandBackMinutes.min,
      max: HANDOVER_LIMITS.autoHandBackMinutes.max,
    },
    {
      key: 'emailAfterMinutes',
      // COPY: needs approval
      label: 'Email the team after (minutes unanswered)',
      kind: 'number',
      min: HANDOVER_LIMITS.emailAfterMinutes.min,
      max: HANDOVER_LIMITS.emailAfterMinutes.max,
    },
  ],
  // The parts are stored apart and used for different things, so neither wins: the contact is the
  // safety block's line on how to reach the team and a go-live requirement (safety-packs.ts,
  // go-live-gate.ts); the hand-over settings word the "talk to a person" reply, the hand-back and
  // the email to owners (chatbot-engine.service.ts, handover.service.ts). An unset hand-over reads
  // as the defaults it runs on (`handoverOf`). Its opening hours and first-name switch stay as they
  // are, set on its hand-over settings.
  compose: (v) => {
    const contact = isRecord(v.humanContact) ? v.humanContact : {};
    const handover = isRecord(v.handover) ? v.handover : {};
    const out: Record<string, unknown> = {};
    for (const [part, key] of Object.entries(CONTACT_PARTS)) {
      out[part] = str(contact[key]);
    }
    for (const [part, key] of Object.entries(HANDOVER_PARTS)) {
      out[part] = handover[key] ?? HANDOVER_DEFAULTS[key];
    }
    return out;
  },
  split: (value, v) => {
    const next = record(
      'handover',
      value,
      'Reaching a person needs { phone, email, link, replyWithin, handBackAfterMinutes, emailAfterMinutes }.',
    );
    const contact = isRecord(v.humanContact) ? v.humanContact : {};
    const handover = isRecord(v.handover) ? v.handover : {};
    const nextContact: Record<string, unknown> = { ...contact };
    const nextHandover: Record<string, unknown> = { ...handover };
    for (const [part, key] of Object.entries(CONTACT_PARTS)) {
      if (!has(next, part)) continue;
      const text = str(next[part]).trim();
      if (text) nextContact[key] = text;
      else delete nextContact[key];
    }
    for (const [part, key] of Object.entries(HANDOVER_PARTS)) {
      if (has(next, part)) nextHandover[key] = next[part];
    }
    const out: PartValues = {};
    if (!same(nextContact, contact)) out.humanContact = nextContact;
    if (!same(nextHandover, handover)) out.handover = nextHandover;
    return out;
  },
  asLever: (field, value) => {
    if (!isRecord(value)) return null;
    const parts = field === 'humanContact' ? CONTACT_PARTS : HANDOVER_PARTS;
    if (field !== 'humanContact' && field !== 'handover') return null;
    const lever: Record<string, unknown> = {};
    for (const [part, key] of Object.entries(parts)) {
      lever[part] = field === 'humanContact' ? str(value[key]) : value[key];
    }
    return lever;
  },
};

// ── 7. When it doesn't know ─────────────────────────────────────────────────────────────────

export const NO_ANSWER_LABELS: Record<
  (typeof NO_ANSWER_MODES)[number],
  string
> = {
  // COPY: needs approval
  say_unknown_offer_person: 'Say it doesn’t know and offer a person',
  // COPY: needs approval
  say_unknown: 'Say it doesn’t know',
  // COPY: needs approval
  offer_person: 'Offer a person',
};

const WHEN_IT_DOESNT_KNOW: LeverMerge = {
  main: 'noAnswerMode',
  fields: ['noAnswerMode', 'declineText'],
  hint: `{ does: ${NO_ANSWER_MODES.join(' | ')} | null, says }: with does null, it replies with says`,
  form: [
    {
      key: 'does',
      // COPY: needs approval
      label: 'What it does',
      kind: 'choice',
      choices: [
        // COPY: needs approval
        { value: null, label: 'Reply with the words below' },
        ...NO_ANSWER_MODES.map((mode) => ({
          value: mode,
          label: NO_ANSWER_LABELS[mode],
        })),
      ],
    },
    // COPY: needs approval
    { key: 'says', label: 'What it says', kind: 'long' },
  ],
  // When nothing is found, a stored `does` wins: its fixed reply replaces the decline words
  // (`withNoAnswerReply`, chatbot-engine.service.ts). `says` still guides the model's own declines
  // (agent-runtime-runner.service.ts, prompt.py), and is the whole reply when `does` is unset.
  compose: (v) => ({
    does: v.noAnswerMode ?? null,
    says: str(v.declineText),
  }),
  split: (value, v) => {
    // A bare value, as History rows, older cards and the interview hold it: a mode (or null) is what
    // it does; other text is what it says.
    const next =
      value === null || (NO_ANSWER_MODES as readonly unknown[]).includes(value)
        ? { does: value }
        : typeof value === 'string'
          ? { says: value }
          : record(
              'noAnswerMode',
              value,
              'When it doesn’t know needs { does, says }.',
            );
    const out: PartValues = {};
    if (has(next, 'does') && (next.does ?? null) !== (v.noAnswerMode ?? null)) {
      if (
        next.does !== null &&
        !(NO_ANSWER_MODES as readonly unknown[]).includes(next.does)
      ) {
        invalid(
          'noAnswerMode',
          // For the model, so it can repair the call: each value with what it does, and null for
          // the author's own words (FX15 F8: `does: "say"` with a custom line failed unrepaired).
          `What it does must be one of: ${NO_ANSWER_MODES.map((m) => `${m} (${NO_ANSWER_LABELS[m]})`).join(', ')}, or null (reply with the words in says). For the author's own line, send { does: null, says: "<the line>" }.`,
        );
      }
      out.noAnswerMode = next.does ?? null;
    }
    if (has(next, 'says') && str(next.says) !== str(v.declineText)) {
      if (typeof next.says !== 'string') {
        invalid('noAnswerMode', 'What it says must be text.');
      }
      out.declineText = next.says;
    }
    return out;
  },
  asLever: (field, value) =>
    field === 'declineText'
      ? { says: value }
      : field === 'noAnswerMode'
        ? { does: value }
        : null,
};

// ── 8. What it keeps ────────────────────────────────────────────────────────────────────────

interface KeepsValue {
  remembersPeople: boolean;
  neverRemember: string[];
  keepChatsDays: number;
}

const WHAT_IT_KEEPS: LeverMerge = {
  main: 'memory',
  fields: ['memory', 'retentionDays'],
  hint: `{ remembersPeople, neverRemember: [...], keepChatsDays: ${SAFETY_LIMITS.retentionDays.min}–${SAFETY_LIMITS.retentionDays.max} }`,
  form: [
    // COPY: needs approval
    {
      key: 'remembersPeople',
      label: 'Remembers people between chats',
      kind: 'toggle',
    },
    // COPY: needs approval
    { key: 'neverRemember', label: 'Never remembers', kind: 'lines' },
    {
      key: 'keepChatsDays',
      // COPY: needs approval
      label: 'Keeps chats for (days)',
      kind: 'number',
      min: SAFETY_LIMITS.retentionDays.min,
      max: SAFETY_LIMITS.retentionDays.max,
    },
  ],
  // They overlap rather than disagree: the days set the chat sweep, and also cap how long a
  // remembered line is kept (`expiryFor`, memory.service.ts). An unset number is the default the
  // sweep uses. A safety pack's own never-remember lines stay fixed, as today (`memory.defaults`).
  // Plan saving joins this lever in a later phase, as another part.
  compose: (v): KeepsValue => {
    const memory = isRecord(v.memory) ? v.memory : {};
    return {
      remembersPeople: memory.on === true,
      neverRemember: strings(memory.neverStore),
      keepChatsDays:
        typeof v.retentionDays === 'number'
          ? v.retentionDays
          : SAFETY_DEFAULTS.retentionDays,
    };
  },
  split: (value, v) => {
    const raw = record(
      'memory',
      value,
      'What it keeps needs { remembersPeople, neverRemember, keepChatsDays }.',
    );
    // A bare memory setting, as History rows and older confirm cards hold it.
    const next = has(raw, 'on')
      ? { remembersPeople: raw.on, neverRemember: raw.neverStore ?? [] }
      : raw;
    const now = WHAT_IT_KEEPS.compose(v, { live: false }) as KeepsValue;
    const out: PartValues = {};
    const on = has(next, 'remembersPeople')
      ? next.remembersPeople
      : now.remembersPeople;
    const forget = has(next, 'neverRemember')
      ? next.neverRemember
      : now.neverRemember;
    if (typeof on !== 'boolean') {
      invalid('memory', 'Say whether it remembers people: true or false.');
    }
    if (!Array.isArray(forget)) {
      invalid('memory', 'What it never remembers is a list.');
    }
    if (on !== now.remembersPeople || !same(forget, now.neverRemember)) {
      out.memory = { on, neverStore: forget };
    }
    if (
      has(next, 'keepChatsDays') &&
      next.keepChatsDays !== now.keepChatsDays
    ) {
      if (typeof next.keepChatsDays !== 'number') {
        invalid('memory', 'How long it keeps chats is a number of days.');
      }
      out.retentionDays = next.keepChatsDays;
    }
    return out;
  },
  asLever: (field, value) =>
    field === 'retentionDays'
      ? { keepChatsDays: value }
      : field === 'memory' && isRecord(value)
        ? { remembersPeople: value.on, neverRemember: value.neverStore ?? [] }
        : null,
};

// ── 9. How much it reads ────────────────────────────────────────────────────────────────────

export const READING_LABELS: Record<ReadingPreset, string> = {
  // COPY: needs approval
  focused: 'Focused',
  // COPY: needs approval
  balanced: 'Balanced',
  // COPY: needs approval
  thorough: 'Thorough',
};

const HOW_MUCH_IT_READS: LeverMerge = {
  main: 'retrieval',
  fields: ['retrieval'],
  hint: READING_PRESETS.join(' | '),
  form: [
    {
      key: null,
      // COPY: needs approval
      label: 'How much it reads',
      kind: 'choice',
      choices: READING_PRESETS.map((level) => ({
        value: level,
        label: READING_LABELS[level],
      })),
    },
  ],
  // One stored part: numbers that match no preset read as custom, which only Ally changes.
  compose: (v, ctx) =>
    readingOf(
      v.retrieval as never,
      (ctx.platformRetrieval ?? {}) as RetrievalSettings,
    ),
  split: (value, v, ctx) => {
    const now = HOW_MUCH_IT_READS.compose(v, ctx);
    if (now === 'custom' || value === 'custom') throw setByAlly('retrieval');
    if (!(READING_PRESETS as readonly unknown[]).includes(value)) {
      invalid(
        'retrieval',
        `How much it reads is one of: ${READING_PRESETS.join(', ')}.`,
      );
    }
    return value === now
      ? {}
      : { retrieval: retrievalFor(value as ReadingPreset) };
  },
  asLever: () => null,
};

// ── 10. AI model ────────────────────────────────────────────────────────────────────────────

export const MODEL_LABELS: Record<ModelTier, string> = {
  // COPY: needs approval
  standard: 'Standard',
  // COPY: needs approval
  higher_quality: 'Higher quality',
};

const AI_MODEL: LeverMerge = {
  main: 'model',
  fields: ['model'],
  hint: MODEL_TIERS.join(' | '),
  form: [
    {
      key: null,
      // COPY: needs approval
      label: 'AI model',
      kind: 'choice',
      choices: MODEL_TIERS.map((tier) => ({
        value: tier,
        label: MODEL_LABELS[tier],
      })),
    },
  ],
  // One stored part. Temperature is cut: any temperature, or any model outside the tiers, reads as
  // custom, which only Ally changes. The copilot chooses a tier, never a model name.
  compose: (v) => modelTierOf(v.model as never),
  split: (value, v) => {
    const now = modelTierOf(v.model as never);
    // A stored model choice, as History rows hold it, means its tier.
    const tier = isRecord(value) ? modelTierOf(value as never) : value;
    if (now === 'custom' || tier === 'custom') throw setByAlly('model');
    if (!(MODEL_TIERS as readonly unknown[]).includes(tier)) {
      invalid('model', `The AI model is one of: ${MODEL_TIERS.join(', ')}.`);
    }
    return tier === now ? {} : { model: modelFor(tier as ModelTier) };
  },
  asLever: () => null,
};

// ── 11. Reply style (Good Bots phase 5) ──────────────────────────────────────────────────────

type ReplyStyleValue = Record<(typeof REPLY_STYLE_PARTS)[number], unknown>;

// COPY: needs approval (every label below)
export const AS_TODAY = { value: null, label: 'As it is now' };
export const LENGTH_LABELS = { short: 'Short', medium: 'Medium', long: 'Full' };
export const LAYOUT_LABELS = { prose: 'Sentences', lists: 'Lists for steps' };
export const READING_LEVEL_LABELS = {
  simple: 'Simple words',
  everyday: 'Everyday',
  expert: 'Expert terms',
};

const REPLY_STYLE: LeverMerge = {
  main: 'replyStyle',
  fields: ['replyStyle'],
  hint: '{ length: short | medium | long, layout: prose | lists, emoji: true | false, readingLevel: simple | everyday | expert, splitOnWhatsApp: true | false }; null for a part leaves it as it is now',
  form: [
    {
      key: 'length',
      label: 'Length',
      kind: 'choice',
      choices: [
        AS_TODAY,
        ...REPLY_LENGTHS.map((v) => ({ value: v, label: LENGTH_LABELS[v] })),
      ],
    },
    {
      key: 'layout',
      label: 'Lists or sentences',
      kind: 'choice',
      choices: [
        AS_TODAY,
        ...REPLY_LAYOUTS.map((v) => ({ value: v, label: LAYOUT_LABELS[v] })),
      ],
    },
    {
      key: 'readingLevel',
      label: 'Reading level',
      kind: 'choice',
      choices: [
        AS_TODAY,
        ...READING_LEVELS.map((v) => ({
          value: v,
          label: READING_LEVEL_LABELS[v],
        })),
      ],
    },
    { key: 'emoji', label: 'Uses emoji now and then', kind: 'toggle' },
    {
      key: 'splitOnWhatsApp',
      label: 'Splits long WhatsApp replies into short messages',
      kind: 'toggle',
    },
  ],
  // One stored setting; a part left out of a write keeps its value, and null clears it.
  compose: (v): ReplyStyleValue => {
    const style = replyStyleOf(v.replyStyle) as Record<string, unknown>;
    return Object.fromEntries(
      REPLY_STYLE_PARTS.map((part) => [part, style[part] ?? null]),
    ) as ReplyStyleValue;
  },
  split: (value, v) => {
    const raw = record(
      'replyStyle',
      value,
      'Reply style needs { length, layout, emoji, readingLevel, splitOnWhatsApp }.',
    );
    const problem = replyStyleProblem(raw);
    if (problem) invalid('replyStyle', problem);
    const next = {
      ...(REPLY_STYLE.compose(v, { live: false }) as object),
      ...raw,
    };
    const kept = Object.fromEntries(
      Object.entries(next).filter(
        ([, part]) => part !== null && part !== undefined,
      ),
    );
    const stored = Object.keys(kept).length ? kept : null;
    return same(stored, v.replyStyle ?? null) ? {} : { replyStyle: stored };
  },
  asLever: (field, value) =>
    field === 'replyStyle' ? (isRecord(value) ? value : {}) : null,
};

// ── 12. Run mode (Good Bots phase 5) ─────────────────────────────────────────────────────────

export const RUN_MODE_LABELS: Record<RunMode, string> = {
  // COPY: needs approval
  normal: 'Normal',
  // COPY: needs approval
  scripted_only: 'Scripted only: no AI-written replies',
  // COPY: needs approval
  safety_only: 'Safety only: crisis resources only',
};

const RUN_MODE: LeverMerge = {
  main: 'runMode',
  fields: ['runMode'],
  hint: 'normal | scripted_only | safety_only',
  form: [
    {
      key: null,
      label: 'Run mode',
      kind: 'choice',
      choices: RUN_MODES.map((value) => ({
        value,
        label: RUN_MODE_LABELS[value],
      })),
    },
  ],
  compose: (v) => ownRunMode({ runMode: v.runMode }),
  split: (value, v) => {
    if (!isRunMode(value)) {
      invalid('runMode', 'Run mode is normal, scripted_only or safety_only.');
    }
    return value === ownRunMode({ runMode: v.runMode })
      ? {}
      : { runMode: value };
  },
  asLever: (field, value) => (field === 'runMode' ? value : null),
};

// ── 13. Risk ladder (Good Bots phase 5) ──────────────────────────────────────────────────────

/** One step per level; null: the level isn't listed, so it keeps today's step, or its pack's floor. */
type RiskLadderValue = Record<RiskLevel, RiskStep | null>;

// COPY: needs approval
const RISK_DEFAULT = { value: null, label: 'Default for its safety pack' };

const RISK_LADDER: LeverMerge = {
  main: 'riskLadder',
  fields: ['riskLadder'],
  hint: '{ possible: show_resources | ask_first, at_risk: show_resources | hand_over, emergency: show_resources | hand_over, safeguarding: answer_with_line | hand_over }; null for a level keeps its default (today’s step, or its safety pack’s floor)',
  form: RISK_LEVELS.map((level) => ({
    key: level,
    label: RISK_LEVEL_LABELS[level],
    kind: 'choice' as const,
    choices: [
      RISK_DEFAULT,
      ...STEPS_FOR[level].map((step) => ({
        value: step,
        label: RISK_STEP_LABELS[step],
      })),
    ],
  })),
  // One stored list of rungs; the levels it lists, each with its step.
  compose: (v): RiskLadderValue => {
    const rungs = normaliseRiskLadder(v.riskLadder) ?? [];
    return Object.fromEntries(
      RISK_LEVELS.map((level) => [
        level,
        rungs.find((r) => r.level === level)?.step ?? null,
      ]),
    ) as RiskLadderValue;
  },
  // A level left out of a write keeps its step, and null clears it. A list of rungs replaces them all.
  split: (value, v) => {
    const fromList = (list: unknown[]): RiskLadderValue => {
      const problem = riskLadderProblem(list);
      if (problem) invalid('riskLadder', problem);
      return RISK_LADDER.compose(
        { riskLadder: list },
        { live: false },
      ) as RiskLadderValue;
    };
    let next: RiskLadderValue;
    if (value === null) {
      next = fromList([]);
    } else if (Array.isArray(value)) {
      next = fromList(value);
    } else {
      const raw = record(
        'riskLadder',
        value,
        'Risk ladder needs { possible, at_risk, emergency, safeguarding }, each a step or null.',
      );
      const unknown = Object.keys(raw).filter((k) => !isRiskLevel(k));
      if (unknown.length) {
        invalid(
          'riskLadder',
          `Each level is one of: ${RISK_LEVELS.join(', ')}.`,
        );
      }
      next = {
        ...(RISK_LADDER.compose(v, { live: false }) as RiskLadderValue),
        ...(raw as Partial<RiskLadderValue>),
      };
    }
    const rungs = RISK_LEVELS.filter(
      (level) => next[level] !== null && next[level] !== undefined,
    ).map((level) => ({ level, step: next[level] }));
    const problem = riskLadderProblem(rungs);
    if (problem) invalid('riskLadder', problem);
    const stored = normaliseRiskLadder(rungs);
    return same(stored, normaliseRiskLadder(v.riskLadder))
      ? {}
      : { riskLadder: stored };
  },
  asLever: (field, value) =>
    field === 'riskLadder'
      ? RISK_LADDER.compose({ riskLadder: value }, { live: false })
      : null,
};

// ── 14. Age check (Good Bots phase 5) ────────────────────────────────────────────────────────

interface AgeCheckValue {
  on: boolean;
  minimumAge: number | null;
}

const AGE_CHECK: LeverMerge = {
  main: 'ageCheck',
  fields: ['ageCheck'],
  hint: `{ on: true | false, minimumAge: a whole number from ${AGE_CHECK_LIMITS.minimumAge.min} to ${AGE_CHECK_LIMITS.minimumAge.max} }: asks a person's age at the start of their first conversation and turns away anyone younger, with a referral; minimumAge is needed when on. A part left out stays as it is`,
  form: [
    { key: 'on', label: 'Ask their age', kind: 'toggle' },
    {
      key: 'minimumAge',
      label: 'Minimum age',
      kind: 'number',
      min: AGE_CHECK_LIMITS.minimumAge.min,
      max: AGE_CHECK_LIMITS.minimumAge.max,
    },
  ],
  // One stored setting, off until its owner turns it on.
  compose: (v): AgeCheckValue => storedAgeCheck(v.ageCheck),
  split: (value, v) => {
    const raw = record(
      'ageCheck',
      value,
      'The age check needs { on, minimumAge }.',
    );
    const now = storedAgeCheck(v.ageCheck);
    const next = {
      on: has(raw, 'on') ? raw.on : now.on,
      minimumAge: has(raw, 'minimumAge') ? raw.minimumAge : now.minimumAge,
    };
    const stored =
      next.minimumAge === null || next.minimumAge === undefined
        ? { on: next.on }
        : next;
    const problem = ageCheckProblem(stored);
    if (problem) invalid('ageCheck', problem);
    return same(storedAgeCheck(stored), now) ? {} : { ageCheck: stored };
  },
  asLever: (field, value) =>
    field === 'ageCheck' ? storedAgeCheck(value) : null,
};

// ── 15. Feedback from people (Good Bots phase 5) ─────────────────────────────────────────────

type FeedbackPart = (typeof FEEDBACK_PARTS)[number];

// COPY: needs approval (both labels)
export const FEEDBACK_LABELS: Record<FeedbackPart, string> = {
  afterAnAnswer: 'After an answer',
  afterASession: 'After a session',
};

const FEEDBACK: LeverMerge = {
  main: 'feedback',
  fields: ['feedback'],
  hint: '{ afterAnAnswer: true | false, afterASession: true | false }: whether it asks "Was this helpful?" on every channel. Both null (not set) is as it is now: the chat page asks after answers, WhatsApp never asks. Setting one part sets the other to false unless it is given.',
  form: FEEDBACK_PARTS.map((key) => ({
    key,
    label: FEEDBACK_LABELS[key],
    kind: 'toggle' as const,
  })),
  // Not set reads as null parts, so "as it is now" stays apart from both turned off.
  compose: (v): Record<FeedbackPart, boolean | null> =>
    feedbackOf({ feedback: v.feedback }) ?? {
      afterAnAnswer: null,
      afterASession: null,
    },
  // One stored setting, always whole once set: a part left out keeps its value (false when it
  // was never set, the catalogue's default); null for the whole value, or for every part, clears it.
  split: (value, v) => {
    const stored = v.feedback ?? null;
    if (value === null) return stored === null ? {} : { feedback: null };
    const raw = record(
      'feedback',
      value,
      'Feedback from people needs { afterAnAnswer, afterASession }.',
    );
    const now = FEEDBACK.compose(v, { live: false }) as Record<
      FeedbackPart,
      unknown
    >;
    const parts = { ...now, ...raw };
    const problem = feedbackProblem({
      ...Object.fromEntries(FEEDBACK_PARTS.map((part) => [part, false])),
      ...Object.fromEntries(
        Object.entries(parts).filter(([, part]) => part !== null),
      ),
    });
    if (problem) invalid('feedback', problem);
    const next = FEEDBACK_PARTS.every((part) => parts[part] === null)
      ? null
      : Object.fromEntries(
          FEEDBACK_PARTS.map((part) => [part, parts[part] === true]),
        );
    return same(next, stored) ? {} : { feedback: next };
  },
  asLever: (field, value) => (field === 'feedback' ? value : null),
};

// ── 16. Session library (Good Bots phase 5) ─────────────────────────────────────────────────

interface SessionLibraryValue {
  /** Suggest up to three sessions from what a person writes. */
  suggest: boolean;
  /** Each session's menu name, in menu order: the form renames them here. */
  titles: string[];
  /** The library as stored: `{ title, description?, script? }`, no script for its own session. */
  sessions: LibrarySessionSetting[];
}

const SESSION_LIBRARY: LeverMerge = {
  main: 'sessionLibrary',
  fields: ['sessionLibrary'],
  hint: `{ sessions: [{ title (up to ${SESSION_LIBRARY_LIMITS.titleChars} characters), description?, script? }], suggest: true | false }: up to ${SESSION_LIBRARY_LIMITS.maxSessions} guided sessions opened from a menu; an entry with no script is the bot's own session. Each script is checked like the guided session (check_session). titles: [...] renames them in order; null clears the library, back to its one session.`,
  form: [
    // COPY: needs approval
    {
      key: 'suggest',
      label: 'Suggest sessions from what people write',
      kind: 'toggle',
    },
    // COPY: needs approval
    { key: 'titles', label: 'Session names in the menu', kind: 'lines' },
  ],
  compose: (v): SessionLibraryValue => {
    const stored = isRecord(v.sessionLibrary) ? v.sessionLibrary : {};
    const sessions = (Array.isArray(stored.sessions)
      ? stored.sessions
      : []
    ).filter(isRecord) as unknown as LibrarySessionSetting[];
    return {
      suggest: stored.suggest === true,
      titles: sessions.map((s) => str(s.title)),
      sessions,
    };
  },
  // One stored setting. A part left out keeps its value; sessions, when given, win over titles.
  // Its own rules (`sessionLibraryProblems`, SS1's for each script) run when the part is written.
  split: (value, v) => {
    const stored = v.sessionLibrary ?? null;
    if (value === null) return stored === null ? {} : { sessionLibrary: null };
    const raw = Array.isArray(value)
      ? { sessions: value }
      : record(
          'sessionLibrary',
          value,
          'A session library needs { sessions, suggest }.',
        );
    const now = SESSION_LIBRARY.compose(v, {
      live: false,
    }) as SessionLibraryValue;
    const suggest = has(raw, 'suggest') ? raw.suggest : now.suggest;
    if (typeof suggest !== 'boolean') {
      invalid('sessionLibrary', 'Suggesting sessions is on or off.');
    }
    let sessions: unknown = has(raw, 'sessions') ? raw.sessions : now.sessions;
    if (!Array.isArray(sessions)) {
      invalid('sessionLibrary', 'The sessions are a list.');
    }
    if (!has(raw, 'sessions') && has(raw, 'titles')) {
      const titles = raw.titles;
      if (
        !Array.isArray(titles) ||
        titles.some((t) => typeof t !== 'string') ||
        titles.length !== now.sessions.length
      ) {
        invalid(
          'sessionLibrary',
          `Give one menu name for each of the ${now.sessions.length} sessions, in order. Add or remove a session with its script.`,
        );
      }
      sessions = now.sessions.map((session, i) => ({
        ...session,
        title: (titles as string[])[i].trim(),
      }));
    }
    const next = {
      sessions: sessions as unknown[],
      ...(suggest ? { suggest: true } : {}),
    };
    return same(next, stored) ? {} : { sessionLibrary: next };
  },
  asLever: (field, value) => {
    if (field !== 'sessionLibrary') return null;
    if (value === null || value === undefined) return null;
    const sessions = Array.isArray(value)
      ? value
      : isRecord(value) && Array.isArray(value.sessions)
        ? value.sessions
        : [];
    return {
      sessions,
      suggest: isRecord(value) && value.suggest === true,
    };
  },
};

// ── 17. Follow-ups (Good Bots phase 5) ──────────────────────────────────────────────────────

/**
 * The lever as the form and the copilot see it: the first check-in's parts at the top (the form
 * edits one check-in), every check-in in `checkIns`, and the quiet hours and night mode.
 */
export interface FollowUpsLever {
  on: boolean;
  delayHours: number | null;
  text: string | null;
  textHi: string | null;
  textHiLatn: string | null;
  textMr: string | null;
  templateName: string | null;
  quietStart: string | null;
  quietEnd: string | null;
  nightMode: boolean;
  checkIns: FollowUpCheckIn[];
}

/** The first check-in's texts, by the lever's key. */
const FOLLOW_UP_TEXT_KEYS = [
  ['text', 'en'],
  ['textHi', 'hi'],
  ['textHiLatn', 'hi-latn'],
  ['textMr', 'mr'],
] as const;

const FIRST_CHECK_IN_KEYS = [
  'delayHours',
  ...FOLLOW_UP_TEXT_KEYS.map(([key]) => key),
  'templateName',
];

export function followUpsLever(stored: unknown): FollowUpsLever {
  const f = followUpsOf({ followUps: stored });
  const first = f?.checkIns[0];
  return {
    on: Boolean(f),
    delayHours: first?.delayHours ?? null,
    text: first?.text.en ?? null,
    textHi: first?.text.hi ?? null,
    textHiLatn: first?.text['hi-latn'] ?? null,
    textMr: first?.text.mr ?? null,
    templateName: first?.templateName ?? null,
    quietStart: f?.quietHours?.start ?? null,
    quietEnd: f?.quietHours?.end ?? null,
    nightMode: f?.nightMode !== false,
    checkIns: f?.checkIns ?? [],
  };
}

const fresh = (checkIn: FollowUpCheckIn): Record<string, unknown> => ({
  ...checkIn,
  text: { ...checkIn.text },
});

/** A text part as written: trimmed, and empty or null to leave it out. */
const written = (value: unknown): unknown =>
  value === null
    ? null
    : typeof value === 'string'
      ? value.trim() || null
      : value;

const FOLLOW_UPS: LeverMerge = {
  main: 'followUps',
  fields: ['followUps'],
  hint: `{ on, delayHours, text, textHi, textHiLatn, textMr, templateName, quietStart, quietEnd, nightMode, checkIns }: WhatsApp check-ins after a guided session. on: true starts with one check-in ${DEFAULT_CHECK_IN.delayHours} hours after the session (most people get it the next morning) in English, Hindi, Hinglish and Marathi. delayHours (${FOLLOW_UPS_LIMITS.delayHours.min}–${FOLLOW_UPS_LIMITS.delayHours.max}), the texts (each at most ${FOLLOW_UPS_LIMITS.textChars} characters, Hindi and Marathi in Devanagari, Hinglish in Latin script) and templateName (a Meta-approved template with no variables, sent outside the ${WHATSAPP_WINDOW_HOURS}-hour window; without one the check-in is skipped there) change the first check-in. A check-in ${WHATSAPP_WINDOW_HOURS} or more hours after the session is always outside the window, so without templateName the save is refused. checkIns: up to ${FOLLOW_UPS_LIMITS.checkIns.max} as [{ id, after: "session", delayHours, text: { en, hi, hi-latn, mr }, templateName?, templateLanguage? }]. Quiet hours are HH:MM in the bot's time zone (unset: the bot's other WhatsApp messages', 21:00 to 08:00); nightMode (on unless false) never sends from 22:00 to 07:00. null turns follow-ups off. A part left out stays as it is`,
  // COPY: needs approval (every label)
  form: [
    { key: 'on', label: 'Check in after a session', kind: 'toggle' },
    {
      key: 'delayHours',
      label: 'Hours after the session',
      kind: 'number',
      min: FOLLOW_UPS_LIMITS.delayHours.min,
      max: FOLLOW_UPS_LIMITS.delayHours.max,
    },
    { key: 'text', label: 'What it says (English)', kind: 'long' },
    { key: 'textHi', label: 'What it says (Hindi)', kind: 'long' },
    { key: 'textHiLatn', label: 'What it says (Hinglish)', kind: 'long' },
    // COPY: TEXTS-FX21 B2.5, approved by Shehbaz 23 Dec.
    { key: 'textMr', label: 'What it says (Marathi)', kind: 'long' },
    {
      key: 'templateName',
      label: 'Approved template, for after 24 hours',
      kind: 'text',
    },
    { key: 'quietStart', label: 'Quiet hours from (HH:MM)', kind: 'text' },
    { key: 'quietEnd', label: 'Quiet hours until (HH:MM)', kind: 'text' },
    {
      key: 'nightMode',
      label: 'Night mode: never from 10 pm to 7 am',
      kind: 'toggle',
    },
  ],
  compose: (v): FollowUpsLever => followUpsLever(v.followUps),
  // One stored setting. A part left out keeps its value; the first check-in's parts change the first
  // check-in (made from the default one when there is none); null, or on: false, turns it off.
  split: (value, v) => {
    const stored = v.followUps ?? null;
    if (value === null) return stored === null ? {} : { followUps: null };
    const raw = record(
      'followUps',
      value,
      'Follow-ups need { on, delayHours, text, templateName, quietStart, quietEnd, nightMode } or { checkIns }.',
    );
    const now = followUpsOf({ followUps: stored });
    let checkIns: unknown[] = (now?.checkIns ?? []).map(fresh);
    if (has(raw, 'checkIns')) {
      if (!Array.isArray(raw.checkIns))
        invalid('followUps', 'checkIns is a list of check-ins.');
      checkIns = raw.checkIns as unknown[];
    }
    if (has(raw, 'on')) {
      if (typeof raw.on !== 'boolean')
        invalid('followUps', 'on is true or false.');
      if (!raw.on) checkIns = [];
      else if (!checkIns.length) checkIns = [fresh(DEFAULT_CHECK_IN)];
    }
    if (raw.on !== false && FIRST_CHECK_IN_KEYS.some((k) => has(raw, k))) {
      const base = isRecord(checkIns[0])
        ? checkIns[0]
        : fresh(DEFAULT_CHECK_IN);
      const text: Record<string, unknown> = isRecord(base.text)
        ? { ...base.text }
        : {};
      const first: Record<string, unknown> = { ...base, text };
      if (has(raw, 'delayHours')) first.delayHours = raw.delayHours;
      for (const [key, language] of FOLLOW_UP_TEXT_KEYS) {
        if (!has(raw, key)) continue;
        const said = written(raw[key]);
        if (said === null) delete text[language];
        else text[language] = said;
      }
      if (has(raw, 'templateName')) {
        const name = written(raw.templateName);
        if (name === null) {
          delete first.templateName;
          delete first.templateLanguage;
        } else {
          first.templateName = name;
        }
      }
      checkIns = [first, ...checkIns.slice(1)];
    }
    if (!checkIns.length) return stored === null ? {} : { followUps: null };
    let quiet: { start: unknown; end: unknown } | null =
      now?.quietHours ?? null;
    if (has(raw, 'quietStart') || has(raw, 'quietEnd')) {
      // One end set alone takes the usual other end; either cleared clears both.
      const end = (key: string, current: unknown, usual: string) =>
        has(raw, key) ? written(raw[key]) : (current ?? usual);
      const start = end(
        'quietStart',
        quiet?.start,
        DEFAULT_FOLLOW_UP_QUIET_HOURS.start,
      );
      const until = end(
        'quietEnd',
        quiet?.end,
        DEFAULT_FOLLOW_UP_QUIET_HOURS.end,
      );
      quiet = start === null || until === null ? null : { start, end: until };
    }
    const next = {
      checkIns,
      ...(quiet ? { quietHours: quiet } : {}),
      nightMode: has(raw, 'nightMode')
        ? raw.nightMode
        : now?.nightMode !== false,
    };
    const problem = followUpsProblem(next);
    if (problem) invalid('followUps', problem);
    return same(next, stored) ? {} : { followUps: next };
  },
  asLever: (field, value) =>
    field === 'followUps'
      ? value === null
        ? null
        : followUpsLever(value)
      : null,
};

export const LEVER_MERGES: readonly LeverMerge[] = [
  NAME,
  HOW_IT_SOUNDS,
  LANGUAGES,
  WHO_CAN_CHAT,
  CHAT_PAGE_LOOK,
  REACHING_A_PERSON,
  WHEN_IT_DOESNT_KNOW,
  WHAT_IT_KEEPS,
  HOW_MUCH_IT_READS,
  AI_MODEL,
  REPLY_STYLE,
  RUN_MODE,
  RISK_LADDER,
  AGE_CHECK,
  FEEDBACK,
  SESSION_LIBRARY,
  FOLLOW_UPS,
];

const BY_MAIN = new Map(LEVER_MERGES.map((merge) => [merge.main, merge]));
const BY_FIELD = new Map(
  LEVER_MERGES.flatMap((merge) =>
    merge.fields.map((field) => [field, merge] as const),
  ),
);

/** The merge a main field writes, or null for a field with no merge. */
export const mergeFor = (main: string): LeverMerge | null =>
  BY_MAIN.get(main) ?? null;

/** The merge a field belongs to, as its main field or a part of it. */
export const familyOf = (field: string): LeverMerge | null =>
  BY_FIELD.get(field) ?? null;

/** A reading level or model the registry may not write or replace: Ally's custom setting. */
export function isCustomPart(
  field: string,
  value: unknown,
  ctx: MergeContext,
): boolean {
  if (field === 'retrieval') {
    return HOW_MUCH_IT_READS.compose({ retrieval: value }, ctx) === 'custom';
  }
  if (field === 'model') return modelTierOf(value as never) === 'custom';
  return false;
}

const READING_RANK: Record<string, number> = {
  focused: 0,
  balanced: 1,
  thorough: 2,
};

/** The cost note for a lever's change, from its composed values; null when it doesn't raise cost. */
export function leverCostNote(
  main: string,
  before: unknown,
  after: unknown,
): string | null {
  if (main === 'retrieval') {
    return (READING_RANK[String(after)] ?? -1) >
      (READING_RANK[String(before)] ?? 99)
      ? 'Reading more knowledge per answer makes each answer use a little more credit.'
      : null;
  }
  if (main === 'followUps') {
    return addsATemplate(before, after) ? FOLLOW_UPS_COST_NOTE : null;
  }
  if (main === 'model') {
    return after === 'higher_quality' && before !== 'higher_quality'
      ? // COPY: needs approval
        'Higher quality costs more per answer, so each answer uses more credit.'
      : null;
  }
  return null;
}
