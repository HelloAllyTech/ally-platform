import {
  ChatbotAccessMode,
  ChatbotAnswerMode,
} from '../../chatbot/enum/chatbot.enum';
import { BOT_DRAFT_TONES } from '../../bot-draft/enum/bot-draft.enum';
import { STAGED_FIELDS } from '../../bot-draft/working-copy/staged-fields';
import { AUDIENCE_AGES } from '../../chatbot/safety/safety-settings';
import {
  addsATemplate,
  FOLLOW_UPS_COST_NOTE,
} from '../../chatbot/follow-ups/follow-ups';
import { BuilderFeatures, builderFeatures } from './capability-guide';

/**
 * The config registry (assistant book plan, P4): every field of an assistant's configuration, in
 * one table, with what the copilot and the unified History need to know about it.
 *
 * Each field names where it is stored and is written THROUGH that place's existing service
 * (`ConfigRegistryService.write`), never around it, so role checks, validation, the safety lock
 * and the working copy's staging still apply:
 * - `working_copy`: the draft's config (`WorkingCopyService.editField`). On a live assistant the
 *   staged ones wait for Apply (G4); before go-live they apply at once.
 * - `home`: the assistant home's fields (`AssistantHomeService.saveField`), which write the live
 *   row and its page.
 * - `chatbot`: columns on the chatbot (`ChatbotService.update`).
 * - `settings`: keys of the chatbot's settings override (`ChatbotSettingsService`).
 * - `pack`: the safety pack (`AssistantHomeService.changePack`).
 *
 * The inverse of a write is a write of the value it replaced, through the same service, at the
 * version the write left.
 */

export type ConfigSource =
  | 'working_copy'
  | 'home'
  | 'chatbot'
  | 'settings'
  | 'pack'
  // MESH2: a bot's AI and costs (privacy, models, its limits), through `BotWalletFieldsService`.
  | 'wallet';

export type ConfigGroup =
  | 'personality'
  | 'answering'
  | 'knowledge'
  | 'safety'
  | 'channels'
  | 'settings';

/** Who may change it: anyone with the build capability (Owner, Editor), or Authors only. */
export type ConfigRole = 'build' | 'author';

export interface ConfigFieldDef {
  name: string;
  /** As a person names it, in the History and the copilot's replies. */
  label: string;
  group: ConfigGroup;
  source: ConfigSource;
  /** The field's key in its source. */
  key: string;
  role: ConfigRole;
  /**
   * Never applied by the copilot on its own: it puts a confirm card in front of the person, and
   * their click applies it (C6: safety, access, deletes).
   */
  confirm: boolean;
  /**
   * Shapes answers but has no staged copy, so on a live assistant it cannot wait for Apply: the
   * copilot asks for a confirm instead (see "contradictions" in the P4 report).
   */
  confirmWhenLive?: boolean;
  /** Read-only to the copilot, with the reason it gives. */
  readOnly?: string;
  /** FIX-14DEC 6: read-only because only Ally changes it; the owner's form doesn't show it. */
  allyOnly?: boolean;
  /**
   * Good Bots phase 2: it changes only what the bot's own team sees (its Scorecard), never what
   * people chatting get, so on a live bot it applies at once instead of waiting for Apply.
   */
  reachesNoOne?: boolean;
  /**
   * OX1 D6: a person may change it by hand, but the copilot never writes it (not even behind a
   * confirm card); it says why and points to the screen.
   */
  copilotNever?: string;
  /**
   * MESH2: it reaches money (a spending limit). Never on a batch card: each change is its own
   * confirm card, and the copilot only proposes the exact amount the person named.
   */
  ownCard?: boolean;
  /** Raising it raises cost: the copilot shows a cost note and the History keeps it. */
  costRaising?: boolean;
  /**
   * Good Bots phase 5: an emergency switch (Run mode). On a live bot it never waits for Apply, so
   * a safer mode reaches people in minutes; making it less safe still needs a confirm.
   */
  emergency?: boolean;
  /** Good Bots phase 5: a change that loosens safety needs a person's confirm, every time. */
  confirmToLoosen?: boolean;
  /**
   * Good Bots phase 5: a safety check people get as soon as it is saved (the age check). On a live
   * bot it never waits for Apply, so turning it on or making it stricter protects people at once;
   * making it less strict still needs a confirm (`confirmToLoosen`) and an owner.
   */
  liveSafety?: boolean;
  /** A change can be tried in the test pane ("Try it", C5). */
  affectsAnswers: boolean;
  /** For the model: the values it may set, in a few words. */
  hint?: string;
  /**
   * SS1: offered only while this platform feature is switched on. Off, the field is not in the
   * form, the copilot's tools or the snapshot, and a write to it is refused.
   */
  needs?: keyof BuilderFeatures;
  /**
   * MESH3-FX C: no longer offered while this feature is on, because the feature's field is then
   * the one home of the value (MESH2 `modelChoice` → MESH3 `recipe` parts).
   */
  supersededBy?: keyof BuilderFeatures;
  /**
   * Good Bots phase 1: no longer a setting of its own. `into`: now a part of the lever written
   * through that field (`config/lever-merges.ts`); `cut`: removed, with what covers it. Not in the
   * snapshot, the copilot's tools or the form, and a fresh write to it is refused; its History rows
   * still Undo and Restore, and a change already waiting on it still applies, as itself.
   */
  retired?: { into: string } | { cut: string };
  /**
   * Its value is a secret (a key, a token, a password): the History and the copilot never show
   * it, only that it changed (`history/change-sentence.ts`). A part of a value whose key names a
   * secret (`apiKey`, `accessToken` …) is hidden the same way without this mark.
   */
  secret?: boolean;
}

