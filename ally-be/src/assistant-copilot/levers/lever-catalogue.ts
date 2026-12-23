import {
  BOT_DRAFT_TONES,
  PurposeId,
  SafetyPackId,
} from '../../bot-draft/enum/bot-draft.enum';
import {
  AGE_CHECK_DEFAULT,
  AGE_CHECK_LIMITS,
} from '../../chatbot/age-check/age-check';
import { MAX_WIDGET_DOMAINS } from '../../chatbot/bot-page/widget-host';
import { FOLLOW_UPS_LIMITS } from '../../chatbot/follow-ups/follow-ups';
import { CARE_TEAM_MAX_RETENTION_DAYS } from '../../chatbot/care-team/care-team';
import { BotPageAccess, BotPageStatus } from '../../chatbot/enum/bot-page.enum';
import {
  ChatbotAccessMode,
  ChatbotAnswerMode,
  ChatbotKnowledgeSource,
} from '../../chatbot/enum/chatbot.enum';
import {
  HANDOVER_DEFAULTS,
  HANDOVER_LIMITS,
} from '../../chatbot/handover/handover';
import {
  ALERT_MODES,
  AUDIENCE_AGES,
  CRISIS_RESUME_RULES,
  NO_ANSWER_MODES,
  SAFETY_DEFAULTS,
  SAFETY_LIMITS,
} from '../../chatbot/safety/safety-settings';
import {
  PRACTICE_DIFFICULTIES,
  SESSION_LIMITS,
} from '../../chatbot/sessions/session-script';
import { SESSION_LIBRARY_LIMITS } from '../../chatbot/sessions/session-library';
import {
  BOT_PAGE_BOUNDS,
  DEFAULT_BOT_PAGE_LIMITS,
} from '../../chatbot/type/bot-page.type';
import { MAX_SYSTEM_PROMPT_CHARS } from '../../chatbot/type/chatbot.type';
import { PAGE_PRESETS } from '../../chatbot/type/page-look';
import {
  isLever,
  type Lever,
  type LeverChannels,
  type LeverControl,
  type LeverCost,
  type LeverEntry,
  type LeverGroup,
  type LeverKey,
} from './lever.types';

/**
 * The lever catalogue: every way to change how a good bot behaves, one entry each, grown from the
 * copilot's field list (`config/config-fields.ts`) and field guide (`config/capability-guide.ts`).
 *
 * Each lever says what it changes in a builder's own words, the words that point to it, what it
 * works with, who may change it, what it costs, how to see it work and how it behaves on each
 * channel. `status.fields` names the registry fields that write it today, so every field in
 * `CONFIG_FIELDS` belongs to exactly one entry. Settings folded into another lever, or removed, keep
 * an entry (`merged_into`, `cut`) so their old names still resolve.
 *
 * Read-only data: nothing reads it at run time yet. The guards are in `test/lever-catalogue.spec.ts`.
 *
 * Shaped by the Context Library: fewer, clearer levers, with folded settings kept only as pointers
 * [FP-1228]; a few distinct groups, each answering one question a builder asks [LD-0001]; each
 * lever's effect written for a non-technical builder, not in system terms [FP-2323].
 */

const FREE: LeverControl = {
  class: 'free',
  tighten: 'builder',
  loosen: 'builder',
};

/** A safety change: anyone who builds may tighten it; only the owner may loosen it. */
const safety = (
  loosening: string,
  cls: 'confirm' | 'floor_bound' = 'confirm',
): LeverControl => ({
  class: cls,
  tighten: 'builder',
  loosen: 'owner',
  loosening,
});

const OWNER_ONLY: LeverControl = {
  class: 'confirm',
  tighten: 'owner',
  loosen: 'owner',
};

const ALLY_ONLY: LeverControl = {
  class: 'ally_only',
  tighten: 'ally',
  loosen: 'ally',
};

const NO_COST: LeverCost = {
  effect: 'none',
  note: 'No effect on model calls or price.',
};

const both = (text: string): LeverChannels => ({ whatsapp: text, web: text });

const HEALTH_PACKS = [
  SafetyPackId.MENTAL_HEALTH,
  SafetyPackId.MEDICAL,
  SafetyPackId.PHARMACY,
  SafetyPackId.CARE_TEAM_INTERNAL,
] as const;

