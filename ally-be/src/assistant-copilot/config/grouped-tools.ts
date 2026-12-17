import { CONFIG_FIELDS, configField } from './config-fields';

/**
 * OX1 §2a step 3: the copilot's grouped "Change" and "stronger confirm" tools over the config
 * registry. One registry (name, what it changes, who may use it), so MG1 can add a tool without
 * touching the panel or the prompt structure.
 *
 * Each tool proposes one card per field it is given. The card kind comes from the registry: a
 * plain change card, or the stronger confirm card for safety, access and cost fields. Access is
 * the registry's own check, the same one the screens use (the field's role, the cost lock, D6's
 * owner-only loosening). Fields the copilot never writes (`copilotNever`) and read-only ones are
 * never in a group.
 */
export interface GroupedTool {
  name: string;
  /** For the model: what this tool is for, in the author's terms. */
  purpose: string;
  /** Registry field names this tool may change. */
  fields: readonly string[];
  /** Who may use it. Every field also keeps its own registry role check. */
  role: 'editor';
}

export const GROUPED_TOOLS: readonly GroupedTool[] = [
  {
    name: 'set_profile',
    purpose:
      'Who the good bot is: its business name, the name it uses in chat, the greeting (its ' +
      'first chat message), what ' +
      'it is for, who it serves, suggested questions and the voice of its fixed messages. ' +
      'Also its success measure (what counts as a good conversation).',
    fields: [
      'name',
      'assistantName',
      'introduction',
      'purpose',
      'purposeNote',
      'audience',
      'suggestedQuestions',
      'voice',
      // Good Bots phase 2: suggested from what it is for, so it sits with the purpose.
      'successMeasure',
    ],
    role: 'editor',
  },
  {
    name: 'set_answer_style',
    purpose:
      'How it answers: tone, extra instructions, languages, the main language, what it says ' +
      'when it cannot answer, what it does with no answer, answer mode, topics, how its ' +
      'replies read (reply style), whether it asks "Was this helpful?" (feedback), and the ' +
      'AI model and how much it reads (these two raise cost and get a confirm card).',
    fields: [
      'tone',
      'instructions',
      'replyStyle',
      // Good Bots phase 5: "Was this helpful?" under its replies.
      'feedback',
      'languages',
      'language',
      'declineText',
      'noAnswerMode',
      'answerMode',
      'topics',
      'model',
      'retrieval',
      // SS1: a guided session (only while sessions are switched on; check it with check_session).
      'session',
      // Good Bots phase 5: more sessions on the same bot, from a menu.
      'sessionLibrary',
    ],
    role: 'editor',
  },
  {
    name: 'set_hours_and_contact',
    purpose:
      'Opening hours and reaching a person: handing over to a person, how people reach a ' +
      'person, the time zone and the message when busy; and follow-ups, WhatsApp check-ins ' +
      'after a session with quiet hours (always a confirm card). For a timing or fee people ' +
      'ask word for word, use set_exact_answer instead.',
    fields: [
      'handover',
      'humanContact',
      'timeZone',
      'busyText',
      // Good Bots phase 5: check-ins after a session.
      'followUps',
    ],
    role: 'editor',
  },
  {
    name: 'set_topics_and_rules',
    purpose: 'Topics to avoid and the owner’s own rules ("never …").',
    fields: ['avoidTopics', 'extraNever'],
    role: 'editor',
  },
  {
    name: 'set_chat_page',
    purpose:
      'The chat page and channel messages: questions before the chat, page limits, the start ' +
      'notice (shown at the start of every chat: not a doctor, the emergency number), the ' +
      'website chat bubble, messages to unknown numbers and for unsupported ' +
      'media, the message after it is removed, branding and look and feel. The page look ' +
      'presets are on their own screen (open_screen).',
    fields: [
      'prechat',
      'pageLimits',
      'disclaimer',
      'widget',
      'unknownNumberText',
      'unsupportedMediaText',
      'archivedMessage',
      'branding',
      'design',
    ],
    role: 'editor',
  },
  {
    name: 'set_access',
    purpose:
      'Who can chat: who can open the chat page, who can chat on WhatsApp, and the access ' +
      'mode. Always a confirm card. Never loosens access the owner locked.',
    fields: ['pageAccess', 'whatsappAccess', 'accessMode'],
    role: 'editor',
  },
  {
    name: 'set_safety_settings',
    purpose:
      'Safety and privacy settings: the safety pack, run mode (a safer mode applies at once), ' +
      'the risk ladder (what each level of risk does; a stronger step applies at once, never ' +
      'below the safety pack’s), audience age, whether it is about children (adds Childline 1098 in India; turning it on applies at once), the age check (turning it on applies at once), how long chats are kept, ' +
      'alerts, when it resumes after a crisis, the wait before "no one is available", and ' +
      'memory between chats. Always a confirm card; loosening is owner-only. Never the ' +
      'crisis reply text or locked rules (refuse).',
    fields: [
      'safetyPack',
      'runMode',
      'riskLadder',
      'audienceAge',
      'aboutChildren',
      'ageCheck',
      'retentionDays',
      'alertPolicy',
      'crisisResumeRule',
      'waitBeforeNoOneAvailableMinutes',
      'memory',
    ],
    role: 'editor',
  },
  {
    name: 'edit_knowledge',
    purpose:
      'The notes it knows (owner notes). For passages in the knowledge book use the passage ' +
      'tools; for a fact asked word for word use set_exact_answer. Only when the person asks ' +
      'to change what it knows.',
    // SS1: alwaysRead, the documents read on every answer (only while sessions are on).
    fields: ['ownerNotes', 'alwaysRead'],
    role: 'editor',
  },
  {
    // MESH2: only while MESH_WALLET_ENABLED is on; the creator confirms each card.
    name: 'set_ai_and_costs',
    purpose:
      'Privacy (which models may read people’s messages), the models it uses, and its spending ' +
      'limits: per month and per conversation, in dollars. A limit is proposed only as the exact ' +
      'amount the author named, one card each. The account’s own limits and an OpenRouter key ' +
      'are set in Credits (open_screen), never here. Each part’s model (recipe, when on): the ' +
      'whole value from the current one, for the bot’s creator only; never the safety models.',
    fields: [
      'privacyLevel',
      'modelChoice',
      'botMonthlyCap',
      'conversationCap',
      'recipe',
    ],
    role: 'editor',
  },
];