const wc = (
  name: string,
  label: string,
  group: ConfigGroup,
  extra: Partial<ConfigFieldDef> = {},
): ConfigFieldDef => ({
  name,
  label,
  group,
  source: 'working_copy',
  key: name,
  role: 'build',
  confirm: false,
  affectsAnswers: false,
  ...extra,
});

const home = (
  name: string,
  label: string,
  group: ConfigGroup,
  extra: Partial<ConfigFieldDef> = {},
): ConfigFieldDef => ({
  name,
  label,
  group,
  source: 'home',
  key: name,
  role: 'build',
  confirm: false,
  affectsAnswers: false,
  ...extra,
});

const setting = (
  name: string,
  label: string,
  group: ConfigGroup,
  extra: Partial<ConfigFieldDef> = {},
): ConfigFieldDef => ({
  name,
  label,
  group,
  source: 'settings',
  key: name,
  role: 'build',
  confirm: false,
  affectsAnswers: false,
  ...extra,
});

export const CONFIG_FIELDS: ConfigFieldDef[] = [
  // ── personality (working copy) ──
  wc('name', 'Name', 'personality'),
  wc('assistantName', 'Name it uses in chat', 'personality', {
    affectsAnswers: true,
    retired: { into: 'name' },
  }),
  wc('introduction', 'Greeting', 'personality', { affectsAnswers: true }),
  // Only these four are accepted on save, so the hint lists them: the copilot offers just these,
  // and the workspace form shows a dropdown for any hint written as `a | b | c`.
  // Good Bots phase 1: the lever "How it sounds", with the voice of its fixed messages.
  wc('tone', 'How it sounds', 'personality', {
    affectsAnswers: true,
    hint: BOT_DRAFT_TONES.join(' | '),
  }),
  wc('instructions', 'Instructions', 'answering', {
    affectsAnswers: true,
    hint: 'plain text; checked for safety on save',
  }),
  wc('languages', 'Languages', 'answering', {
    affectsAnswers: true,
    hint: 'array of language codes, e.g. ["en","hi","hi-Latn"] (hi-Latn is Hinglish)',
  }),
  wc('suggestedQuestions', 'Suggested questions', 'personality', {
    hint: 'array of short questions',
  }),
  wc('declineText', 'What it says when it cannot answer', 'answering', {
    affectsAnswers: true,
    retired: { into: 'noAnswerMode' },
  }),
  wc('extraNever', 'Your own rules', 'safety', {
    affectsAnswers: true,
    hint: 'array of short "never" rules',
  }),
  // GR1: changed only on Settings → Safety rules, one change at a time against each rule's level.
  wc('packRules', 'Safety rules', 'safety', {
    affectsAnswers: true,
    readOnly:
      'Safety rules are changed on Settings → Safety rules, where each change is checked.',
  }),
  wc('ownerNotes', 'Notes it knows', 'knowledge', { affectsAnswers: true }),
  // OX1 §3: answers sent word for word. The copilot changes them one at a time through
  // set_exact_answer (each a change card); change_setting never offers this field.
  wc('exactAnswers', 'Exact answers', 'knowledge', { affectsAnswers: true }),
  // Good Bots phase 1: cut. Nothing in the answer prompt read it; only the copilot did.
  wc('topics', 'Topics', 'answering', {
    retired: {
      cut: 'The copilot reads the titles of its documents instead, which its answers already use.',
    },
  }),
  wc('purpose', 'What it is for', 'personality', { affectsAnswers: true }),
  wc('purposeNote', 'What it is for, in your words', 'personality', {
    affectsAnswers: true,
  }),
  // Book plan D1 (P5): who it serves, in the author's words; an interview essential.
  wc('audience', 'Who it serves', 'personality', {
    affectsAnswers: true,
    hint: 'a few words, e.g. "volunteers on the night shift"',
  }),
  wc('prechat', 'Questions before the chat', 'channels'),
  wc('branding', 'Branding', 'channels', { retired: { into: 'pageLook' } }),
  // CP1: changed on Share → Chat page → Look, with its live preview; never by the copilot.
  wc('pageLook', 'Chat page look', 'channels', {
    readOnly: 'The chat page look is changed on Share → Chat page → Look.',
  }),
  wc('design', 'Look and feel', 'channels', { retired: { into: 'pageLook' } }),
  // MESH3: a model per part, set by the bot's creator on each part's AI and cost block or through
  // the copilot's card (the registry checks the creator and the models). Safety models are Ally's,
  // never here.
  wc('recipe', 'AI and cost of each part', 'settings', {
    affectsAnswers: true,
    costRaising: true,
    needs: 'recipe',
    // FX17 F3 (T16-1): a patch, never the whole value; parts and keys not named stay as they are.
    hint: 'only what changes: { parts: { "<part>": { model?, when?: always | hard | asked, steps?: 1-6 } | null }, bot?: { time_s? }, helpers?: ["<helper id from the shelf>", ...] | null (the whole helpers list) }; name only the parts and keys that were asked about; null puts a key or a part back to the bot\'s default; parts are knowledge, bot, tables:<key>, procedures:session, memory, settings:translation; never safety',
  }),

  // ── home fields (live row and page) ──
  home('disclaimer', 'Start notice', 'safety', { confirm: true }),
  home('crisisText', 'Reply to someone who may be at risk', 'safety', {
    confirm: true,
    affectsAnswers: true,
    copilotNever:
      "I don't write the reply to someone who may be at risk. You can change it yourself in Safety.",
  }),
  home('humanContact', 'How people reach a person', 'safety', {
    confirm: true,
    retired: { into: 'handover' },
  }),
  home('avoidTopics', 'Topics to avoid', 'safety', {
    affectsAnswers: true,
    hint: 'array of short topics',
  }),
  home('archivedMessage', 'Message after it is removed', 'channels'),
  home('whatsappAccess', 'Who can chat on WhatsApp', 'channels', {
    confirm: true,
    retired: { into: 'accessMode' },
  }),
  home('pageLimits', 'Chat page limits', 'channels', { costRaising: true }),
  home('language', 'Main language', 'answering', {
    affectsAnswers: true,
    retired: { into: 'languages' },
  }),
  home('pageStatus', 'Chat page on or off', 'channels', {
    readOnly:
      'Turning the page on makes the good bot live. Only you can do that, with Go live.',
  }),
  home('pageAccess', 'Who can open the chat page', 'channels', {
    confirm: true,
    retired: { into: 'accessMode' },
  }),
  // Good Bots phase 1: the lever "Reaching a person", with how people reach someone.
  home('handover', 'Reaching a person', 'channels', { affectsAnswers: true }),
  home('timeZone', 'Time zone', 'settings'),
  // Good Bots phase 1: the lever "What it keeps", with how long chats are kept.
  home('memory', 'What it keeps', 'settings', { confirm: true }),
  home('widget', 'Website chat bubble', 'channels'),
  home('busyText', 'Message when busy', 'channels'),
  home('unknownNumberText', 'Message to unknown numbers', 'channels'),
  home('unsupportedMediaText', 'Message for unsupported media', 'channels'),

  // ── chatbot columns ──
  {
    name: 'model',
    label: 'AI model',
    group: 'settings',
    source: 'chatbot',
    key: 'model',
    role: 'build',
    confirm: false,
    confirmWhenLive: true,
    costRaising: true,
    affectsAnswers: true,
    // The stored part. Good Bots phase 1: the lever is a tier (`lever-merges.ts`).
    hint: '{ provider, model } or null for the platform default',
  },
  {
    name: 'answerMode',
    label: 'How it answers',
    group: 'answering',
    source: 'chatbot',
    key: 'answerMode',
    role: 'build',
    confirm: false,
    confirmWhenLive: true,
    affectsAnswers: true,
    hint: Object.values(ChatbotAnswerMode).join(' | '),
  },
  {
    // Good Bots phase 1: the lever "Who can chat", per channel: WhatsApp's, and the chat page's.
    name: 'accessMode',
    label: 'Who can chat',
    group: 'channels',
    source: 'chatbot',
    key: 'accessMode',
    role: 'build',
    confirm: true,
    affectsAnswers: false,
    hint: Object.values(ChatbotAccessMode).join(' | '),
  },
  {
    name: 'knowledgeSource',
    label: 'Where its knowledge comes from',
    group: 'knowledge',
    source: 'chatbot',
    key: 'knowledgeSource',
    role: 'build',
    confirm: false,
    affectsAnswers: true,
    readOnly: 'Only Ally can change where knowledge comes from.',
    allyOnly: true,
  },

  // ── settings override ──
  // Good Bots phase 1: the lever is a preset (`lever-merges.ts`); these numbers are its stored part.
  setting('retrieval', 'How much it reads', 'answering', {
    confirmWhenLive: true,
    costRaising: true,
    affectsAnswers: true,
    hint: '{ topK, maxPassages, minSimilarity, declineSimilarity }',
  }),
  // Good Bots phase 1: the lever "When it doesn't know", with the words it uses.
  setting('noAnswerMode', 'When it doesn’t know', 'answering', {
    confirmWhenLive: true,
    affectsAnswers: true,
  }),
  // OX1 D6: loosening any of these five (adults only, keeping chats longer, digesting alerts, letting
  // a flagged chat resume, waiting longer) is Authors only; `ConfigRegistryService.write` refuses it
  // for an Editor with the same rule as the settings route (`changesAdminOnlySetting`).
  // Good Bots phase 5: normal, scripted only or safety only (`chatbot/run-mode/run-mode.ts`).
  setting('runMode', 'Run mode', 'safety', {
    affectsAnswers: true,
    emergency: true,
    confirmToLoosen: true,
  }),
  // Good Bots phase 5: what each level of risk does (`chatbot/risk-ladder/risk-ladder.ts`). A safety
  // switch like Run mode: on a live bot it never waits for Apply, so a stronger step reaches people
  // at once; moving any level to a milder step asks a person to confirm, and never goes below the
  // safety pack's floor (`assertRiskLadderFloor`).
  setting('riskLadder', 'Risk ladder', 'safety', {
    affectsAnswers: true,
    emergency: true,
    confirmToLoosen: true,
  }),
  // FX20 T20-12: its row carried no choices, so the form drew a text box with `includes_minors` in
  // it. A setting with fixed values lists them here; the form shows them in words.
  setting('audienceAge', 'Who it serves (age)', 'safety', {
    confirm: true,
    affectsAnswers: true,
    hint: AUDIENCE_AGES.join(' | '),
  }),
  // FX15 B-C16: about children (for parents, carers, teachers): the support box adds Childline 1098.
  // A safety check like the age check: on a live bot turning it on reaches people at once; turning it
  // off asks a person to confirm.
  setting('aboutChildren', 'About children', 'safety', {
    liveSafety: true,
    confirmToLoosen: true,
  }),
  // Good Bots phase 5: ask their age, and turn away anyone younger (`chatbot/age-check/age-check.ts`).
  setting('ageCheck', 'Age check', 'safety', {
    affectsAnswers: true,
    liveSafety: true,
    confirmToLoosen: true,
  }),
  setting('retentionDays', 'How long chats are kept', 'safety', {
    confirm: true,
    retired: { into: 'memory' },
  }),
  setting('alertPolicy', 'Who is alerted about risk', 'safety', {
    confirm: true,
  }),
  setting('crisisResumeRule', 'After a risk alert', 'safety', {
    confirm: true,
  }),
  setting(
    'waitBeforeNoOneAvailableMinutes',
    'Minutes before "no one is available"',
    'safety',
    { confirm: true },
  ),
  setting('voice', 'Voice of its fixed messages', 'personality', {
    affectsAnswers: true,
    retired: { into: 'tone' },
  }),
  setting('abilities', 'What it may do', 'settings', {
    affectsAnswers: true,
    readOnly: 'Only Ally can change what a good bot may do.',
    allyOnly: true,
  }),
  // Good Bots phase 2: what counts as a good conversation, which the Scorecard leads with
  // (`bot-draft/scorecard/success-measure.ts`). The snapshot narrows the hint and the form's choices
  // to what this bot is offered and carries the suggestion; null goes back to the suggestion.
  // Good Bots phase 5: how its replies read (`chatbot/reply-style/reply-style.ts`).
  setting('replyStyle', 'Reply style', 'answering', {
    affectsAnswers: true,
  }),
  setting('successMeasure', 'Success measure', 'settings', {
    hint: 'answered | booked | session_finished',
    reachesNoOne: true,
  }),
  // Good Bots phase 5: "Was this helpful?" after an answer and after a session, on every channel
  // (`chatbot/feedback/feedback-asks.ts`). Unset: the chat page asks after answers, WhatsApp never.
  setting('feedback', 'Feedback from people', 'settings', {
    affectsAnswers: true,
  }),
  // Good Bots phase 5: WhatsApp check-ins after a session (`chatbot/follow-ups/follow-ups.ts`).
  // Always a confirm card; outside the 24-hour window a check-in is a paid template message.
  setting('followUps', 'Follow-ups', 'channels', {
    confirm: true,
    costRaising: true,
    affectsAnswers: true,
  }),

  // CR4: per-person dollar limits are gone (the budget is shared equally among invited people);
  // the pool and per-visitor cap are set on Budget and sharing by the creator only (D4).

  // ── SS1: guided sessions (only while `ASSISTANT_SESSIONS_ENABLED` is on) ──
  setting('alwaysRead', 'Documents read on every answer', 'knowledge', {
    affectsAnswers: true,
    hint: 'array of up to 3 document ids, from list_knowledge',
    needs: 'sessions',
  }),
  setting('session', 'Guided session', 'answering', {
    affectsAnswers: true,
    hint: 'a session script: { key, title, language, steps: [{ id, kind: say | ask | rating | plan | safety, text, choices?, fields?, measure?, important? }], takeaway?, checkIn? }; check it with check_session first',
    needs: 'sessions',
  }),
  // Good Bots phase 5, Session library: more sessions on the same bot, from a menu. The lever
  // (`lever-merges.ts`) composes it; each script is checked by SS1's rules.
  setting('sessionLibrary', 'Session library', 'answering', {
    affectsAnswers: true,
    needs: 'sessions',
  }),

  // ── safety pack ──
  {
    name: 'safetyPack',
    label: 'Safety setting',
    group: 'safety',
    source: 'pack',
    key: 'safetyPack',
    // AssistantHomeService.changePack is Owners only.
    role: 'author',
    confirm: true,
    affectsAnswers: true,
    // SV3-9 (E-15): a free-text box holding `standard`; the form shows these in words. The care
    // team pack is set by its template and never swapped, so it is not a choice.
    hint: 'standard | mental_health | medical | pharmacy | minors | legal_financial',
  },
  // ── AI and costs (MESH2; the creator only, checked by BotWalletFieldsService) ──
  {
    name: 'privacyLevel',
    label: 'Privacy',
    group: 'settings',
    source: 'wallet',
    key: 'privacyLevel',
    role: 'build',
    confirm: true,
    affectsAnswers: true,
    hint: 'strict | standard | open',
    needs: 'wallet',
  },
  {
    name: 'modelChoice',
    label: 'Models',
    group: 'settings',
    source: 'wallet',
    key: 'modelChoice',
    role: 'build',
    confirm: true,
    costRaising: true,
    affectsAnswers: true,
    needs: 'wallet',
    supersededBy: 'recipe',
  },
  {
    name: 'botMonthlyCap',
    label: 'Monthly limit for this bot',
    group: 'settings',
    source: 'wallet',
    key: 'botMonthlyCap',
    role: 'build',
    confirm: true,
    ownCard: true,
    // Amounts are for the creator: the History, which every builder reads, says only that it changed.
    secret: true,
    affectsAnswers: false,
    needs: 'wallet',
  },
  {
    name: 'conversationCap',
    label: 'Limit per conversation',
    group: 'settings',
    source: 'wallet',
    key: 'conversationCap',
    role: 'build',
    confirm: true,
    ownCard: true,
    secret: true,
    affectsAnswers: false,
    needs: 'wallet',
  },
];