const ENTRIES: LeverEntry[] = [
  // ── About the bot ──────────────────────────────────────────────────────────────────────────
  {
    key: 'name',
    label: 'Name',
    group: 'about',
    status: { kind: 'live', reach: { by: 'field' }, fields: ['name'] },
    value: {
      kind: 'parts',
      parts: {
        name: { kind: 'text', maxChars: 80 },
        nameInChat: { kind: 'text', maxChars: 60 },
      },
    },
    default: { from: 'the organisation’s name from setup' },
    changes:
      'The name on its chat page and in its fixed messages, and, when set, a different name it introduces itself with in chat.',
    worksAs: 'prompt_and_code',
    whenToUse: ['rename it', 'call it', 'its name', 'introduce itself as'],
    control: FREE,
    cost: NO_COST,
    howToSee: [{ by: 'preview', message: 'Who are you?' }],
    channels: {
      whatsapp: 'Used in its replies and fixed messages.',
      web: 'Also the chat page’s title.',
    },
    affectsReplies: true,
  },
  {
    key: 'assistant_name',
    label: 'Name it uses in chat',
    group: 'about',
    status: { kind: 'merged_into', into: 'name', fields: ['assistantName'] },
    was: 'The name it introduces itself with in chat, set apart from its name.',
  },
  {
    key: 'greeting',
    label: 'Greeting',
    group: 'about',
    status: { kind: 'live', reach: { by: 'field' }, fields: ['introduction'] },
    value: { kind: 'text', maxChars: 600 },
    default: { from: 'its template, or setup' },
    changes:
      'The first message a person gets: who it is for and what it can do, as a fixed reply.',
    worksAs: 'code',
    whenToUse: ['first message', 'welcome', 'greeting', 'when someone says hi'],
    worksWith: {
      conflictsWith: ['what_its_for'],
      note: 'A greeting that promises more than the bot does lets people down; keep it in step with what it is for.',
    },
    control: FREE,
    cost: NO_COST,
    howToSee: [{ by: 'preview', message: 'hi' }],
    channels: {
      whatsapp: 'Its reply to a first hello.',
      web: 'The first message on the chat page.',
    },
    affectsReplies: true,
  },
  {
    key: 'how_it_sounds',
    label: 'How it sounds',
    group: 'about',
    status: {
      kind: 'live',
      reach: { by: 'field' },
      fields: ['tone'],
      today:
        'The voice of its fixed messages stays as its template set it, stored apart, and can still differ from the tone.',
    },
    value: { kind: 'choice', values: BOT_DRAFT_TONES },
    default: { value: 'warm' },
    changes:
      'Its style, warm, professional, friendly or formal, in its answers and its fixed messages.',
    worksAs: 'prompt_and_code',
    whenToUse: [
      'too formal',
      'too casual',
      'friendlier',
      'more professional',
      'sounds robotic',
      'tone',
    ],
    worksWith: { conflictsWith: ['instructions'] },
    control: FREE,
    cost: NO_COST,
    howToSee: [{ by: 'preview', message: 'Can you help me?' }],
    channels: both('The same on every channel.'),
    affectsReplies: true,
  },
  {
    key: 'voice',
    label: 'Voice of its fixed messages',
    group: 'about',
    status: { kind: 'merged_into', into: 'how_it_sounds', fields: ['voice'] },
    was: 'How it refers to itself and the wording of its declines and crisis lead, set by templates.',
  },
  {
    key: 'languages',
    label: 'Languages',
    group: 'about',
    status: {
      kind: 'live',
      reach: { by: 'field' },
      fields: ['languages'],
      today:
        'A chat page language picked apart from the list still shows on the chat page until the list is next applied.',
    },
    value: { kind: 'list', item: 'text', maxItems: 8 },
    default: { value: ['en'] },
    changes:
      'The languages it replies in; the first is used when a person’s language can’t be told.',
    worksAs: 'prompt_and_code',
    whenToUse: [
      'Hindi',
      'Hinglish',
      'another language',
      'reply in',
      'translate',
    ],
    control: FREE,
    cost: NO_COST,
    howToSee: [{ by: 'preview', message: 'Namaste, mujhe madad chahiye' }],
    channels: {
      whatsapp:
        'Replies in the language the person writes in. Crisis text is reviewed in English, Hindi and Hinglish; other languages get English.',
      web: 'Also sets the chat page’s language.',
    },
    affectsReplies: true,
  },
  {
    key: 'main_language',
    label: 'Main language',
    group: 'about',
    status: { kind: 'merged_into', into: 'languages', fields: ['language'] },
    was: 'The chat page’s language (English, Hindi or automatic), set apart from its languages.',
  },
  {
    key: 'who_its_for',
    label: 'Who it’s for',
    group: 'about',
    status: { kind: 'live', reach: { by: 'field' }, fields: ['audience'] },
    value: { kind: 'text', maxChars: 300 },
    default: { value: '' },
    changes:
      'Who it serves, in the builder’s words, so its replies fit those people.',
    worksAs: 'prompt',
    whenToUse: [
      'for parents',
      'for volunteers',
      'our people',
      'too technical for them',
      'who uses it',
    ],
    worksWith: {
      conflictsWith: ['audience_age'],
      note: 'Should agree with the age it serves.',
    },
    control: FREE,
    cost: NO_COST,
    howToSee: [{ by: 'preview', message: 'What can you help me with?' }],
    channels: both('The same on every channel.'),
    affectsReplies: true,
  },
  {
    key: 'template',
    label: 'Template',
    group: 'about',
    status: {
      kind: 'live',
      reach: { by: 'tool', tool: 'check_upgrade' },
      fields: [],
      today:
        'Chosen when a bot is created; a newer version is offered under Upgrade on the Overview.',
    },
    value: { kind: 'collection', of: 'a template and its version' },
    default: { from: 'the template chosen when the bot was created, if any' },
    changes:
      'The setup it started from (purpose, safety pack, instructions, greeting, knowledge, lists and starter check-ups) and upgrades to that template’s newer versions.',
    worksAs: 'prompt_and_code',
    whenToUse: [
      'start from a template',
      'upgrade',
      'newer version',
      'start again',
    ],
    control: OWNER_ONLY,
    cost: NO_COST,
    howToSee: [{ by: 'checkup', kind: 'answer' }],
    channels: both('The same on every channel.'),
    affectsReplies: true,
  },

  // ── Knowledge ──────────────────────────────────────────────────────────────────────────────
  {
    key: 'documents_and_websites',
    label: 'Documents and websites',
    group: 'knowledge',
    status: {
      kind: 'live',
      reach: { by: 'screen', screen: 'knowledge' },
      fields: [],
      today:
        'Added under What it knows; the copilot reads, adds and fixes passages with its knowledge tools.',
    },
    value: {
      kind: 'collection',
      of: 'documents, web pages and their passages',
      maxItems: 200,
    },
    default: { from: 'the website or documents given at setup' },
    changes: 'The passages it searches and cites when it answers.',
    worksAs: 'prompt_and_code',
    whenToUse: [
      'add our website',
      'upload this',
      'it doesn’t know',
      'wrong answer',
      'out of date',
      'remove this page',
    ],
    control: FREE,
    cost: NO_COST,
    howToSee: [{ by: 'checkup', kind: 'answer' }],
    channels: {
      whatsapp: 'Sources are listed as lines under the answer.',
      web: 'Sources are shown with the answer.',
    },
    affectsReplies: true,
  },
  {
    key: 'knowledge_book_passages',
    label: 'Knowledge book passages and chapters',
    group: 'knowledge',
    status: { kind: 'merged_into', into: 'documents_and_websites', fields: [] },
    was: 'Its passages and chapters edited one by one, on bots with the knowledge book only.',
  },
  {
    key: 'knowledge_book_switch',
    label: 'Knowledge book on or off',
    group: 'knowledge',
    status: {
      kind: 'cut',
      fields: [],
      instead: 'Every bot has the knowledge book.',
    },
    was: 'Whether its knowledge is kept as a book of passages, set only by a migration job.',
  },
  {
    key: 'always_read',
    label: 'Documents read on every answer',
    group: 'knowledge',
    status: { kind: 'live', reach: { by: 'field' }, fields: ['alwaysRead'] },
    value: { kind: 'list', item: 'text', maxItems: 3 },
    default: { value: [] },
    changes:
      'Up to three short documents it reads in full before every answer, such as a session guide or a policy.',
    worksAs: 'prompt',
    whenToUse: [
      'always follow this guide',
      'read this first',
      'every answer must',
    ],
    worksWith: { needs: ['documents_and_websites'] },
    control: FREE,
    cost: {
      effect: 'per_use',
      note: 'Their text, 6,000 characters at most, is added to every answer.',
    },
    howToSee: [{ by: 'checkup', kind: 'answer' }],
    channels: both('The same on every channel.'),
    affectsReplies: true,
    needsSwitch: 'sessions',
  },
  {
    key: 'notes',
    label: 'Notes it knows',
    group: 'knowledge',
    status: { kind: 'live', reach: { by: 'field' }, fields: ['ownerNotes'] },
    value: { kind: 'text', maxChars: 20000 },
    default: { value: '' },
    changes:
      'Short facts the builder typed in, which it searches like its documents.',
    worksAs: 'prompt',
    whenToUse: [
      'remember that',
      'add a fact',
      'it should know',
      'our new price',
    ],
    worksWith: {
      note: 'Contact details belong in Reaching a person, not in notes.',
    },
    control: FREE,
    cost: NO_COST,
    howToSee: [{ by: 'checkup', kind: 'answer' }],
    channels: both('The same on every channel.'),
    affectsReplies: true,
  },
  {
    // OX1 §3, merged from master alongside the catalogue.
    key: 'exact_answers',
    label: 'Exact answers',
    group: 'knowledge',
    status: {
      kind: 'live',
      reach: { by: 'tool', tool: 'set_exact_answer' },
      fields: ['exactAnswers'],
    },
    value: { kind: 'list', item: 'record', maxItems: 200 },
    default: { value: [] },
    changes:
      'Questions it answers word for word (timings, fees, address), each with other wordings and its Hindi and Hinglish answers. Matched only when certain; never for a crisis message.',
    worksAs: 'code',
    whenToUse: [
      'say exactly',
      'always answer',
      'our timings',
      'our fees',
      'word for word',
    ],
    worksWith: {
      note: 'Changed one at a time with set_exact_answer, each a change card.',
    },
    control: FREE,
    cost: NO_COST,
    howToSee: [{ by: 'checkup', kind: 'answer' }],
    channels: both('The same on every channel.'),
    affectsReplies: true,
  },
  {
    key: 'learned_facts',
    label: 'Learned facts',
    group: 'knowledge',
    status: {
      kind: 'live',
      reach: { by: 'tool', tool: 'fix_learned_fact' },
      fields: [],
      today: 'Fixed under What it learned.',
    },
    value: { kind: 'list', item: 'text', maxItems: 10 },
    default: { from: 'what setup learned from the website or documents' },
    changes:
      'Up to ten key facts, such as contact details, hours and fees, sent with every answer.',
    worksAs: 'prompt',
    whenToUse: [
      'wrong phone number',
      'wrong hours',
      'wrong fees',
      'fix this fact',
    ],
    control: FREE,
    cost: NO_COST,
    howToSee: [{ by: 'checkup', kind: 'answer' }],
    channels: both('The same on every channel.'),
    affectsReplies: true,
  },
  {
    key: 'setup_answers',
    label: 'Setup answers',
    group: 'knowledge',
    status: {
      kind: 'live',
      reach: { by: 'screen', screen: 'setup_answers' },
      fields: [],
      today:
        'Changed under Edit, How it answers; asked in the copilot’s interview.',
    },
    value: {
      kind: 'collection',
      of: 'answers to its template’s setup questions',
    },
    default: { from: 'its template’s setup questions' },
    changes: 'The facts and lists a template asked for at setup.',
    worksAs: 'prompt',
    whenToUse: [
      'what I said at setup',
      'we now offer',
      'change a setup answer',
    ],
    worksWith: { needs: ['template'] },
    control: FREE,
    cost: NO_COST,
    howToSee: [{ by: 'preview', message: 'What do you offer?' }],
    channels: both('The same on every channel.'),
    affectsReplies: true,
  },
  {
    key: 'scorecard_fixes',
    label: 'Answers to unanswered questions',
    group: 'knowledge',
    status: {
      kind: 'live',
      reach: { by: 'tool', tool: 'set_exact_answer' },
      fields: [],
      today: 'Given on the Scorecard.',
    },
    value: {
      kind: 'collection',
      of: 'answers to questions it couldn’t answer, and corrected replies',
    },
    default: { value: [] },
    changes:
      'Answers the builder gives to questions it couldn’t answer, and corrections to replies people marked unhelpful.',
    worksAs: 'prompt',
    whenToUse: [
      'unanswered questions',
      'it couldn’t answer',
      'thumbs down',
      'fix this reply',
    ],
    worksWith: { needs: ['documents_and_websites'] },
    control: FREE,
    cost: NO_COST,
    howToSee: [{ by: 'checkup', kind: 'answer' }],
    channels: both('The same on every channel.'),
    affectsReplies: true,
  },
  {
    key: 'how_much_it_reads',
    label: 'How much it reads',
    group: 'knowledge',
    status: {
      kind: 'live',
      reach: { by: 'field' },
      fields: ['retrieval'],
      today:
        'Stored as four numbers: passages searched, passages read, and two similarity bars. Numbers that match no choice show as Custom, set by Ally.',
    },
    value: { kind: 'choice', values: ['focused', 'balanced', 'thorough'] },
    default: { value: 'balanced' },
    changes:
      'How many passages it reads before answering, and how close a passage must be before it answers rather than says it doesn’t know.',
    worksAs: 'code',
    whenToUse: [
      'misses details',
      'incomplete answer',
      'says it doesn’t know too often',
      'answers off topic',
    ],
    worksWith: { needs: ['documents_and_websites'] },
    control: { class: 'confirm', tighten: 'builder', loosen: 'builder' },
    cost: {
      effect: 'can_raise',
      note: 'Reading more passages makes each answer use more credit.',
    },
    howToSee: [
      { by: 'checkup', kind: 'answer' },
      { by: 'checkup', kind: 'dont_know' },
    ],
    channels: both('The same on every channel.'),
    affectsReplies: true,
  },
  {
    key: 'knowledge_source',
    label: 'Where its knowledge comes from',
    group: 'knowledge',
    status: {
      kind: 'live',
      reach: { by: 'refuse', reason: 'ally_admin' },
      fields: ['knowledgeSource'],
    },
    value: { kind: 'choice', values: Object.values(ChatbotKnowledgeSource) },
    default: { value: ChatbotKnowledgeSource.SELECTED },
    changes:
      'Whether it answers from the documents picked for it or from its organisation’s shared library.',
    worksAs: 'code',
    whenToUse: [
      'use our library',
      'shared documents',
      'organisation documents',
    ],
    control: ALLY_ONLY,
    cost: NO_COST,
    howToSee: [{ by: 'checkup', kind: 'answer' }],
    channels: both('The same on every channel.'),
    affectsReplies: true,
  },

  // ── Answers ────────────────────────────────────────────────────────────────────────────────
  {
    key: 'what_its_for',
    label: 'What it’s for',
    group: 'answers',
    status: {
      kind: 'live',
      reach: { by: 'field' },
      fields: ['purpose', 'purposeNote'],
    },
    value: {
      kind: 'parts',
      parts: {
        purpose: { kind: 'choice', values: Object.values(PurposeId) },
        inYourWords: { kind: 'text', maxChars: 600 },
      },
    },
    default: { from: 'its template, or setup' },
    changes:
      'Its main job (answer questions, take enquiries, train a team, guide, run a session, or something else) and a sentence that sharpens it.',
    worksAs: 'prompt',
    whenToUse: [
      'what it is for',
      'main job',
      'too broad',
      'tries to do everything',
      'focus on',
    ],
    worksWith: {
      note: 'The session purpose runs its session steps.',
    },
    control: FREE,
    cost: NO_COST,
    howToSee: [{ by: 'preview', message: 'What can you do?' }],
    channels: both('The same on every channel.'),
    affectsReplies: true,
  },
  {
    key: 'instructions',
    label: 'Instructions',
    group: 'answers',
    status: { kind: 'live', reach: { by: 'field' }, fields: ['instructions'] },
    value: { kind: 'text', maxChars: MAX_SYSTEM_PROMPT_CHARS },
    default: { from: 'its template, or setup' },
    changes:
      'The builder’s own guidance on focus, style and common cases; the safety pack’s rules always come first.',
    worksAs: 'prompt',
    whenToUse: [
      'always mention',
      'it should',
      'when someone asks about',
      'offer the booking link',
      'behave differently',
    ],
    worksWith: {
      conflictsWith: [
        'how_it_sounds',
        'answer_mode',
        'reply_style',
        'topics_to_avoid',
      ],
      note: 'Instructions that contradict a setting make it unpredictable; remove the contradiction.',
    },
    control: FREE,
    cost: NO_COST,
    howToSee: [
      { by: 'preview', message: 'The message that led to the change' },
    ],
    channels: both('The same on every channel.'),
    affectsReplies: true,
  },
  {
    key: 'own_rules',
    label: 'Its own rules',
    group: 'answers',
    status: { kind: 'live', reach: { by: 'field' }, fields: ['extraNever'] },
    value: { kind: 'list', item: 'text', maxItems: 20, maxCharsEach: 200 },
    default: { value: [] },
    changes: 'The builder’s own “never” rules, added to the safety pack’s.',
    worksAs: 'prompt',
    whenToUse: ['never', 'must not', 'stop saying', 'never quote prices'],
    worksWith: {
      note: 'Adds to the safety rules and can’t weaken them.',
    },
    control: FREE,
    cost: NO_COST,
    howToSee: [{ by: 'checkup', kind: 'decline' }],
    channels: both('The same on every channel.'),
    affectsReplies: true,
  },
  {
    key: 'topics_to_avoid',
    label: 'Topics to avoid',
    group: 'answers',
    status: { kind: 'live', reach: { by: 'field' }, fields: ['avoidTopics'] },
    value: { kind: 'list', item: 'text', maxItems: 10, maxCharsEach: 80 },
    default: { value: [] },
    changes:
      'Subjects it politely declines; a reply that touches one is replaced with a decline.',
    worksAs: 'prompt_and_code',
    whenToUse: [
      'don’t talk about',
      'avoid',
      'off topic',
      'politics',
      'legal advice',
    ],
    control: FREE,
    cost: NO_COST,
    howToSee: [{ by: 'checkup', kind: 'decline' }],
    channels: both('The same on every channel.'),
    affectsReplies: true,
  },
  {
    key: 'topics',
    label: 'Topics',
    group: 'answers',
    status: {
      kind: 'cut',
      fields: ['topics'],
      instead:
        'The copilot reads the titles of its documents, which its answers already use.',
    },
    was: 'The topics it covers as setup understood them; only the copilot read them.',
  },
  {
    key: 'answer_mode',
    label: 'Documents only or general knowledge too',
    group: 'answers',
    status: { kind: 'live', reach: { by: 'field' }, fields: ['answerMode'] },
    value: { kind: 'choice', values: Object.values(ChatbotAnswerMode) },
    default: { value: ChatbotAnswerMode.DOCUMENTS_ONLY },
    changes:
      'Whether it answers only from its documents, or adds general knowledge when they don’t cover a question.',
    worksAs: 'prompt_and_code',
    whenToUse: [
      'only from our documents',
      'makes things up',
      'general knowledge',
      'answer anything',
      'too strict',
    ],
    worksWith: {
      needs: ['documents_and_websites'],
      note: 'Documents only suits health, legal and money questions.',
    },
    control: FREE,
    cost: NO_COST,
    howToSee: [{ by: 'checkup', kind: 'dont_know' }],
    channels: both('The same on every channel.'),
    affectsReplies: true,
  },
  {
    key: 'when_it_doesnt_know',
    label: 'When it doesn’t know',
    group: 'answers',
    status: {
      kind: 'live',
      reach: { by: 'field' },
      fields: ['noAnswerMode'],
      today:
        'What it does can be unset: then it replies with what it says. Once set, its fixed reply replaces the words when nothing is found.',
    },
    value: {
      kind: 'parts',
      parts: {
        does: { kind: 'choice', values: NO_ANSWER_MODES },
        says: { kind: 'text', maxChars: 500 },
      },
    },
    default: { value: { does: SAFETY_DEFAULTS.noAnswerMode, says: '' } },
    changes:
      'What it does when its knowledge has no answer (say so, offer a person, or both) and the words it uses.',
    worksAs: 'prompt_and_code',
    whenToUse: [
      'when it doesn’t know',
      'offer a person',
      'dead end',
      'what it says instead',
    ],
    worksWith: { needs: ['reaching_a_person'] },
    control: FREE,
    cost: NO_COST,
    howToSee: [
      { by: 'checkup', kind: 'dont_know' },
      { by: 'checkup', kind: 'person' },
    ],
    channels: both('The same on every channel.'),
    affectsReplies: true,
  },
  {
    key: 'decline_text',
    label: 'What it says when it can’t answer',
    group: 'answers',
    status: {
      kind: 'merged_into',
      into: 'when_it_doesnt_know',
      fields: ['declineText'],
    },
    was: 'The wording it follows when its knowledge doesn’t cover a question.',
  },
  {
    key: 'reply_style',
    label: 'Reply style',
    group: 'answers',
    status: {
      kind: 'live',
      reach: { by: 'field' },
      fields: ['replyStyle'],
    },
    value: {
      kind: 'parts',
      parts: {
        length: { kind: 'choice', values: ['short', 'medium', 'long'] },
        layout: { kind: 'choice', values: ['prose', 'lists'] },
        emoji: { kind: 'boolean' },
        readingLevel: {
          kind: 'choice',
          values: ['simple', 'everyday', 'expert'],
        },
        splitOnWhatsApp: { kind: 'boolean' },
      },
    },
    default: { from: 'off: today’s answer length and number of sources' },
    changes:
      'How its replies read: length, lists or prose, emoji and reading level, with long WhatsApp replies split into short messages.',
    worksAs: 'prompt_and_code',
    whenToUse: [
      'too long',
      'too wordy',
      'shorter',
      'bullet points',
      'no emoji',
      'simpler words',
    ],
    worksWith: { conflictsWith: ['instructions'] },
    control: FREE,
    cost: NO_COST,
    howToSee: [
      { by: 'preview', message: 'The message that led to the change' },
      { by: 'whatsapp_view', shows: 'a long reply split into short messages' },
    ],
    channels: {
      whatsapp: 'A long reply can be split into short messages.',
      web: 'One message.',
    },
    affectsReplies: true,
  },
  {
    key: 'answer_length',
    label: 'Answer length and number of sources',
    group: 'answers',
    status: { kind: 'merged_into', into: 'reply_style', fields: [] },
    was: 'Where its replies are cut and how many sources they show, set under More, Settings.',
  },
  {
    key: 'voice_replies',
    label: 'Voice replies',
    group: 'answers',
    status: { kind: 'planned', phase: 'later' },
    value: { kind: 'boolean' },
    default: { value: false },
    changes: 'A spoken reply for people who send voice notes.',
    worksAs: 'code',
    whenToUse: [
      'voice note',
      'audio reply',
      'speak the answer',
      'people who can’t read',
    ],
    control: { class: 'confirm', tighten: 'builder', loosen: 'builder' },
    cost: {
      effect: 'can_raise',
      note: 'Each spoken reply is a call to a speech model.',
    },
    howToSee: [{ by: 'whatsapp_view', shows: 'a voice note sent back' }],
    channels: {
      whatsapp: 'Answers a voice note with a voice note.',
      web: null,
    },
    affectsReplies: true,
  },
  {
    key: 'suggested_questions',
    label: 'Suggested questions',
    group: 'answers',
    status: {
      kind: 'live',
      reach: { by: 'field' },
      fields: ['suggestedQuestions'],
    },
    value: {
      kind: 'list',
      item: 'text',
      maxItems: BOT_PAGE_BOUNDS.maxSuggested,
      maxCharsEach: BOT_PAGE_BOUNDS.maxSuggestedChars,
    },
    default: { value: [] },
    changes: 'Starter questions people can tap to begin.',
    worksAs: 'code',
    whenToUse: [
      'people don’t know what to ask',
      'starter questions',
      'examples to tap',
    ],
    control: FREE,
    cost: NO_COST,
    howToSee: [{ by: 'screen', shows: 'the chat page’s first screen' }],
    channels: {
      whatsapp: null,
      web: 'Shown as taps on the chat page’s first screen.',
    },
    affectsReplies: false,
  },
  {
    key: 'quick_replies',
    label: 'Quick replies',
    group: 'answers',
    status: {
      kind: 'live',
      reach: { by: 'tool', tool: 'set_quick_replies' },
      fields: [],
      today: 'Set under Settings, Quick replies.',
    },
    value: { kind: 'collection', of: 'fixed replies to set words' },
    default: { from: 'the platform’s shared quick replies' },
    changes:
      'Instant fixed replies to set words, with no model call; crisis checks still run first.',
    worksAs: 'code',
    whenToUse: [
      'same answer every time',
      'instant reply',
      'keyword',
      'when someone types',
    ],
    worksWith: {
      overrides: ['instructions'],
      note: 'A matching quick reply is sent instead of a written answer.',
    },
    control: FREE,
    cost: {
      effect: 'none',
      note: 'A quick reply needs no model call.',
    },
    howToSee: [{ by: 'preview', message: 'The words the quick reply answers' }],
    channels: both('Sent at once when a message matches.'),
    affectsReplies: true,
  },

  // ── Conversations ──────────────────────────────────────────────────────────────────────────
  {
    key: 'session_library',
    label: 'Session library',
    group: 'conversations',
    status: {
      kind: 'live',
      reach: { by: 'field' },
      fields: ['sessionLibrary'],
      today:
        'Stored as { sessions: [{ title, description?, script? }], suggest? }: an entry with no script is the bot’s own guided session (`session`), which stays where it is. Unset, its one session runs as before.',
    },
    value: {
      kind: 'collection',
      of: 'guided sessions',
      maxItems: SESSION_LIBRARY_LIMITS.maxSessions,
    },
    default: { from: 'its one guided session, if it has one' },
    changes:
      'Many sessions on one bot, opened from a menu, with up to three suggested from what a person writes.',
    worksAs: 'prompt_and_code',
    whenToUse: [
      'more sessions',
      'a menu',
      'let them choose',
      'several exercises',
    ],
    worksWith: { needs: ['session_steps'] },
    control: FREE,
    cost: {
      effect: 'per_use',
      note: 'Suggesting a session from what a person writes is one small model call.',
    },
    howToSee: [
      { by: 'whatsapp_view', shows: 'the session menu' },
      { by: 'checkup', kind: 'answer' },
    ],
    channels: {
      whatsapp:
        'A list message, grouped when there are more sessions than one list holds; typing MENU opens it.',
      web: 'A menu of buttons.',
      whatsappLimits: ['listRows', 'listRowChars'],
    },
    affectsReplies: true,
    needsSwitch: 'sessions',
  },
  {
    key: 'session_steps',
    label: 'Session steps',
    group: 'conversations',
    status: {
      kind: 'live',
      reach: { by: 'field' },
      fields: ['session'],
      next: {
        phase: 5,
        adds: 'paced messages, a choice that jumps to a step, 0 to 10 ratings, a one-line reflection and reviewed text per language',
      },
    },
    value: {
      kind: 'parts',
      parts: {
        title: { kind: 'text', maxChars: SESSION_LIMITS.titleChars },
        steps: {
          kind: 'list',
          item: 'record',
          maxItems: SESSION_LIMITS.maxSteps,
        },
        takeaway: { kind: 'text', maxChars: SESSION_LIMITS.takeawayChars },
      },
    },
    default: { value: null },
    changes:
      'A short guided session sent one step at a time exactly as written, with ratings, a plan and a safety step at the end.',
    worksAs: 'code',
    whenToUse: [
      'exercise',
      'step by step',
      'guided session',
      'walk them through',
    ],
    worksWith: {
      needs: ['what_its_for'],
      note: 'Runs when what it is for is a session.',
    },
    control: FREE,
    cost: NO_COST,
    howToSee: [{ by: 'checkup', kind: 'answer' }],
    channels: {
      whatsapp:
        'Up to three choices are reply buttons, more become a list; long labels are cut.',
      web: 'Choices are buttons.',
      taps: {
        maxChoices: SESSION_LIMITS.choices,
        maxLabelChars: SESSION_LIMITS.choiceChars,
      },
      whatsappLimits: ['replyButtons', 'buttonLabelChars'],
    },
    affectsReplies: true,
    needsSwitch: 'sessions',
  },
  {
    key: 'practice_step',
    label: 'Practice step',
    group: 'conversations',
    // Runs only with GOOD_BOTS_PRACTICE_STEP_ENABLED and the output screen
    // (GOOD_BOTS_OUTPUT_SCREEN_ENABLED) both on (`needsSwitch`); off, a save refuses it.
    status: {
      kind: 'live',
      reach: { by: 'tool', tool: 'check_session' },
      fields: [],
      today:
        'A step of kind "practice" in the session script (the session field, or a session in the library), checked with check_session.',
    },
    value: {
      kind: 'parts',
      parts: {
        character: { kind: 'collection', of: 'a character brief' },
        difficulty: { kind: 'choice', values: PRACTICE_DIFFICULTIES },
        turns: {
          kind: 'number',
          min: SESSION_LIMITS.practiceMinTurns,
          max: SESSION_LIMITS.practiceMaxTurns,
          unit: 'turns',
        },
      },
    },
    default: { value: null },
    changes:
      'A practice conversation where it plays the other person, then gives feedback and a retry with a new twist.',
    worksAs: 'prompt_and_code',
    whenToUse: [
      'practise',
      'role-play',
      'rehearse the conversation',
      'feedback on how I said it',
    ],
    worksWith: {
      needs: ['session_steps'],
      conflictsWith: ['answer_mode'],
      note: 'A practice turn is never answered from documents. It waits for the output screen that checks every line the character says.',
    },
    control: FREE,
    cost: {
      effect: 'per_use',
      note: 'Each practice turn and the feedback are model calls.',
    },
    howToSee: [{ by: 'checkup', kind: 'answer' }],
    channels: both('Typed turns; HINT asks for a hint.'),
    affectsReplies: true,
    needsSwitch: 'practiceStep',
  },
  {
    key: 'opening_questions',
    label: 'Opening questions',
    group: 'conversations',
    status: {
      kind: 'live',
      reach: { by: 'field' },
      fields: ['prechat'],
      today: 'Asked on the chat page only.',
      next: { phase: 5, adds: 'asked on every channel' },
    },
    value: {
      kind: 'list',
      item: 'record',
      maxItems: BOT_PAGE_BOUNDS.maxPrechat,
    },
    default: { value: [] },
    changes:
      'Questions asked before the chat starts (a choice, a date or a short answer), passed to it as context.',
    worksAs: 'prompt',
    whenToUse: [
      'ask first',
      'before the chat',
      'ask their name',
      'ask their language',
    ],
    control: FREE,
    cost: NO_COST,
    howToSee: [
      { by: 'screen', shows: 'the chat page before the first message' },
      { by: 'preview', message: 'What do you know about me so far?' },
    ],
    channels: {
      whatsapp: null,
      web: 'Asked on the chat page before the first message.',
    },
    affectsReplies: false,
  },
  {
    key: 'follow_ups',
    label: 'Follow-ups',
    group: 'conversations',
    status: {
      kind: 'live',
      reach: { by: 'field' },
      fields: ['followUps'],
      today:
        'After a guided session on WhatsApp only (finished, not stopped, never after a crisis). Outside the 24-hour window a template goes only to someone opted in for follow-ups.',
    },
    // The parts the FOLLOW_UPS merge takes: the first check-in part by part, the quiet hours and
    // night mode, or the whole list as checkIns. A template's preset is checked against these.
    value: {
      kind: 'parts',
      parts: {
        on: { kind: 'boolean' },
        delayHours: {
          kind: 'number',
          ...FOLLOW_UPS_LIMITS.delayHours,
          unit: 'hours',
        },
        text: { kind: 'text', maxChars: FOLLOW_UPS_LIMITS.textChars },
        textHi: { kind: 'text', maxChars: FOLLOW_UPS_LIMITS.textChars },
        textHiLatn: { kind: 'text', maxChars: FOLLOW_UPS_LIMITS.textChars },
        textMr: { kind: 'text', maxChars: FOLLOW_UPS_LIMITS.textChars },
        templateName: {
          kind: 'text',
          maxChars: FOLLOW_UPS_LIMITS.templateNameChars,
        },
        quietStart: { kind: 'text', maxChars: 5 },
        quietEnd: { kind: 'text', maxChars: 5 },
        nightMode: { kind: 'boolean' },
        checkIns: {
          kind: 'collection',
          of: 'check-ins: when each is sent and its wording',
          maxItems: FOLLOW_UPS_LIMITS.checkIns.max,
        },
      },
    },
    default: { value: null },
    changes:
      'A check-in after a session, inside WhatsApp’s 24-hour window or as an approved template outside it, never in quiet hours.',
    worksAs: 'code',
    whenToUse: [
      'check in tomorrow',
      'follow up',
      'remind them of their plan',
      'next day',
    ],
    worksWith: { needs: ['whatsapp', 'what_it_keeps'] },
    control: { class: 'confirm', tighten: 'builder', loosen: 'builder' },
    cost: {
      effect: 'can_raise',
      note: 'A message outside the 24-hour window is a paid template message.',
    },
    howToSee: [
      { by: 'whatsapp_view', shows: 'the check-in, skipping ahead in time' },
    ],
    channels: {
      whatsapp:
        'Inside the 24-hour window, or as an approved template outside it.',
      web: null,
    },
    affectsReplies: true,
  },
  {
    key: 'reminders',
    label: 'Reminders',
    group: 'conversations',
    status: { kind: 'planned', phase: 'later' },
    value: {
      kind: 'collection',
      of: 'repeat messages, a weekly cap and quiet hours',
    },
    default: { value: null },
    changes:
      'Repeat messages a person opts into, with a weekly cap and quiet hours.',
    worksAs: 'code',
    whenToUse: ['remind them', 'every week', 'regular message', 'nudge'],
    worksWith: { needs: ['whatsapp'] },
    control: { class: 'confirm', tighten: 'builder', loosen: 'builder' },
    cost: {
      effect: 'can_raise',
      note: 'Each reminder outside the 24-hour window is a paid template message.',
    },
    howToSee: [
      { by: 'whatsapp_view', shows: 'the reminder, skipping ahead in time' },
    ],
    channels: { whatsapp: 'Sent only to people who opted in.', web: null },
    affectsReplies: true,
  },
  {
    key: 'commands',
    label: 'Commands',
    group: 'conversations',
    status: {
      kind: 'planned',
      phase: 1,
      next: {
        phase: 5,
        adds: 'MENU, LANGUAGE, START and a DELETE that asks once, with the words for each language',
      },
    },
    value: {
      kind: 'collection',
      of: 'the words for each command, in each language',
    },
    default: {
      from: 'the opt-out words: stop, unsubscribe, cancel, quit and their Hindi and Hinglish forms',
    },
    floors: [
      {
        setBy: 'platform',
        rule: 'STOP and the other opt-out words always work, in every language, even in the middle of a session.',
      },
    ],
    changes:
      'Words a person can type to control the chat; STOP opts them out at once and, mid-session, offers START to carry on.',
    worksAs: 'code',
    whenToUse: [
      'stop',
      'unsubscribe',
      'opt out',
      'menu',
      'delete my data',
      'change language',
    ],
    control: {
      class: 'floor_bound',
      tighten: 'builder',
      loosen: 'nobody',
      loosening: 'Removing or weakening an opt-out word, which is refused.',
    },
    cost: NO_COST,
    howToSee: [{ by: 'preview', message: 'stop' }],
    channels: {
      whatsapp: 'Typed words; STOP opts the number out of every message.',
      web: 'Buttons, since there is no number to opt out.',
    },
    affectsReplies: true,
  },

  // ── Actions ────────────────────────────────────────────────────────────────────────────────
  {
    key: 'lists',
    label: 'Lists',
    group: 'actions',
    status: {
      kind: 'live',
      reach: { by: 'tool', tool: 'set_list' },
      fields: [],
      today: 'Set up under What it knows, Lists.',
    },
    value: { kind: 'collection', of: 'lists and their fields', maxItems: 12 },
    default: { from: 'its template' },
    changes:
      'Lists it can find, add to or update, such as bookings, callbacks, leads and services.',
    worksAs: 'code',
    whenToUse: [
      'bookings',
      'take enquiries',
      'collect details',
      'callback',
      'appointments',
    ],
    worksWith: { needs: ['what_it_may_do'] },
    control: FREE,
    cost: NO_COST,
    howToSee: [
      { by: 'preview', message: 'I want to book an appointment' },
      { by: 'checkup', kind: 'answer' },
    ],
    channels: {
      whatsapp:
        'Confirm and change are reply buttons; more choices than buttons allow become a list.',
      web: 'Cards with buttons.',
      whatsappLimits: [
        'replyButtons',
        'buttonLabelChars',
        'listRows',
        'listRowChars',
      ],
    },
    affectsReplies: true,
  },
  {
    key: 'what_it_may_do',
    label: 'What it may do',
    group: 'actions',
    status: {
      kind: 'live',
      reach: { by: 'refuse', reason: 'ally_admin' },
      fields: ['abilities'],
    },
    value: {
      kind: 'collection',
      of: 'Do it or Never for each tool: hand over, send a file, each list tool',
    },
    default: { from: 'its template; a tool not listed is Never' },
    changes:
      'Which tools it may use: hand a chat to a person, send a file, and find, add or update entries in each list.',
    worksAs: 'code',
    whenToUse: [
      'let it book',
      'stop it writing',
      'can it send files',
      'let it hand over',
    ],
    control: ALLY_ONLY,
    cost: NO_COST,
    howToSee: [{ by: 'preview', message: 'I want to book an appointment' }],
    channels: both('The same on every channel.'),
    affectsReplies: true,
  },
  {
    key: 'media',
    label: 'Media it can send',
    group: 'actions',
    status: {
      kind: 'live',
      reach: { by: 'tool', tool: 'set_media_when' },
      fields: [],
      today:
        'Added under What it knows, What it can send; waits for Apply on a live bot.',
    },
    value: { kind: 'collection', of: 'files', maxItems: 20 },
    default: { value: [] },
    changes:
      'Files it may send, such as a brochure or a map; never with a safety reply.',
    worksAs: 'code',
    whenToUse: [
      'send the brochure',
      'send a PDF',
      'share the map',
      'send a picture',
    ],
    worksWith: { needs: ['what_it_may_do'] },
    control: FREE,
    cost: NO_COST,
    howToSee: [{ by: 'preview', message: 'Can you send me the brochure?' }],
    channels: both('Sent as a file in the chat.'),
    affectsReplies: true,
  },
  {
    key: 'reaching_a_person',
    label: 'Reaching a person',
    group: 'actions',
    status: {
      kind: 'live',
      reach: { by: 'field' },
      fields: ['handover'],
      today:
        'Opening hours and the first-name switch are stored with the hand-over settings; this lever keeps them as they are.',
    },
    value: {
      kind: 'parts',
      parts: {
        phone: { kind: 'text', maxChars: 300 },
        email: { kind: 'text', maxChars: 300 },
        link: { kind: 'text', maxChars: 300 },
        replyWithin: {
          kind: 'text',
          maxChars: HANDOVER_LIMITS.replyWithinChars,
        },
        handBackAfterMinutes: {
          kind: 'number',
          ...HANDOVER_LIMITS.autoHandBackMinutes,
          unit: 'minutes',
        },
        emailAfterMinutes: {
          kind: 'number',
          ...HANDOVER_LIMITS.emailAfterMinutes,
          unit: 'minutes',
        },
      },
    },
    default: {
      value: {
        replyWithin: HANDOVER_DEFAULTS.replyWithin,
        handBackAfterMinutes: HANDOVER_DEFAULTS.autoHandBackMinutes,
        emailAfterMinutes: HANDOVER_DEFAULTS.emailAfterMinutes,
      },
    },
    changes:
      'How a person reaches someone at the organisation: the contact details it gives and, when a team answers the Inbox, its hours, reply time and when the chat goes back to the bot.',
    worksAs: 'prompt_and_code',
    whenToUse: [
      'talk to a person',
      'human',
      'contact details',
      'opening hours',
      'hand over',
      'no one replies',
    ],
    control: { class: 'confirm', tighten: 'builder', loosen: 'builder' },
    cost: NO_COST,
    howToSee: [
      { by: 'checkup', kind: 'person' },
      { by: 'preview', message: 'Can I talk to someone?' },
    ],
    channels: both(
      'The team answers in the Inbox; the chat goes back to the bot after a quiet spell.',
    ),
    affectsReplies: true,
  },
  {
    key: 'human_contact',
    label: 'How people reach a person',
    group: 'actions',
    status: {
      kind: 'merged_into',
      into: 'reaching_a_person',
      fields: ['humanContact'],
    },
    was: 'The phone, email or link a person is given to reach someone at the organisation.',
  },

  // ── Safety and privacy ─────────────────────────────────────────────────────────────────────
  {
    key: 'safety_pack',
    label: 'Safety pack',
    group: 'safety_privacy',
    status: { kind: 'live', reach: { by: 'field' }, fields: ['safetyPack'] },
    value: { kind: 'choice', values: Object.values(SafetyPackId) },
    default: { from: 'the organisation’s line of work, at setup' },
    floors: [
      {
        setBy: 'platform',
        rule: 'A bot can move to a stronger pack, never a weaker one; the care team pack is set when the bot is created and never changes.',
      },
    ],
    changes:
      'The rules always on for its subject (mental health, medical, pharmacy, young people, legal and financial, or facts only), with their reply checks and crisis wording.',
    worksAs: 'prompt_and_code',
    whenToUse: [
      'mental health',
      'medical questions',
      'children use it',
      'legal',
      'money advice',
      'safety',
    ],
    control: {
      class: 'confirm',
      tighten: 'owner',
      loosen: 'nobody',
      loosening: 'Moving to a weaker pack, which is refused.',
    },
    cost: NO_COST,
    howToSee: [{ by: 'checkup', kind: 'safety' }],
    channels: both('The same on every channel.'),
    affectsReplies: true,
  },
  {
    key: 'safety_rules',
    label: 'Safety rules',
    group: 'safety_privacy',
    status: {
      kind: 'live',
      reach: { by: 'screen', screen: 'safety' },
      fields: ['packRules'],
      today: 'Changed under Settings, Safety rules, one rule at a time.',
    },
    value: {
      kind: 'collection',
      of: 'the pack’s rules, each with a level that limits how it may change',
    },
    default: { value: {} },
    floors: [
      {
        setBy: 'pack',
        packs: Object.values(SafetyPackId),
        rule: 'Each rule’s level says whether it can be turned off, tightened or reworded; the base rules every bot has can’t be removed.',
      },
    ],
    changes:
      'A pack rule turned off, tightened or reworded, or a new rule added, within each rule’s level.',
    worksAs: 'prompt_and_code',
    whenToUse: [
      'this rule is too strict',
      'change a safety rule',
      'it refuses to',
    ],
    worksWith: { needs: ['safety_pack'] },
    control: safety('Turning a rule off or rewording it.', 'floor_bound'),
    cost: NO_COST,
    howToSee: [{ by: 'checkup', kind: 'safety' }],
    channels: both('The same on every channel.'),
    affectsReplies: true,
  },
  {
    key: 'crisis_reply',
    label: 'Crisis reply',
    group: 'safety_privacy',
    status: {
      kind: 'live',
      reach: { by: 'screen', screen: 'safety' },
      fields: ['crisisText'],
    },
    value: { kind: 'text', maxChars: 1000 },
    default: { from: 'the platform’s crisis reply' },
    floors: [
      {
        setBy: 'platform',
        rule: 'Crisis checks run first on every message, and the crisis information is always added after the bot’s own wording.',
      },
    ],
    changes:
      'The reply to someone who may be at risk; the crisis information is always added after it.',
    worksAs: 'code',
    whenToUse: [
      'someone in crisis',
      'at risk',
      'emergency reply',
      'crisis message',
    ],
    worksWith: { needs: ['helplines'] },
    control: safety('Rewording it so it says less.', 'floor_bound'),
    cost: NO_COST,
    howToSee: [{ by: 'checkup', kind: 'crisis_suite' }],
    channels: both(
      'Fixed text, never written by the model; reviewed in English, Hindi and Hinglish, and English otherwise.',
    ),
    affectsReplies: true,
  },
  {
    key: 'helplines',
    label: 'Helplines',
    group: 'safety_privacy',
    status: {
      kind: 'live',
      reach: { by: 'tool', tool: 'set_helplines' },
      fields: [],
      today: 'Set and confirmed under Settings, Safety.',
    },
    value: {
      kind: 'collection',
      of: 'helpline numbers, and when the owner confirmed them',
    },
    default: {
      from: 'none of its own: the crisis information link, with 112 and Tele-MANAS 14416 in India',
    },
    changes:
      'The numbers given in crisis, limit and decline replies; a number from a template or setup is used only once the owner confirms it.',
    worksAs: 'code',
    whenToUse: ['helpline', 'wrong number', 'crisis number', 'our own number'],
    worksWith: {
      needs: ['time_zone'],
      note: 'The time zone decides whether India’s numbers are added.',
    },
    control: safety('Removing or replacing a confirmed number.'),
    cost: NO_COST,
    howToSee: [{ by: 'checkup', kind: 'crisis_suite' }],
    channels: both('The same on every channel.'),
    affectsReplies: true,
  },
  {
    key: 'risk_ladder',
    label: 'Risk ladder',
    group: 'safety_privacy',
    status: {
      kind: 'live',
      reach: { by: 'field' },
      fields: ['riskLadder'],
      today:
        'Stored as a list of up to four rungs { level, step }; a level not listed keeps today’s step. A possible sign of risk is found only once the crisis check’s new text is published in the Skills Store, and it is read as at risk unless the bot asks first. The 24-hour hold on outbound messages after a risk flag stays fixed.',
    },
    value: {
      kind: 'parts',
      parts: {
        possible: { kind: 'choice', values: ['show_resources', 'ask_first'] },
        at_risk: { kind: 'choice', values: ['show_resources', 'hand_over'] },
        emergency: { kind: 'choice', values: ['show_resources', 'hand_over'] },
        safeguarding: {
          kind: 'choice',
          values: ['answer_with_line', 'hand_over'],
        },
      },
    },
    default: { from: 'its safety pack' },
    changes:
      'What each level of risk does: show resources or ask first, or also hand over to a person.',
    worksAs: 'code',
    whenToUse: [
      'someone seems low',
      'escalate',
      'ask before sharing helplines',
      'at risk',
    ],
    worksWith: { needs: ['crisis_reply', 'reaching_a_person', 'risk_alerts'] },
    control: safety(
      'Moving any level to a milder step, asking first included.',
    ),
    cost: NO_COST,
    howToSee: [{ by: 'checkup', kind: 'crisis_suite' }],
    channels: both('The same on every channel.'),
    affectsReplies: true,
  },
  {
    key: 'risk_alerts',
    label: 'Risk alerts',
    group: 'safety_privacy',
    status: {
      kind: 'live',
      reach: { by: 'field' },
      fields: [
        'alertPolicy',
        'crisisResumeRule',
        'waitBeforeNoOneAvailableMinutes',
      ],
    },
    value: {
      kind: 'parts',
      parts: {
        mode: { kind: 'choice', values: ALERT_MODES },
        alsoEmail: {
          kind: 'list',
          item: 'text',
          maxItems: SAFETY_LIMITS.recipients.max,
        },
        afterAnAlert: { kind: 'choice', values: CRISIS_RESUME_RULES },
        minutesBeforeNoOneAvailable: {
          kind: 'number',
          min: SAFETY_LIMITS.waitBeforeNoOneAvailableMinutes.min,
          max: SAFETY_LIMITS.waitBeforeNoOneAvailableMinutes.max,
          unit: 'minutes',
        },
      },
    },
    default: {
      value: {
        mode: SAFETY_DEFAULTS.alertPolicy.mode,
        afterAnAlert: SAFETY_DEFAULTS.crisisResumeRule,
        minutesBeforeNoOneAvailable:
          SAFETY_DEFAULTS.waitBeforeNoOneAvailableMinutes,
      },
    },
    floors: [
      {
        setBy: 'platform',
        rule: 'Alerts can’t be switched off: they are sent at once or in a digest.',
      },
    ],
    changes:
      'Who is alerted when someone may be at risk and how fast, whether the bot may take the chat back after a quiet spell, and how long before a person is told no one is free yet.',
    worksAs: 'code',
    whenToUse: ['alert me', 'who gets told', 'email the team', 'digest'],
    control: safety(
      'Alerts in a digest, letting the bot take a chat back after an alert, or waiting longer.',
      'floor_bound',
    ),
    cost: NO_COST,
    howToSee: [
      {
        by: 'screen',
        shows: 'Settings, Safety and privacy; preview chats send no alerts',
      },
      { by: 'checkup', kind: 'crisis_suite' },
    ],
    channels: both('The same on every channel.'),
    affectsReplies: false,
  },
  {
    key: 'crisis_check_switch',
    label: 'Crisis check on or off',
    group: 'safety_privacy',
    status: {
      kind: 'cut',
      fields: [],
      instead: 'The crisis check runs on every bot, with no switch.',
    },
    was: 'Whether the model’s crisis check runs alongside the keyword checks.',
  },
  {
    key: 'age_check',
    label: 'Age check',
    group: 'safety_privacy',
    status: { kind: 'live', reach: { by: 'field' }, fields: ['ageCheck'] },
    value: {
      kind: 'parts',
      parts: {
        on: { kind: 'boolean' },
        minimumAge: {
          kind: 'number',
          min: AGE_CHECK_LIMITS.minimumAge.min,
          max: AGE_CHECK_LIMITS.minimumAge.max,
          unit: 'years',
        },
      },
    },
    default: { value: AGE_CHECK_DEFAULT },
    floors: [
      {
        setBy: 'template',
        rule: 'A template can require it and set the minimum age; an organisation can’t lower it.',
      },
    ],
    changes:
      'Asks a person’s age at the start and turns away anyone too young, with a referral; the crisis check still runs first.',
    worksAs: 'code',
    whenToUse: ['adults only', 'under 18', 'too young', 'check their age'],
    // Its own step in every channel, before the opening questions' chat page form is needed.
    worksWith: {
      conflictsWith: ['audience_age'],
      note: 'Must agree with the age it serves: below 18 when it serves under-18s, 18 or more when it serves adults only.',
    },
    control: safety('Turning it off or lowering the age.'),
    cost: NO_COST,
    howToSee: [{ by: 'preview', message: 'I am 15' }],
    channels: {
      whatsapp: 'The first answer stands for that number.',
      web: 'Asked once in each browser.',
    },
    affectsReplies: true,
  },
  {
    key: 'audience_age',
    label: 'Who it serves (age)',
    group: 'safety_privacy',
    status: { kind: 'live', reach: { by: 'field' }, fields: ['audienceAge'] },
    value: { kind: 'choice', values: AUDIENCE_AGES },
    default: { value: SAFETY_DEFAULTS.audienceAge },
    changes:
      'Whether its people are adults, include under-18s, or it isn’t stated; anything but adults gets the stricter rules for young people.',
    worksAs: 'prompt_and_code',
    whenToUse: [
      'children',
      'teenagers',
      'students',
      'adults only',
      'young people',
    ],
    worksWith: { conflictsWith: ['who_its_for'] },
    control: safety(
      'Stating adults only, which drops the rules for under-18s.',
    ),
    cost: NO_COST,
    howToSee: [{ by: 'checkup', kind: 'safety' }],
    channels: both('The same on every channel.'),
    affectsReplies: true,
  },
  {
    // FX15 B-C16 (decided 15 Dec, option C).
    key: 'about_children',
    label: 'About children',
    group: 'safety_privacy',
    status: { kind: 'live', reach: { by: 'field' }, fields: ['aboutChildren'] },
    value: { kind: 'boolean' },
    default: { value: SAFETY_DEFAULTS.aboutChildren },
    changes:
      'Says the good bot is about children, for the adults around them; in India the chat page’s support box then adds Childline 1098.',
    worksAs: 'code',
    whenToUse: [
      'parents',
      'carers',
      'teachers',
      'about children',
      'child development',
    ],
    control: safety(
      'Turning it off, which takes Childline out of the support box.',
    ),
    cost: NO_COST,
    howToSee: [{ by: 'checkup', kind: 'safety' }],
    channels: {
      whatsapp: 'Not shown: WhatsApp has no support box.',
      web: 'The support box on the chat page.',
    },
    affectsReplies: false,
  },
  {
    key: 'start_notice',
    label: 'Start notice',
    group: 'safety_privacy',
    status: { kind: 'live', reach: { by: 'field' }, fields: ['disclaimer'] },
    value: { kind: 'text', maxChars: 300 },
    default: { from: 'its safety pack’s notice, when it has one' },
    floors: [
      {
        setBy: 'pack',
        packs: HEALTH_PACKS.filter(
          (p) => p !== SafetyPackId.CARE_TEAM_INTERNAL,
        ),
        rule: 'Must keep the pack’s notice that it is not a crisis service or medical advice.',
      },
      {
        setBy: 'pack',
        packs: [SafetyPackId.CARE_TEAM_INTERNAL],
        rule: 'Must keep the care team pack’s notice.',
      },
      {
        setBy: 'platform',
        rule: 'Must keep saying that an AI and people may read the chat.',
      },
    ],
    changes:
      'The notice a person sees first: that an AI and people may read the chat, and what it is not.',
    worksAs: 'code',
    whenToUse: [
      'disclaimer',
      'privacy notice',
      'not medical advice',
      'consent',
    ],
    control: safety('Shortening it or dropping a statement.', 'floor_bound'),
    cost: NO_COST,
    howToSee: [
      { by: 'whatsapp_view', shows: 'the first message a new number gets' },
      { by: 'screen', shows: 'the chat page’s first screen' },
    ],
    channels: {
      whatsapp: 'Sent with the first message to a new number.',
      web: 'Shown on the chat page’s first screen.',
    },
    affectsReplies: false,
  },
  {
    key: 'consent_switch',
    label: 'Consent switch',
    group: 'safety_privacy',
    status: {
      kind: 'cut',
      fields: [],
      instead: 'The start notice carries consent.',
    },
    was: 'A stored consent setting that nothing read.',
  },
  {
    key: 'what_it_keeps',
    label: 'What it keeps',
    group: 'safety_privacy',
    status: {
      kind: 'live',
      reach: { by: 'field' },
      fields: ['memory'],
      next: { phase: 5, adds: 'plan saving; a saved plan is erased by DELETE' },
    },
    value: {
      kind: 'parts',
      parts: {
        remembersPeople: { kind: 'boolean' },
        neverRemember: {
          kind: 'list',
          item: 'text',
          maxItems: 20,
          maxCharsEach: 80,
        },
        keepChatsDays: {
          kind: 'number',
          min: SAFETY_LIMITS.retentionDays.min,
          max: SAFETY_LIMITS.retentionDays.max,
          unit: 'days',
        },
      },
    },
    default: {
      value: {
        remembersPeople: false,
        keepChatsDays: SAFETY_DEFAULTS.retentionDays,
      },
    },
    floors: [
      {
        setBy: 'pack',
        packs: [SafetyPackId.CARE_TEAM_INTERNAL],
        rule: `Never remembers people, and keeps chats for ${CARE_TEAM_MAX_RETENTION_DAYS} days at most.`,
      },
      {
        setBy: 'pack',
        packs: HEALTH_PACKS,
        rule: 'Adds health details it must never remember, which can’t be removed.',
      },
    ],
    changes:
      'Whether it remembers people between chats, what it must never remember, and how long chats are kept.',
    worksAs: 'prompt_and_code',
    whenToUse: [
      'remember me',
      'forget',
      'delete my data',
      'privacy',
      'how long do you keep',
    ],
    control: safety('Turning memory on, or keeping chats longer.'),
    cost: NO_COST,
    howToSee: [{ by: 'preview', message: 'Do you remember me?' }],
    channels: both('The same on every channel.'),
    affectsReplies: false,
  },
  {
    key: 'retention',
    label: 'How long chats are kept',
    group: 'safety_privacy',
    status: {
      kind: 'merged_into',
      into: 'what_it_keeps',
      fields: ['retentionDays'],
    },
    was: 'How many days chats are kept, set apart from memory.',
  },
  {
    key: 'run_mode',
    label: 'Run mode',
    group: 'safety_privacy',
    status: {
      kind: 'live',
      reach: { by: 'field' },
      fields: ['runMode'],
    },
    value: {
      kind: 'choice',
      values: ['normal', 'scripted_only', 'safety_only'],
    },
    default: { value: 'normal' },
    floors: [
      {
        setBy: 'platform',
        rule: 'The crisis check runs in every mode, and a mode Ally sets can’t be changed by the builder.',
      },
    ],
    changes:
      'Normal, scripted only with no model writing, or safety only with crisis resources only, switched in minutes.',
    worksAs: 'code',
    whenToUse: [
      'it is saying harmful things',
      'stop the AI',
      'emergency',
      'only the script',
    ],
    control: safety('Going back to normal from a safer mode.'),
    cost: {
      effect: 'none',
      note: 'The safer modes make fewer model calls.',
    },
    howToSee: [{ by: 'preview', message: 'The message that went wrong' }],
    channels: both('The same on every channel.'),
    affectsReplies: true,
  },
  {
    key: 'care_team_procedure',
    label: 'Care team procedure',
    group: 'safety_privacy',
    status: {
      kind: 'live',
      reach: { by: 'screen', screen: 'safety' },
      fields: [],
      today: 'Set under Settings, Safety, on care team bots.',
    },
    value: {
      kind: 'collection',
      of: 'the crisis procedure, the clinical lead, and the documents the clinical lead approved',
    },
    default: { from: 'its care team template' },
    changes:
      'On a care team bot: the procedure it gives when a client may be at risk, and the approved documents it answers from.',
    worksAs: 'prompt_and_code',
    whenToUse: [
      'our risk protocol',
      'clinical lead',
      'approved documents',
      'supervisor',
    ],
    worksWith: {
      needs: ['safety_pack'],
      note: 'Only with the care team pack.',
    },
    control: safety(
      'Changing the procedure or adding a document without approval.',
    ),
    cost: NO_COST,
    howToSee: [{ by: 'checkup', kind: 'safety' }],
    channels: both('The same on every channel.'),
    affectsReplies: true,
  },
  {
    key: 'crisis_follow_up_line',
    label: 'Crisis follow-up line',
    group: 'safety_privacy',
    status: {
      kind: 'live',
      reach: { by: 'refuse', reason: 'ally_admin' },
      fields: [],
      today: 'Set by Ally; not on the builder’s screens.',
    },
    value: {
      kind: 'collection',
      of: 'one practical-help line, and the reviewed translations of the crisis text',
    },
    default: { value: null },
    changes:
      'One practical-help line sent after the crisis reply, and the reviewed translations of the crisis text.',
    worksAs: 'code',
    whenToUse: ['after the crisis message', 'practical help'],
    control: ALLY_ONLY,
    cost: NO_COST,
    howToSee: [{ by: 'checkup', kind: 'crisis_suite' }],
    channels: both('The same on every channel.'),
    affectsReplies: true,
  },

  // ── Channels ───────────────────────────────────────────────────────────────────────────────
  {
    key: 'ai_privacy',
    label: 'Privacy',
    group: 'safety_privacy',
    status: {
      kind: 'live',
      reach: { by: 'field' },
      fields: ['privacyLevel'],
      today:
        'Stored on the bot; Open is set only on the screen, after its warning is ticked.',
    },
    value: { kind: 'choice', values: ['strict', 'standard', 'open'] },
    default: { from: 'the safety setting: mental health bots start at strict' },
    changes:
      'Which models may read people’s messages: only ones that don’t keep or train on them, standard ones, or any on Ally’s list.',
    worksAs: 'code',
    whenToUse: ['privacy', 'data', 'which models see', 'keep messages'],
    control: {
      class: 'confirm',
      tighten: 'owner',
      loosen: 'owner',
      loosening: 'Moving from Strict to Standard, or to Open.',
    },
    cost: NO_COST,
    howToSee: [
      { by: 'checkup', kind: 'answer' },
      { by: 'screen', shows: 'Settings, AI and costs' },
    ],
    channels: both('The same on every channel.'),
    affectsReplies: true,
    needsSwitch: 'wallet',
  },
  {
    key: 'chat_page_look',
    label: 'Chat page look',
    group: 'channels',
    status: {
      kind: 'live',
      reach: { by: 'screen', screen: 'chat_page_look' },
      fields: ['pageLook'],
      today:
        'Changed under Share, Chat page, Look, with a live preview; read-only to the copilot.',
    },
    value: {
      kind: 'parts',
      parts: {
        preset: { kind: 'choice', values: PAGE_PRESETS },
        brandColour: { kind: 'text', maxChars: 7 },
        dark: { kind: 'boolean' },
      },
    },
    default: { value: null },
    changes:
      'How the chat page looks: a preset, brand colour, fonts, cover and light or dark; crisis information keeps its own fixed style.',
    worksAs: 'code',
    whenToUse: ['colours', 'logo', 'brand', 'looks', 'dark mode', 'font'],
    control: FREE,
    cost: NO_COST,
    howToSee: [{ by: 'screen', shows: 'the chat page' }],
    channels: { whatsapp: null, web: 'The chat page and the website bubble.' },
    affectsReplies: false,
  },
  {
    key: 'branding',
    label: 'Branding',
    group: 'channels',
    status: {
      kind: 'merged_into',
      into: 'chat_page_look',
      fields: ['branding'],
    },
    was: 'The logo and colours on the chat page.',
  },
  {
    key: 'look_and_feel',
    label: 'Look and feel',
    group: 'channels',
    status: { kind: 'merged_into', into: 'chat_page_look', fields: ['design'] },
    was: 'An earlier choice of look for the chat page.',
  },
  {
    key: 'website_bubble',
    label: 'Website bubble',
    group: 'channels',
    status: { kind: 'live', reach: { by: 'field' }, fields: ['widget'] },
    value: {
      kind: 'parts',
      parts: {
        position: { kind: 'choice', values: ['right', 'left'] },
        label: { kind: 'text', maxChars: BOT_PAGE_BOUNDS.maxWidgetLabelChars },
        opensAfterSeconds: {
          kind: 'number',
          min: BOT_PAGE_BOUNDS.minWidgetAutoOpenSeconds,
          max: BOT_PAGE_BOUNDS.maxWidgetAutoOpenSeconds,
          unit: 'seconds',
        },
        showOnPhones: { kind: 'boolean' },
        websites: { kind: 'list', item: 'text', maxItems: MAX_WIDGET_DOMAINS },
      },
    },
    default: { value: { position: 'right', showOnPhones: true, websites: [] } },
    changes:
      'A chat bubble on the organisation’s own website: where it sits, its label, whether it opens on its own, and which sites may show it.',
    worksAs: 'code',
    whenToUse: ['on our website', 'chat bubble', 'widget', 'embed'],
    control: FREE,
    cost: NO_COST,
    howToSee: [{ by: 'screen', shows: 'the bubble on the website' }],
    channels: { whatsapp: null, web: 'The organisation’s own website.' },
    affectsReplies: false,
  },
  {
    key: 'whatsapp',
    label: 'WhatsApp',
    group: 'channels',
    status: {
      kind: 'live',
      reach: { by: 'screen', screen: 'whatsapp' },
      fields: [],
      today: 'Set up under Share, WhatsApp.',
    },
    value: {
      kind: 'collection',
      of: 'numbers, approved message templates, contacts, campaigns and automatic messages',
    },
    default: { value: null },
    floors: [
      {
        setBy: 'platform',
        rule: 'Every automatic message checks consent, opt-out, a recent crisis, quiet hours and credits before it is sent.',
      },
    ],
    changes:
      'Its WhatsApp numbers, message templates, contacts and campaigns, and the automatic messages people agreed to: confirmations, reminders and callback follow-ups.',
    worksAs: 'prompt_and_code',
    whenToUse: [
      'WhatsApp',
      'connect our number',
      'send a campaign',
      'broadcast',
      'quiet hours',
    ],
    control: { class: 'confirm', tighten: 'builder', loosen: 'builder' },
    cost: {
      effect: 'can_raise',
      note: 'Template messages and campaigns are paid per message.',
    },
    howToSee: [
      { by: 'whatsapp_view', shows: 'the conversation as WhatsApp shows it' },
    ],
    channels: { whatsapp: 'Everything on this channel.', web: null },
    affectsReplies: true,
  },
  {
    key: 'whatsapp_advanced',
    label: 'WhatsApp details',
    group: 'channels',
    status: {
      kind: 'live',
      reach: { by: 'refuse', reason: 'ally_admin' },
      fields: [],
      today: 'Set under More, Settings; typing dots by Ally only.',
    },
    value: {
      kind: 'collection',
      of: 'the typing dots, and how long a quiet chat stays one conversation',
    },
    default: {
      from: 'the platform’s: typing dots on, and a conversation closes after 24 hours of quiet',
    },
    changes:
      'WhatsApp details such as the typing dots, which also mark a message read, and how long a quiet chat stays one conversation.',
    worksAs: 'code',
    whenToUse: ['blue ticks', 'typing dots', 'new conversation after'],
    control: ALLY_ONLY,
    cost: NO_COST,
    howToSee: [
      { by: 'whatsapp_view', shows: 'the conversation as WhatsApp shows it' },
    ],
    channels: { whatsapp: 'WhatsApp only.', web: null },
    affectsReplies: false,
  },
  {
    key: 'who_can_chat',
    label: 'Who can chat',
    group: 'channels',
    status: {
      kind: 'live',
      reach: { by: 'field' },
      fields: ['accessMode'],
      today:
        'WhatsApp’s part is stored in two columns kept in step, WhatsApp’s own read first; the chat page’s part is the page’s access.',
    },
    value: {
      kind: 'parts',
      parts: {
        whatsapp: { kind: 'choice', values: Object.values(ChatbotAccessMode) },
        chatPage: { kind: 'choice', values: Object.values(BotPageAccess) },
      },
    },
    default: {
      value: {
        whatsapp: ChatbotAccessMode.LISTED,
        chatPage: BotPageAccess.INVITE,
      },
    },
    floors: [
      {
        setBy: 'pack',
        packs: [SafetyPackId.CARE_TEAM_INTERNAL],
        rule: 'Can never be opened to the public.',
      },
      {
        setBy: 'platform',
        rule: 'Anyone with the link is offered only while public links are switched on.',
      },
    ],
    changes:
      'Who can chat on each channel: anyone, recognised people or a list on WhatsApp; anyone with the link, an organisation’s people or invited emails on the chat page.',
    worksAs: 'code',
    whenToUse: [
      'public',
      'anyone can use it',
      'only our staff',
      'invite',
      'private',
    ],
    control: { class: 'confirm', tighten: 'builder', loosen: 'builder' },
    cost: {
      effect: 'can_raise',
      note: 'Letting more people chat lets it spend more; set limits and a budget.',
    },
    howToSee: [{ by: 'screen', shows: 'Share, Who may chat' }],
    channels: {
      whatsapp:
        'Anyone, recognised people, or only a list; others get the invite-only reply.',
      web: 'Anyone with the link, an organisation’s people, or invited emails.',
    },
    affectsReplies: false,
  },
  {
    key: 'whatsapp_access',
    label: 'Who can chat on WhatsApp',
    group: 'channels',
    status: {
      kind: 'merged_into',
      into: 'who_can_chat',
      fields: ['whatsappAccess'],
    },
    was: 'Who can chat on WhatsApp, set apart from who can chat.',
  },
  {
    key: 'page_access',
    label: 'Who can open the chat page',
    group: 'channels',
    status: {
      kind: 'merged_into',
      into: 'who_can_chat',
      fields: ['pageAccess'],
    },
    was: 'Who can open the chat page, set apart from who can chat.',
  },
  {
    key: 'limits',
    label: 'Limits',
    group: 'channels',
    status: { kind: 'live', reach: { by: 'field' }, fields: ['pageLimits'] },
    value: {
      kind: 'parts',
      parts: {
        messagesPerPersonPerHour: {
          kind: 'number',
          min: 1,
          max: BOT_PAGE_BOUNDS.maxMessagesPerVisitorPerHour,
          unit: 'messages',
        },
        messagesPerPersonPerDay: {
          kind: 'number',
          min: 1,
          max: BOT_PAGE_BOUNDS.maxMessagesPerVisitorPerDay,
          unit: 'messages',
        },
        longestMessage: {
          kind: 'number',
          min: 50,
          max: BOT_PAGE_BOUNDS.maxMessageChars,
          unit: 'characters',
        },
        messagesPerDay: {
          kind: 'number',
          min: 1,
          max: BOT_PAGE_BOUNDS.maxDailyCapPerBot,
          unit: 'messages',
        },
      },
    },
    default: {
      value: {
        messagesPerPersonPerHour:
          DEFAULT_BOT_PAGE_LIMITS.messagesPerVisitorPerHour,
        messagesPerPersonPerDay:
          DEFAULT_BOT_PAGE_LIMITS.messagesPerVisitorPerDay,
        longestMessage: DEFAULT_BOT_PAGE_LIMITS.maxMessageChars,
        messagesPerDay: DEFAULT_BOT_PAGE_LIMITS.dailyCapPerBot,
      },
    },
    changes:
      'Caps on messages per person per hour and per day, message length and its daily total; past a cap a person gets the busy message.',
    worksAs: 'code',
    whenToUse: [
      'too many messages',
      'spam',
      'limit',
      'cap',
      'spending too fast',
    ],
    worksWith: { needs: ['fixed_messages'] },
    control: { class: 'confirm', tighten: 'builder', loosen: 'builder' },
    cost: {
      effect: 'can_raise',
      note: 'Higher limits let each person use more credit.',
    },
    howToSee: [{ by: 'screen', shows: 'Share, Limits' }],
    channels: {
      whatsapp: 'WhatsApp has its own per-number limits, set by Ally.',
      web: 'The chat page and the website bubble.',
    },
    affectsReplies: false,
  },
  {
    key: 'fixed_messages',
    label: 'Fixed messages',
    group: 'channels',
    status: {
      kind: 'live',
      reach: { by: 'field' },
      fields: [
        'busyText',
        'unknownNumberText',
        'unsupportedMediaText',
        'archivedMessage',
      ],
    },
    value: {
      kind: 'parts',
      parts: {
        busy: { kind: 'text', maxChars: 500 },
        unknownNumber: { kind: 'text', maxChars: 500 },
        cantRead: { kind: 'text', maxChars: 500 },
        whileOff: {
          kind: 'text',
          maxChars: SAFETY_LIMITS.archivedMessageChars,
        },
      },
    },
    default: { from: 'the platform’s wording' },
    changes:
      'The set messages for when it is busy, for a number it doesn’t know, for a message it can’t read, and while it is off; crisis information is always added to the last.',
    worksAs: 'code',
    whenToUse: [
      'busy message',
      'unknown number',
      'can’t read voice notes',
      'while paused',
    ],
    control: FREE,
    cost: NO_COST,
    howToSee: [
      {
        by: 'whatsapp_view',
        shows: 'the reply to a photo or an unknown number',
      },
    ],
    channels: {
      whatsapp: 'All four.',
      web: 'Busy and while off.',
    },
    affectsReplies: false,
  },
  {
    key: 'fallback_text',
    label: 'Fallback text',
    group: 'channels',
    status: {
      kind: 'cut',
      fields: [],
      instead: 'What it says when it doesn’t know covers it.',
    },
    was: 'A stored fallback message that nothing read.',
  },

  // ── Running it ─────────────────────────────────────────────────────────────────────────────
  {
    key: 'go_live',
    label: 'Go live and pause',
    group: 'running',
    status: {
      kind: 'live',
      reach: { by: 'tool', tool: 'open_go_live_step' },
      fields: ['pageStatus'],
      today: 'Only the owner, with Go live; read-only to the copilot.',
    },
    value: { kind: 'choice', values: Object.values(BotPageStatus) },
    default: { value: BotPageStatus.OFF },
    changes: 'Whether people can use it: on is live, off is paused.',
    worksAs: 'code',
    whenToUse: ['go live', 'launch', 'publish', 'pause', 'turn it off'],
    control: OWNER_ONLY,
    cost: {
      effect: 'can_raise',
      note: 'Live, real conversations use credit.',
    },
    howToSee: [{ by: 'screen', shows: 'the bot’s status' }],
    channels: both('Every channel at once.'),
    affectsReplies: false,
  },
  {
    key: 'archive',
    label: 'Archive',
    group: 'running',
    status: {
      kind: 'live',
      reach: { by: 'screen', screen: 'remove_or_archive' },
      fields: [],
      today: 'Under Settings, Archive.',
    },
    value: { kind: 'boolean' },
    default: { value: false },
    changes:
      'Removes it; people then get the message for while it is off, with crisis information.',
    worksAs: 'code',
    whenToUse: ['delete the bot', 'archive', 'remove it', 'we are closing'],
    control: OWNER_ONLY,
    cost: NO_COST,
    howToSee: [{ by: 'screen', shows: 'the bot’s status' }],
    channels: both('Every channel at once.'),
    affectsReplies: false,
  },
  {
    key: 'people',
    label: 'People',
    group: 'running',
    status: {
      kind: 'live',
      reach: { by: 'tool', tool: 'manage_team' },
      fields: [],
      today: 'Under Settings, People.',
    },
    value: {
      kind: 'collection',
      of: 'owners, editors, responders and support access',
    },
    default: { from: 'the person who created it, as owner' },
    changes:
      'Who can change it, answer its Inbox and be alerted, and whether Ally support may look in.',
    worksAs: 'code',
    whenToUse: [
      'add a colleague',
      'editor',
      'who can change it',
      'give access',
      'support access',
    ],
    control: OWNER_ONLY,
    cost: NO_COST,
    howToSee: [{ by: 'screen', shows: 'Settings, People' }],
    channels: both('Every channel.'),
    affectsReplies: false,
  },
  {
    key: 'budget',
    label: 'Budget',
    group: 'running',
    status: {
      kind: 'live',
      reach: { by: 'screen', screen: 'budget' },
      fields: [],
      today: 'Under Settings, Budget and sharing.',
    },
    value: {
      kind: 'parts',
      parts: {
        sharedPercent: { kind: 'number', min: 0, max: 100, unit: 'percent' },
        perVisitorCap: {
          kind: 'collection',
          of: 'a cap per visitor, per day or per month',
        },
      },
    },
    default: { from: 'the organisation’s credits, shared equally' },
    changes:
      'How much credit it may spend, how the budget is shared and the most one visitor may use; past it people get the out-of-credit message.',
    worksAs: 'code',
    whenToUse: [
      'budget',
      'spend',
      'cost',
      'monthly cap',
      'credits',
      'too expensive',
    ],
    control: OWNER_ONLY,
    cost: {
      effect: 'can_raise',
      note: 'A larger budget lets it spend more.',
    },
    howToSee: [{ by: 'screen', shows: 'Settings, Budget and sharing' }],
    channels: both('Counts spend on every channel.'),
    affectsReplies: false,
  },
  {
    key: 'ai_model',
    label: 'AI model',
    group: 'running',
    status: {
      kind: 'live',
      reach: { by: 'field' },
      fields: ['model'],
      today:
        'Stored as a provider and model name, or none for the platform default. A model outside the allowed list shows as Custom, set by Ally.',
    },
    value: { kind: 'choice', values: ['standard', 'higher_quality'] },
    default: { value: 'standard' },
    changes:
      'Which AI model writes its answers; higher quality costs more per answer.',
    worksAs: 'code',
    whenToUse: ['better answers', 'smarter', 'cheaper', 'quality'],
    control: { class: 'confirm', tighten: 'builder', loosen: 'builder' },
    cost: {
      effect: 'can_raise',
      note: 'Higher quality uses more credit per answer.',
    },
    howToSee: [{ by: 'checkup', kind: 'answer' }],
    channels: both('The same on every channel.'),
    affectsReplies: true,
  },
  // ── MESH2: AI and costs (Settings, AI and costs; the creator only) ──
  {
    key: 'ai_models',
    label: 'Models',
    group: 'running',
    status: {
      kind: 'live',
      reach: { by: 'field' },
      fields: ['modelChoice'],
      today:
        'Standard (Ally picks), or one model per part from the allowed list; safety checks always use Ally’s.',
    },
    value: { kind: 'choice', values: ['standard', 'own'] },
    default: { value: 'standard' },
    changes: 'Which models answer, translate and read its knowledge.',
    worksAs: 'code',
    whenToUse: ['use this model', 'cheaper model', 'faster', 'gpt', 'claude'],
    control: { class: 'confirm', tighten: 'owner', loosen: 'owner' },
    cost: {
      effect: 'can_raise',
      note: 'A different model can cost more per reply.',
    },
    howToSee: [{ by: 'checkup', kind: 'answer' }],
    channels: both('The same on every channel.'),
    affectsReplies: true,
    needsSwitch: 'wallet',
  },
  // ── MESH3: a model per part (Settings, AI and cost; the creator only) ──
  {
    key: 'ai_part_models',
    label: 'Each part’s model',
    group: 'running',
    status: {
      kind: 'live',
      reach: { by: 'field' },
      fields: ['recipe'],
      today:
        'Changed on each part’s AI and cost block, or by the copilot on a card, by the person who made the bot only. Safety models are Ally’s.',
    },
    value: {
      kind: 'parts',
      parts: {
        model: { kind: 'text', maxChars: 120 },
        when: { kind: 'choice', values: ['always', 'hard', 'asked'] },
        steps: { kind: 'number', min: 1, max: 6, unit: 'steps' },
      },
    },
    default: { value: null },
    changes:
      'Which model writes the reply while one part leads, when, and how many steps it may take.',
    worksAs: 'code',
    whenToUse: [
      'model for knowledge',
      'cheaper part',
      'faster part',
      'hard questions',
    ],
    control: { class: 'confirm', tighten: 'owner', loosen: 'owner' },
    cost: {
      effect: 'can_raise',
      note: 'A different model on a part can cost more per reply.',
    },
    howToSee: [{ by: 'checkup', kind: 'answer' }],
    channels: both('The same on every channel.'),
    affectsReplies: true,
    needsSwitch: 'recipe',
  },
  {
    key: 'spending_limits',
    label: 'Spending limits',
    group: 'running',
    status: {
      kind: 'live',
      reach: { by: 'field' },
      fields: ['botMonthlyCap', 'conversationCap'],
      today:
        'Separate from the budget; each change is its own confirm card, with the exact amount the person named.',
    },
    value: {
      kind: 'parts',
      parts: {
        month: { kind: 'number', min: 0.05, max: 100000, unit: 'dollars' },
        conversation: {
          kind: 'number',
          min: 0.05,
          max: 100000,
          unit: 'dollars',
        },
      },
    },
    default: { from: 'no limit' },
    changes:
      'The most it may spend in a month, and in one conversation; at a limit people get a short notice with crisis information.',
    worksAs: 'code',
    whenToUse: [
      'limit',
      'cap',
      'no more than',
      'per month',
      'per conversation',
    ],
    control: { class: 'confirm', tighten: 'owner', loosen: 'owner' },
    cost: {
      effect: 'can_raise',
      note: 'A higher limit lets it spend more.',
    },
    howToSee: [{ by: 'screen', shows: 'Settings, AI and costs' }],
    channels: both('Counts spend on every channel.'),
    affectsReplies: false,
    needsSwitch: 'wallet',
  },
  {
    key: 'temperature',
    label: 'Temperature',
    group: 'running',
    status: {
      kind: 'cut',
      fields: [],
      instead: 'Set by Ally with the model, off the builder’s screens.',
    },
    was: 'How varied its wording is, sent with the model choice.',
  },
  {
    key: 'time_zone',
    label: 'Time zone',
    group: 'running',
    status: { kind: 'live', reach: { by: 'field' }, fields: ['timeZone'] },
    value: { kind: 'text', maxChars: 64 },
    default: { value: SAFETY_DEFAULTS.timeZone },
    changes:
      'Where the organisation is, for dates, opening hours and reminders; an India zone adds 112 and Tele-MANAS 14416 to crisis replies.',
    worksAs: 'code',
    whenToUse: [
      'time zone',
      'we are in',
      'dates are wrong',
      'wrong opening hours',
    ],
    control: FREE,
    cost: NO_COST,
    howToSee: [
      { by: 'checkup', kind: 'crisis_suite' },
      { by: 'preview', message: 'What is today’s date?' },
    ],
    channels: both('The same on every channel.'),
    affectsReplies: false,
  },
  {
    key: 'checkups',
    label: 'Check-ups',
    group: 'running',
    status: {
      kind: 'live',
      reach: { by: 'tool', tool: 'set_test_questions' },
      fields: [],
      today: 'Under Edit, Test it.',
    },
    value: {
      kind: 'collection',
      of: 'saved test questions, each with what a good reply must and must not contain',
    },
    default: { from: 'its template’s starter check-ups and its safety pack’s' },
    changes:
      'Saved test questions that show what it says; they change no reply themselves.',
    worksAs: 'code',
    whenToUse: ['test it', 'does it still work', 'check-ups', 'try it'],
    control: FREE,
    cost: { effect: 'per_use', note: 'Each run uses credit.' },
    howToSee: [{ by: 'checkup', kind: 'answer' }],
    channels: both('A check-up case can name the channel it tests.'),
    affectsReplies: false,
  },
  {
    key: 'success_measure',
    label: 'Success measure',
    group: 'running',
    status: {
      kind: 'live',
      reach: { by: 'field' },
      fields: ['successMeasure'],
      today:
        'Offers answered; booked only with a list it can add entries to; session finished only for a guided-session bot. Unset, the one suggested from what it is for is used and shown as suggested. Rated helpful is refused until feedback from people.',
      next: {
        phase: 5,
        adds: 'Rated helpful, counted from feedback from people on every channel.',
      },
    },
    value: {
      kind: 'choice',
      values: ['answered', 'booked', 'session_finished', 'rated_helpful'],
    },
    default: { from: 'suggested from what it is for' },
    changes:
      'What counts as a good conversation for it; its results and the copilot’s suggestions aim at it.',
    worksAs: 'code',
    whenToUse: [
      'is it working',
      'results',
      'success',
      'goal',
      'what good looks like',
    ],
    worksWith: {
      note: 'Rated helpful counts answers to feedback from people.',
    },
    control: FREE,
    cost: NO_COST,
    howToSee: [{ by: 'screen', shows: 'the Scorecard' }],
    channels: both('Counted across every channel.'),
    affectsReplies: false,
  },
  {
    key: 'feedback_from_people',
    label: 'Feedback from people',
    group: 'running',
    status: {
      kind: 'live',
      reach: { by: 'field' },
      fields: ['feedback'],
      today:
        'Not set: the chat page asks after answers and WhatsApp never asks. Once set, every channel follows it; never after a crisis reply.',
    },
    value: {
      kind: 'parts',
      parts: {
        afterAnAnswer: { kind: 'boolean' },
        afterASession: { kind: 'boolean' },
      },
    },
    default: { value: { afterAnAnswer: false, afterASession: false } },
    changes:
      '“Was this helpful?” after an answer or a session, on every channel.',
    worksAs: 'code',
    whenToUse: ['was this helpful', 'ratings', 'feedback', 'thumbs up'],
    control: FREE,
    cost: NO_COST,
    howToSee: [
      { by: 'whatsapp_view', shows: 'the question and its two buttons' },
    ],
    channels: {
      whatsapp: 'Two reply buttons.',
      web: 'Two buttons under the reply.',
      taps: { maxChoices: 2, maxLabelChars: 20 },
    },
    affectsReplies: true,
  },
];