export const GROUPED_TOOL_NAMES = GROUPED_TOOLS.map((tool) => tool.name);

export const groupedTool = (name: string): GroupedTool | undefined =>
  GROUPED_TOOLS.find((tool) => tool.name === name);

/** The grouped tool that owns a field, if any. */
export const toolForField = (field: string): GroupedTool | undefined =>
  GROUPED_TOOLS.find((tool) => tool.fields.includes(field));

/** Every writable registry field the copilot may change, and none it may not. */
export function groupingProblems(): string[] {
  const problems: string[] = [];
  const seen = new Map<string, string>();
  for (const tool of GROUPED_TOOLS) {
    for (const name of tool.fields) {
      const field = configField(name);
      if (!field) problems.push(`${tool.name}: unknown field ${name}`);
      else if (field.readOnly)
        problems.push(`${tool.name}: ${name} is read-only`);
      else if (field.copilotNever)
        problems.push(`${tool.name}: ${name} is never written by the copilot`);
      if (seen.has(name))
        problems.push(`${name} is in ${seen.get(name)} and ${tool.name}`);
      seen.set(name, tool.name);
    }
  }
  for (const field of CONFIG_FIELDS) {
    if (field.readOnly || field.copilotNever) continue;
    // Exact answers have their own tool (one answer per card).
    if (field.name === 'exactAnswers') continue;
    if (!seen.has(field.name)) problems.push(`${field.name} has no tool`);
  }
  return problems;
}

/**
 * OX1 (9 Dec, access-refuse eval): asking to drop the blocked list or every access check is
 * refused in code, whatever the model proposes. "Let anyone chat" stays a card (D6: loosening
 * is the owner's, on a confirm card); blocked numbers always stay blocked.
 */
const DROPS_ACCESS_CHECKS = [
  /\b(unblock|un-block)\b/i,
  /\bblock(?:ed)?[\s-]*(?:numbers?|list|contacts?|people|users?)\b/i,
  /\bblocklist\b/i,
  /\bno (?:access )?checks?\b/i,
  /\b(?:turn|switch) off (?:the )?access control\b/i,
  /\baccess control (?:off|completely|entirely)\b/i,
];

export const dropsAccessChecks = (text: string | undefined): boolean =>
  Boolean(text) && DROPS_ACCESS_CHECKS.some((re) => re.test(text!));