const BY_NAME = new Map(CONFIG_FIELDS.map((field) => [field.name, field]));

/**
 * Whether a field is offered on this platform (SS1: some wait for a switch). A retired field never
 * is (Good Bots phase 1), though the registry still knows it (`configField`).
 */
export function fieldAvailable(
  field: ConfigFieldDef,
  features: BuilderFeatures = builderFeatures(),
): boolean {
  return (
    !field.retired &&
    (!field.needs || Boolean(features[field.needs])) &&
    !(field.supersededBy && features[field.supersededBy])
  );
}

/** The fields offered on this platform, in registry order (no retired ones). */
export function availableConfigFields(
  features: BuilderFeatures = builderFeatures(),
): ConfigFieldDef[] {
  return CONFIG_FIELDS.filter((field) => fieldAvailable(field, features));
}

export function configField(name: string): ConfigFieldDef | null {
  return BY_NAME.get(name) ?? null;
}

/** The lever field a retired field's part now belongs to, or null (not retired, or cut). */
export function retiredInto(field: ConfigFieldDef): ConfigFieldDef | null {
  return field.retired && 'into' in field.retired
    ? configField(field.retired.into)
    : null;
}

/**
 * The label History shows for a row on a field (Good Bots phase 1): a retired field's row carries
 * the label of the lever it moved into, so an old change reads as part of today's setting.
 */