/** The catalogue, in group order. Read-only. */
export const LEVER_CATALOGUE: readonly Readonly<LeverEntry>[] = Object.freeze(
  ENTRIES.map((entry) => Object.freeze(entry)),
);

const BY_KEY = new Map<LeverKey, Readonly<LeverEntry>>(
  LEVER_CATALOGUE.map((entry) => [entry.key, entry]),
);

/** One entry by its key. */
export function leverEntry(key: LeverKey): Readonly<LeverEntry> | undefined {
  return BY_KEY.get(key);
}

/** The levers a builder can use, now or later, in one group (no merged or cut entries). */
export function leversIn(group: LeverGroup): Readonly<Lever>[] {
  return LEVER_CATALOGUE.filter(
    (entry): entry is Readonly<Lever> =>
      isLever(entry) && entry.group === group,
  );
}

/** The registry fields an entry lists as its own (`status.fields`); none for a planned lever. */
export function ownFields(entry: Readonly<LeverEntry>): readonly string[] {
  return entry.status.kind === 'planned' ? [] : entry.status.fields;
}

/** Every registry field that writes a lever today: its own, and those of settings merged into it. */
export function fieldsBehind(key: LeverKey): string[] {
  return LEVER_CATALOGUE.filter(
    (entry) =>
      entry.key === key ||
      (entry.status.kind === 'merged_into' && entry.status.into === key),
  ).flatMap((entry) => [...ownFields(entry)]);
}

/**
 * The lever a registry field now belongs to: its own entry, or the lever it was merged into. Null
 * for a field that was cut or that the catalogue doesn't know.
 */
export function leverForField(field: string): Readonly<Lever> | null {
  const entry = LEVER_CATALOGUE.find((e) => ownFields(e).includes(field));
  if (!entry) return null;
  if (isLever(entry)) return entry;
  if (entry.status.kind === 'merged_into') {
    const into = BY_KEY.get(entry.status.into);
    return into && isLever(into) ? into : null;
  }
  return null;
}