export function labelNow(
  field: string | null,
  recorded: string | null,
): string | null {
  const def = field ? configField(field) : null;
  const into = def ? retiredInto(def) : null;
  return into?.label ?? recorded;
}

/**
 * The refusal for a fresh write to a retired field, naming the lever it moved to.
 * COPY: needs approval.
 */
export function retiredMessage(field: ConfigFieldDef): string {
  const into = retiredInto(field);
  if (into) {
    return `${field.label} is now part of ${into.label}. Change ${into.label} instead.`;
  }
  const cut = field.retired && 'cut' in field.retired ? field.retired.cut : '';
  return `${field.label} was removed. ${cut}`.trim();
}

/** Waits for Apply on a live assistant: the working copy's staged fields. */
export function isStagedField(field: ConfigFieldDef): boolean {
  return (
    field.source === 'working_copy' &&
    (STAGED_FIELDS as readonly string[]).includes(field.key)
  );
}

/**
 * Whether a write needs a person's confirm: always for safety, access and the like; for an
 * answer-shaping setting with no staged copy, once the assistant is live.
 */
export function needsConfirm(field: ConfigFieldDef, live: boolean): boolean {
  return (
    field.confirm ||
    Boolean(field.confirmWhenLive && live && !isOutsideStaged(field))
  );
}

/**
 * A setting that lives outside the working copy (the model, how it answers, retrieval, topics to
 * avoid, reaching a person, who can chat, the safety pack, the crisis reply, fixed messages …). On
 * a live good bot a change to it is held in the change history as "waiting to go live" and
 * written through its own service only when someone presses Apply, like a working-copy field
 * (book plan P6).
 *
 * Good Bots phase 2 (decided 2026-12-09): every change to a live bot waits for Apply. Before, only
 * answer-shaping settings waited; safety and access fields asked for a confirm and went live on
 * the click, and the rest (fixed messages, time zone, the bubble …) went live at once. They still
 * ask for their confirm, and then wait. What stays immediate: pausing and resuming the bot
 * (`setStatus`, outside the registry), read-only fields, a setting that reaches no one
 * (`reachesNoOne`: the success measure), emergency Run mode, the age check (`liveSafety`: a
 * safety check people get at once), and, once it exists, a template's pushed safety fix. The
 * whole table is in
 * `ally-be/docs/good-bots-what-waits-for-apply.md`, which a test keeps true.
 */
export function isOutsideStaged(field: ConfigFieldDef): boolean {
  return (
    field.source !== 'working_copy' &&
    !field.readOnly &&
    !field.reachesNoOne &&
    !field.emergency &&
    !field.liveSafety
  );
}

/** Cost-affecting settings an Author can lock (X2). */
export function isCostField(field: ConfigFieldDef): boolean {
  return Boolean(field.costRaising);
}

/** A number inside a value, for comparing a cost setting (0 for anything else). */
const magnitude = (value: unknown, keys: string[]): number => {
  if (typeof value === 'number') return value;
  if (!value || typeof value !== 'object') return 0;
  return keys.reduce(
    (sum, key) => sum + (Number((value as Record<string, unknown>)[key]) || 0),
    0,
  );
};

/** Model names that cost more per word than the default tier, by a rough name match. */
const EXPENSIVE_MODEL =
  /\b(opus|gpt-5(?!-mini|-nano)|gpt-4o(?!-mini)|o1|o3|sonnet|gemini-[0-9.]+-pro)\b/i;

/**
 * The one-line cost note for a change (C5), or null when it does not raise cost. Deterministic:
 * the copilot shows it, it does not compose it.
 */
export function costNoteFor(
  field: ConfigFieldDef,
  before: unknown,
  after: unknown,
): string | null {
  if (!field.costRaising) return null;
  switch (field.name) {
    case 'model': {
      const name = String((after as { model?: string } | null)?.model ?? '');
      if (!name) return null;
      return EXPENSIVE_MODEL.test(name)
        ? `${name} costs more per answer than the default model, so each answer uses more credit.`
        : null;
    }
    case 'retrieval': {
      const keys = ['topK', 'maxPassages'];
      return magnitude(after, keys) > magnitude(before, keys)
        ? 'Reading more knowledge per answer makes each answer use a little more credit.'
        : null;
    }
    case 'pageLimits': {
      const keys = [
        'dailyUsd',
        'weeklyUsd',
        'monthlyUsd',
        'messagesPerDay',
        'messagesPerHour',
      ];
      const was = magnitude(before, keys);
      const now = magnitude(after, keys);
      const removed =
        after &&
        typeof after === 'object' &&
        Object.values(after as Record<string, unknown>).some((v) => v === null);
      return now > was || removed
        ? 'Higher limits let each person use more, so the good bot can spend more of your credit.'
        : null;
    }
    // Good Bots phase 5: a check-in that can go as a template outside the 24-hour window.
    case 'followUps':
      return addsATemplate(before, after) ? FOLLOW_UPS_COST_NOTE : null;
    default:
      return null;
  }
}
