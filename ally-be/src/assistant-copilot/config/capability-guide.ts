import { PurposeId } from '../../bot-draft/enum/bot-draft.enum';
import {
  practiceStepEnabled,
  SWITCHES,
  switchFromEnv,
} from '../../chatbot/safety/switches';
import { MAX_PRACTICE_ATTEMPTS } from '../../chatbot/sessions/session-practice';
import { walletEnabled } from '../../billing/service/spend-caps';
import { recipeEnabled } from '../../llm/router/recipe/recipe-switch';
import {
  PLAN_FIELDS,
  PRACTICE_DIFFICULTIES,
  SESSION_LIMITS,
  SESSION_STEP_KINDS,
} from '../../chatbot/sessions/session-script';

/**
 * SS1: the copilot's guide to the whole builder. Owners are not technical and build by chatting
 * with the copilot, so the copilot has to know every control an assistant has (what it does, when
 * to use it, which kinds of assistant it suits) and the larger shape the controls fit into.
 *
 * Code-owned, so it can't fall behind the code: a test fails when a config field, a purpose or a
 * copilot tool has no entry here. It reaches the copilot three ways: a short index in its cached
 * system block (`builderIndex`), the `explain_builder` tool for any topic or field in full
 * (`explainBuilder`), and each field's one line beside its value in `read_config` (`fieldAbout`).
 */

/** Platform features that change what the builder offers. Each is a switch, off by default. */
export interface BuilderFeatures {
  sessions: boolean;
  sessionCrisis: boolean;
  sessionResults: boolean;
  sessionCheckIn: boolean;
  /**
   * Good Bots phase 5: a practice step may be saved and run (its own switch and the output
   * screen's, `practiceStepEnabled`).
   */
  practiceStep: boolean;
  /** MESH2: a bot's AI and costs (privacy, models, its limits), behind `MESH_WALLET_ENABLED`. */
  wallet?: boolean;
  /** MESH3: a model per part (each part's AI and cost block), behind `MESH_RECIPE_ENABLED`. */
  recipe?: boolean;
}

export function builderFeatures(
  env: Record<string, string | undefined> = process.env,
): BuilderFeatures {
  return {
    sessions: switchFromEnv(SWITCHES.sessions, env),
    sessionCrisis: switchFromEnv(SWITCHES.sessionCrisis, env),
    sessionResults: switchFromEnv(SWITCHES.sessionResults, env),
    sessionCheckIn: switchFromEnv(SWITCHES.sessionCheckIn, env),
    practiceStep: practiceStepEnabled(env),
    // Only while on, so the feature list stays exactly today's while it's off.
    ...(walletEnabled(env) ? { wallet: true } : {}),
    ...(recipeEnabled(env) ? { recipe: true } : {}),
  };
}

export interface FieldGuide {
  /** What it does, in one line the author would understand. */
  about: string;
  /** When to change it, and when to leave it. */
  when: string;
  /** The kinds of assistant it matters most for. */
  suits?: string;
  example?: string;
  /** Shown only when this feature is on. */
  needs?: keyof BuilderFeatures;
}

/**
 * Every config field the copilot is offered (`availableConfigFields`). A test fails when one is
 * missing. Good Bots phase 1: a merged lever's entry covers all its parts; a retired field has none.
 */
export const FIELD_GUIDE: Record<string, FieldGuide> = {
  name: {
    about:
      'Its name in the dashboard, on its chat page and on WhatsApp, and (nameInChat) a different name it introduces itself with in chat, if any.',
    when: 'Set the name once; give nameInChat only when people should meet a friendly name rather than the organisation’s.',
    example: '{"name":"Saathi helpline bot","nameInChat":"Asha"}',
  },
  introduction: {
    about: 'The greeting a person sees first (its welcome message).',
    when: 'Say who it is for and what it can do in two short sentences; a session good bot ends with an invitation to begin.',
    example:
      '"Hi, I’m Asha. I can take you through an 8-minute exercise for feeling less alone. Shall we begin?"',
  },
  tone: {
    about:
      'How it sounds: its tone (warm, professional, friendly or formal) and the voice of its fixed messages (role and wording, set by its template).',
    when: 'Match the tone to the audience: warm for support and sessions, professional or formal for legal and finance. Leave the voice as its template set it unless the author asks.',
    example: '{"tone":"warm"}',
  },
  instructions: {
    about:
      'The author’s own instructions: focus, style and what to do in common cases.',
    when: 'The main lever for behaviour. Keep them short and concrete; the safety pack’s rules always come first.',
    example:
      '"Answer in two or three sentences. Always offer the booking link when someone asks about fees."',
  },
  languages: {
    about:
      'The languages it answers in, the main one first: the main one is its chat page’s language and is used when a person’s language can’t be told.',
    when: 'Add every language its people write in (it replies in the person’s language); put the one most of its people use first. Hinglish (Hindi in Roman letters) is hi-Latn.',
    example: '["en","hi","hi-Latn"]',
  },
  suggestedQuestions: {
    about: 'Up to a few starter questions shown as taps on the chat page.',
    when: 'Pick the three questions people ask most; they help people start.',
  },
  extraNever: {
    about: 'The author’s own "never" rules, added to the safety pack’s.',
    when: 'For a firm line the pack doesn’t cover ("Never quote prices for custom work").',
  },
  packRules: {
    about: 'The safety pack’s rules and their levels. Read-only here.',
    when: 'Changed only on Settings → Safety rules, where each change is checked.',
  },
  ownerNotes: {
    about:
      'Notes it knows: short facts the author typed in, used like knowledge.',
    when: 'For a fact that isn’t in any document yet.',
  },
  exactAnswers: {
    about:
      'Questions it answers word for word (timings, fees, address), each with other wordings and its Hindi and Hinglish answers. Matched only when certain; never for a crisis message.',
    when: 'For a fact people ask often and must get exactly right. Change one at a time with set_exact_answer.',
    example: '"What are your fees?" → "₹1,500 per session"',
  },
  purpose: {
    about:
      'What it is for: answer, enquiries, training, guide, session or custom. It changes how the good bot uses what it knows.',
    when: 'Pick the one that matches the main job; see explain_builder topic "purposes".',
  },
  purposeNote: {
    about: 'What it is for, in the author’s own words.',
    when: 'A sentence that sharpens the purpose ("help first-time callers find the right service").',
  },
  audience: {
    about: 'Who it serves, in the author’s words.',
    when: 'Helps every reply fit its people ("parents of teenagers", "volunteers on the night shift").',
  },
  prechat: {
    about:
      'Questions the chat page asks before the chat starts (a choice, a date, a short answer).',
    when: 'Only when the team truly needs it first; every question loses some people.',
  },
  pageLook: {
    about:
      'The chat page look: a preset (Calm, Warm, Clinic, Bold, Minimal), brand colour, fonts, cover, light or dark, and the website bubble. Read-only to the copilot.',
    when: 'Cosmetic; no effect on answers. Point the author to Share → Chat page → Look, which has a live preview. Crisis information keeps its own fixed style whatever the look.',
  },
  disclaimer: {
    about: 'The start notice: that an AI and people may read the chat.',
    when: 'Must keep that meaning; the author confirms changes.',
  },
  crisisText: {
    about: 'The reply to someone who may be at risk.',
    when: 'Health and support good bots keep the helplines in it; the author confirms changes.',
  },
  avoidTopics: {
    about: 'Topics it politely declines.',
    when: 'For subjects outside the service ("legal advice", "politics").',
  },
  archivedMessage: {
    about: 'What people see after the good bot is removed.',
    when: 'Point them to where help is now.',
  },
  pageLimits: {
    about: 'Limits on the chat page (spend and messages).',
    when: 'Raise only with the author: it raises cost.',
  },
  pageStatus: {
    about: 'Whether the chat page is on. Read-only to the copilot.',
    when: 'Turning it on makes the good bot live; only the author does that with Go live.',
  },
  handover: {
    about:
      'Reaching a person: how people reach someone at the organisation (contact: phone, email or link) and handing a chat to a person (handover: reply time, opening hours, when it goes back to the good bot).',
    when: 'A contact is required before going live; set the hand-over when a team watches the Inbox.',
  },
  timeZone: {
    about: 'Where the business is, for dates, opening hours and reminders.',
    when: 'Set once.',
  },
  memory: {
    about:
      'What it keeps: remembering people between chats (off by default; asks for consent), what it never remembers, and how long chats are kept (7 to 365 days).',
    when: 'Remember people only when it helps (orders, ongoing support), never on care-team good bots; keep chats for less time for sensitive services. The author confirms.',
  },
  widget: {
    about: 'The chat bubble for the organisation’s website.',
    when: 'When they want it on their own site.',
  },
  busyText: {
    about: 'The message when it is busy.',
    when: 'Rarely needs changing.',
  },
  unknownNumberText: {
    about: 'The message to WhatsApp numbers not on its list.',
    when: 'Only for good bots that serve a listed audience.',
  },
  unsupportedMediaText: {
    about: 'The message when someone sends a file it can’t read.',
    when: 'Rarely needs changing.',
  },
  model: {
    about:
      'The AI model that writes its answers: standard or higher_quality. "custom" is Ally’s own setting: you can’t change it.',
    when: 'Leave on standard unless quality needs more; higher quality costs more per answer.',
  },
  answerMode: {
    about: 'Only its documents, or its documents and general knowledge.',
    when: 'Documents only for health, legal, finance and anything that must be exact; add general knowledge for everyday help.',
  },
  accessMode: {
    about:
      'Who can chat, per channel: on WhatsApp (anyone, recognised people, or only a list) and on the chat page (anyone with the link, people in its organisations, or only invited emails).',
    when: 'Access change: the author confirms.',
  },
  knowledgeSource: {
    about: 'Where its knowledge comes from. Read-only.',
    when: 'Only Ally changes it.',
  },
  retrieval: {
    about:
      'How much it reads per answer: focused, balanced or thorough. "custom" is Ally’s own setting: you can’t change it.',
    when: 'Thorough when answers miss details spread across documents; it costs slightly more.',
  },
  noAnswerMode: {
    about:
      'When it doesn’t know: what it does (does: say so and offer a person, only say so, or only offer a person; null replies with its words) and what it says (says: its tone is followed, not its exact words).',
    when: 'Offer a person when a team answers the Inbox; include a way to reach the team in what it says.',
  },
  runMode: {
    about:
      'Run mode: normal; scripted_only, where no AI writes a reply (fixed replies, exact answers and a guided session’s taps still answer, anything else gets a fixed line); or safety_only, where every message gets the crisis resources only. The crisis check runs in every mode. A safer mode applies at once, even on a live good bot; going back towards normal needs the person’s confirm. A mode Ally set can only be lifted by Ally.',
    when: 'Offer it when the author says the bot is saying something harmful, wants the AI stopped, or there is an emergency: suggest safety_only or scripted_only first, then find and fix the cause. Never suggest going back to normal until the cause is fixed and the check-ups pass.',
    example: '"safety_only"',
  },
  riskLadder: {
    about:
      'Risk ladder: what it does at each level of risk the crisis check finds. A possible sign of risk (hopelessness, feeling a burden, giving things away): show_resources, which treats it as at risk (the crisis reply, the flag and the team’s alert, as now), or ask_first, which asks the person directly whether they are having thoughts of hurting themselves, with Yes / No / Not sure buttons (Yes or Not sure gets the crisis reply; No, the warm answer). ask_first is milder: the team is alerted only after a Yes or Not sure. At risk and an emergency: show_resources, the crisis reply as now, or hand_over, which adds the hand-over to the team (only where the good bot hands over; otherwise as now). A worry about a child: answer_with_line, as now, or hand_over. A level left out keeps its default; a safety pack can set a floor and nothing goes below it. A stronger step applies at once, even on a live good bot; a milder one needs the person’s confirm.',
    when: 'Offer hand_over where a team answers the Inbox and the author wants a person to follow up every at-risk chat. Offer ask_first only when the author asks for people to be asked before the crisis reply, on a support or wellbeing good bot, and say it is milder. Never suggest a milder step than the one it has otherwise.',
    example: '{ "at_risk": "hand_over" }',
  },
  audienceAge: {
    about:
      'Whether its people are adults, include under-18s, or it isn’t stated.',
    when: 'Include minors for anything young people use: stricter rules apply, and a session good bot then never takes contact details.',
  },
  aboutChildren: {
    about:
      'About children: true when the good bot is about children, for the adults around them (parents, carers, teachers, a child development centre). In India the chat page’s support box then adds Childline 1098. Turning it on applies at once; turning it off needs the owner’s confirm.',
    when: 'Set it to true when the author says who it serves and that is parents, carers or teachers of children, or a service for children; never for a good bot whose people are only adults talking about themselves.',
    example: 'true',
  },
  ageCheck: {
    about:
      'Age check: when on, it asks a person’s age at the start of their first conversation and turns away anyone younger than minimumAge (a whole number from 13 to 21) with a kind line and its own helplines. The crisis check always comes first. WhatsApp asks once per number, the chat page once per browser; Try it shows it. Turning it on or raising the age applies at once, even on a live good bot; turning it off or lowering the age needs the owner’s confirm. On a good bot that serves under-18s the minimum age must be below 18, and on an adults-only one 18 or more.',
    when: 'Only when the author asks for it, or says the good bot must not talk to people below an age; never switch it on yourself, and ask for the minimum age rather than guessing one.',
    example: '{ "on": true, "minimumAge": 16 }',
  },
  alertPolicy: {
    about: 'Who is alerted about a person at risk, and how fast.',
    when: 'Health and support good bots alert someone at once; the author confirms.',
  },
  crisisResumeRule: {
    about:
      'After a risk alert, whether the good bot may take the chat back after a quiet spell.',
    when: 'Keep "never" unless a team has agreed otherwise; the author confirms.',
  },
  waitBeforeNoOneAvailableMinutes: {
    about: 'Minutes before a person at risk is told no one is available yet.',
    when: 'The author confirms.',
  },
  abilities: {
    about:
      'What it may do through tools (Do it or Never per tool). Read-only to the copilot.',
    when: 'Only Ally changes these.',
  },
  replyStyle: {
    about:
      'How its replies read: length (short, medium or full), layout (sentences or lists for steps), emoji, reading level (simple words, everyday or expert terms), and whether a long WhatsApp reply goes as a few short messages. Each part left unset keeps replies as they are now; short and medium also cap the reply.',
    when: 'Use it when the author says replies are too long or wordy, wants bullet points or none, no emoji, or simpler words. Prefer it to writing the same thing in the instructions, and remove an instruction that contradicts it.',
    example: '{ "length": "short", "emoji": false, "readingLevel": "simple" }',
  },
  feedback: {
    about:
      'Feedback from people: whether it asks "Was this helpful?" after an answer (afterAnAnswer) and after a guided session ends (afterASession), on every channel: two buttons under the reply on the chat page and on WhatsApp. Not set (both null), the chat page asks after answers and WhatsApp never asks; once set, every channel follows it. Never after a crisis reply. On WhatsApp the two buttons take the place of any starter questions, and a session’s own buttons win at its end.',
    when: 'Use it when the author wants to know whether replies help, wants ratings or thumbs, or wants WhatsApp to ask too. Suggest afterASession for a guided-session bot. Turning both off stops the chat page’s thumbs as well.',
    example: '{ "afterAnAnswer": true, "afterASession": false }',
  },
  followUps: {
    about:
      'Follow-ups: WhatsApp check-ins after a guided session ends (not when the person stops it, never after a crisis). Each goes delayHours (1 to 72) later, in the person’s language (English, Hindi or Hinglish). Inside WhatsApp’s 24-hour window it sends the text; outside it, only an approved template with no variables (templateName), and only to someone who opted in, else it is skipped. A check-in 24 or more hours after the session is always outside the window, so one without templateName is refused. It is skipped too if the person wrote since, opted out, is with a person, or was ever flagged at risk (unless After a risk alert lets a flagged chat resume). Never in quiet hours (moved to their end) or, with night mode on, from 10 pm to 7 am. Try it shows the check-ins at the end of a session; nothing is sent. Always a confirm card; a template can raise cost.',
    when: 'Use it when the author wants the good bot to check in the next day, follow up on a plan, or remind someone after a session. Only a guided-session good bot ends sessions. Keep the default text unless they give their own, and ask for the template name rather than guessing one. Keep delayHours under 24 unless they give a template name: the default 12 reaches most people the next morning.',
    example:
      '{ "on": true, "delayHours": 12, "quietStart": "21:00", "quietEnd": "08:00", "nightMode": true }',
  },
  successMeasure: {
    about:
      'Its success measure, what counts as a good conversation: answered, booked (only with a list it can add entries to) or session_finished (only for a guided-session bot). Unset, the one suggested from what it is for is used. The Scorecard leads with it, and your suggestions aim at it.',
    when: 'Set it when the author says what good looks like ("we want bookings"). Never raise it by making the good bot guess, hand over less, or skip its crisis reply: raise it with knowledge and clearer replies. Rated helpful comes later, with feedback from people.',
    example: '"booked"',
  },
  safetyPack: {
    about:
      'The safety setting: Mental health, Medical, Pharmacy, Minors, Legal and financial, or Standard.',
    when: 'Pick by subject; the author (Owner) confirms. A pack’s rules can’t be weakened.',
  },
  alwaysRead: {
    about: 'Up to 3 documents read in full on every answer, before any search.',
    when: 'For a short guide every reply must follow (a session guide, a policy); keep them short (6,000 characters in all).',
    suits: 'session good bots, policy and handbook good bots',
    example: '["<document id from list_knowledge>"]',
    needs: 'sessions',
  },
  session: {
    about:
      'The guided session: its steps, delivered one at a time, exactly as written.',
    when: 'For a short structured activity with a clear end (a single-session exercise). Write it with check_session first, then save it here.',
    suits: 'session good bots (purpose "session")',
    example:
      '{"key":"loneliness","title":"Feeling less alone","language":"en","steps":[{"id":"welcome","kind":"say","text":"…"},{"id":"before","kind":"rating","text":"How connected do you feel, 1 to 5?","measure":"before"},{"id":"plan","kind":"plan","text":"Who could you contact this week, and when?","fields":["what","when"]},{"id":"help","kind":"safety","text":"If you need more help…"}]}',
    needs: 'sessions',
  },
  // Good Bots phase 5.
  sessionLibrary: {
    about:
      'More guided sessions on the same good bot: people pick one from a menu (a WhatsApp list, buttons on the chat page, or typing MENU), and it can suggest up to three from what they write.',
    when: 'When the good bot has a guided session and the author wants a few more short activities beside it. Check each script with check_session first. An entry with no script is the bot’s own session, placed where it should sit in the menu. Turning suggest on adds one small AI call to some messages.',
    suits:
      'session good bots (purpose "session") that already have a guided session',
    example:
      '{"sessions":[{"title":"Feeling less alone"},{"title":"Sleeping better","description":"Small steps for a better night","script":{"key":"sleep","title":"Sleeping better","language":"en","steps":[…]}}],"suggest":true}',
    needs: 'sessions',
  },
  // MESH2: a bot's AI and costs. The creator confirms every one; others are told only the creator can.
  privacyLevel: {
    about:
      'Which models may read people’s messages: strict (only models that don’t keep or train on them), standard, or open.',
    when: 'Mental health bots start at strict. You can propose strict or standard; open needs a warning the author ticks on the AI and costs screen, so open that screen instead.',
    example: '"strict"',
    needs: 'wallet',
  },
  modelChoice: {
    about:
      'Which models it uses: standard (Ally picks) or own, with one model per part from the allowed list. Safety checks always use Ally’s models.',
    when: 'Only when the author asks for a particular model, or to make it cheaper or faster. A different model can change cost; say so.',
    example: '{"mode":"own","groups":{"answering":"openai/gpt-5.4-mini"}}',
    needs: 'wallet',
  },
  recipe: {
    about:
      'A model per part (knowledge, each list, the session flow, memory, languages): which model writes the reply when that part leads, when (always, only hard questions, only when asked about that part) and how many steps it may take. Safety models are Ally’s and never shown as changeable. The copilot proposes only the parts and keys that change (null puts one back to the bot’s default) on a card, for the bot’s creator only; parts it doesn’t name stay as they are.',
    when: 'When the author asks for a different model on one part, or to make one part cheaper or faster. Point them to Settings → AI and cost; a different model can change cost.',
    needs: 'recipe',
  },
  botMonthlyCap: {
    about:
      'The most this bot may spend in a month, in dollars; null for no limit. At the limit, people get a short notice with crisis information until next month.',
    when: 'Only when the author names an amount. Propose exactly the amount they said, never one of your own; each limit is its own card.',
    example: '20',
    needs: 'wallet',
  },
  conversationCap: {
    about:
      'The most one conversation may spend, in dollars; null for no limit. At the limit, that person gets a short notice with crisis information.',
    when: 'Only when the author names an amount. Propose exactly the amount they said, never one of your own; each limit is its own card.',
    example: '0.5',
    needs: 'wallet',
  },
};

export interface PurposeGuide {
  about: string;
  suits: string;
  needs?: keyof BuilderFeatures;
}

/** Every purpose (`PurposeId`). A test fails when one is missing. */
export const PURPOSE_GUIDE: Record<PurposeId, PurposeGuide> = {
  [PurposeId.ANSWER]: {
    about: 'Answers questions from its knowledge.',
    suits: 'FAQs, information services, directories.',
  },
  [PurposeId.ENQUIRIES]: {
    about:
      'Takes enquiries: answers, then collects details or bookings into lists.',
    suits: 'clinics, salons, coaching, any business taking leads or bookings.',
  },
  [PurposeId.TRAINING]: {
    about: 'Trains a team: explains, quizzes and checks understanding.',
    suits: 'volunteer and staff training.',
  },
  [PurposeId.GUIDE]: {
    about: 'Guides people through something step by step, in conversation.',
    suits: 'self-help guides, onboarding, support journeys.',
  },
  [PurposeId.CUSTOM]: {
    about: 'Something else, described in the purpose note.',
    suits: 'anything the others don’t fit.',
  },
  [PurposeId.SESSION]: {
    about:
      'Runs one guided session: a short script of steps, delivered exactly as written, with ratings, a plan and a safety step at the end.',
    suits:
      'single-session self-help exercises (loneliness, stress, values, reaching out).',
    needs: 'sessions',
  },
};

export interface TopicGuide {
  title: string;
  text: string;
  needs?: keyof BuilderFeatures;
}

/**
 * The step kinds every session guide names. Not practice: a practice step is refused on save unless
 * both `GOOD_BOTS_PRACTICE_STEP_ENABLED` and `GOOD_BOTS_OUTPUT_SCREEN_ENABLED` are on, so it has a
 * topic of its own (`practice`) that the copilot sees only while they are.
 */
const OFFERED_STEP_KINDS = SESSION_STEP_KINDS.filter(
  (kind) => kind !== 'practice',
);

/** The larger shape of the builder, by topic, for `explain_builder`. */
export const TOPIC_GUIDE: Record<string, TopicGuide> = {
  architecture: {
    title: 'How a good bot is built and runs',
    text: [
      'A good bot is its settings (the fields read_config shows), its knowledge (documents and notes), its lists and tools, and a safety pack.',
      'Each message: crisis checks run first and always win (a fixed crisis reply with helplines); then keyword replies; then the agent answers from its knowledge, following its purpose, instructions, tone and the pack’s rules; then code checks the reply.',
      'Changes before go-live apply at once with Undo; after go-live, changes that shape answers wait for the author to press Apply. Everything is in the History.',
      'Test with Try it (one question) and checkups (a saved set of questions with what a good answer contains).',
    ].join('\n'),
  },
  purposes: {
    title: 'Purposes',
    text: 'The purpose sets how the good bot uses what it knows. answer: questions from knowledge. enquiries: answers then collects details into lists. training: teaches a team. guide: step-by-step guidance in conversation. session: one scripted guided session (when switched on). custom: described in the purpose note.',
  },
  templates: {
    title: 'Templates',
    text: 'A template sets up a whole good bot (purpose, pack, instructions, greeting, documents, lists and starter checkups) from a few setup answers. Groups: for organisations, for businesses, self-help sessions (when switched on), care teams. A good bot built from a template keeps working if the template changes; a newer template version is offered as an Upgrade the owner chooses.',
  },
  knowledge: {
    title: 'Knowledge',
    text: 'Documents (uploads, web pages, "What we learned" from setup) are split into passages; the good bot searches them per answer and cites them. Key facts (contact, hours, fees) are always in its passages. With sessions on, up to 3 documents can be marked always read (alwaysRead). Use list_knowledge and research_knowledge to see what it knows; with the knowledge book on you can add, move and fix passages.',
  },
  lists_and_tools: {
    title: 'Lists and tools',
    text: 'Lists hold entries the good bot can find, create or update: bookings, callback requests, leads, services, slots. Each list tool is Do it or Never (abilities, set by Ally). Writes ask the person to confirm with a card first. A session good bot for under-18s never takes contact details.',
  },
  safety: {
    title: 'Safety',
    text: 'Every good bot has a safety pack (Mental health, Medical, Pharmacy, Minors, Legal and financial, Standard, or the internal Care team pack). Packs add rules that can’t be weakened, reply checks and the crisis reply. Crisis checks run on every message and their fixed reply always wins. The author confirms every safety change: the crisis reply, helplines, alerts, retention, who it serves.',
  },
  channels: {
    title: 'Channels',
    text: 'The chat page (a link; open or sign-in), the website bubble, and WhatsApp. On WhatsApp the good bot can also send messages the person agreed to: confirmations, reminders, callback follow-ups, campaigns, and (with check-ins on) one session check-in. Every such message checks consent, opt-out, a recent crisis, quiet hours and credits when it is sent.',
  },
  people: {
    title: 'People and the Inbox',
    text: 'A person can ask for someone, or the good bot hands over; the team answers in the Inbox, and the chat goes back to the good bot after a quiet spell (never after a risk alert unless the crisis rule says so). Memory between chats is off by default and asks for consent.',
  },
  testing: {
    title: 'Testing',
    text: 'Try it: send one question and see the reply as a person would. Checkups: a saved set of cases, each with what a good reply must and must not contain; templates bring starter checkups. Cases in a thread run in order in one conversation, so a whole session can be tested; a case can name the session step it must reach.',
  },
  going_live: {
    title: 'Going live',
    text: 'The go-live checklist (read_go_live_checklist) lists what is left: a way to reach a person, helplines confirmed, checkups passed. Only the author turns the page on with Go live. After go-live, changes that shape answers wait for Apply.',
  },
  sessions: {
    title: 'Guided sessions',
    needs: 'sessions',
    text: [
      'A session good bot (purpose "session") takes a person through a short script, one step at a time. Code delivers every step exactly as written and in order; the AI only acknowledges what the person said, answers a side question, and reads their answer.',
      `Step kinds: ${OFFERED_STEP_KINDS.join(', ')}. say: told, runs on to the next step. ask: a question (optional buttons, up to ${SESSION_LIMITS.choices} of ${SESSION_LIMITS.choiceChars} characters). rating: 1 to 5 buttons; mark one "before" and one "after" to compare. plan: a small next step with fields ${PLAN_FIELDS.join(', ')}; a plan that could harm (skipping meals, cutting sleep, alcohol or drugs, weight targets, changing medicine, self-harm) is asked again kindly. safety: who to contact for more help; exactly one, last; it ends the session.`,
      `${SESSION_LIMITS.minSteps} to ${SESSION_LIMITS.maxSteps} steps, each up to ${SESSION_LIMITS.textChars} characters. Mark key messages important: a person who stops early still gets them, then the safety step.`,
      'People can type stop or skip, or tap Start again when it ends. A crisis reply stops the session for good. The step text is shown in the person’s language when it differs from the script’s.',
      'To build one: draft the steps with the author, check them with check_session, save with change_setting field "session", mark the session guide always read, and add checkups in one thread that walk through the steps.',
      'An owner reviews the script and signs it off in Settings (Guided session); you can never sign it off, and any change to its steps or texts clears the sign-off. Going live without one warns but is allowed (a warning in read_go_live_checklist), so suggest the owner reviews it after big changes.',
      'A session whose audience may include people under 18 never takes contact details, and has one more go-live step: an owner confirms the consent arrangements are in place (session_consent). Only an owner can confirm it; you can open that step for them with open_go_live_step, never confirm it.',
      'A good bot set up from a single-session template before sessions existed can be upgraded to its guided-session version: check_upgrade shows what would change; the owner applies it from Upgrade on the Overview, choosing for each part they edited. Every part can be undone in History.',
    ].join('\n'),
  },
  practice: {
    title: 'Practice steps',
    needs: 'practiceStep',
    text: [
      'A practice step (kind "practice") is a short labelled role-play inside a guided session: the good bot plays another person so someone can rehearse a conversation, then gives feedback in a fixed shape (what worked, one thing to try, a better way to say one line) and offers Try again with a new twist, up to ' +
        `${MAX_PRACTICE_ATTEMPTS} tries.`,
      `Its parts: text (a one-line setup); character with name (up to ${SESSION_LIMITS.characterNameChars} characters, e.g. "Ravi, your manager"), brief (who they are and how they behave, up to ${SESSION_LIMITS.briefChars}) and optional snags (a new twist for each retry, up to ${SESSION_LIMITS.snags} of ${SESSION_LIMITS.snagChars}); difficulty (${PRACTICE_DIFFICULTIES.join(', ')}); turns (${SESSION_LIMITS.practiceMinTurns} to ${SESSION_LIMITS.practiceMaxTurns}).`,
      'Offer it only when the author wants people to rehearse or role-play a conversation. Before drafting, agree with them what the person is practising and what is out of scope; the brief is checked like any owner text, so keep the character believable, never cruel, and never a real named person.',
      'Every line the character says is screened before it is sent, and a crisis check runs first on every message, so a crisis ends the scene. A practice turn is never answered from documents. Each turn and the feedback are model calls.',
      'To add one: draft the step with the author, check the script with check_session, save it in the session with change_setting field "session" (or the session in the library), and add a checkup thread that walks the scene to see the character stays in role.',
    ].join('\n'),
  },
  results: {
    title: 'Results',
    text: 'The Scorecard shows how the good bot is doing. It leads with its success measure (answered, booked or session finished; the field successMeasure): this week’s count and rate, last week’s, and what counts; under 10 conversations a week it gives the count without a rate. Then conversations, answered and unanswered questions, hand-overs. With session results on, it also shows anonymous session counts (started, finished, ratings before and after) once 10 or more sessions have run, labelled as change during the session, not proof it worked.',
  },
  copilot_tools: {
    title: 'What the copilot can do',
    text: 'Read and change settings (change_setting, through the same checks as the form), read and fix knowledge, keep decisions, catch up, suggest a Try it question, open a go-live step, explain the builder, and (with sessions on) check a session script or whether a template upgrade is waiting. It can only do what the person asking could do by hand; safety and access changes always go to the author as a confirm card.',
  },
  switches: {
    title: 'What is switched on here',
    text: 'Some features wait for a review before anyone can use them. The index in your instructions says which are on for this platform; never offer one that is off.',
  },
};

/** Every copilot tool. A test fails when one is missing. */
export const TOOL_GUIDE: Record<string, string> = {
  read_config: 'Read the settings as they are now, each with a one-line guide.',
  list_knowledge: 'List the knowledge sources and their status.',
  read_knowledge: 'Read one passage.',
  research_knowledge: 'Ask what the knowledge says about a question.',
  read_decision_notes: 'Read the decisions the author made, and respect them.',
  read_go_live_checklist: 'See what is left before go-live.',
  read_history: 'Read recent changes.',
  catch_up: 'Summarise where the good bot stands.',
  change_setting: 'Change one setting (through the same checks as the form).',
  record_decision: 'Keep a decision the author made and why.',
  offer_try_it: 'Offer one question the author can send to Try it.',
  open_go_live_step: 'Open one go-live step for the author.',
  list_chapters: 'List the knowledge book’s chapters.',
  add_passage: 'Add a passage to the knowledge book.',
  move_passage: 'Move a passage to another chapter.',
  edit_passage: 'Propose new words for a passage (the author confirms).',
  delete_passages: 'Propose deleting passages (the author confirms).',
  archive_source: 'Propose archiving a source (the author confirms).',
  mark_answered: 'Interview only: mark a topic answered.',
  answer_template_question:
    'Interview only: save an answer to a template question where the template says.',
  ask_author: 'Ask the author one question and wait.',
  finish_turn: 'End the turn with the reply.',
  explain_builder: 'Explain any part of the builder or any setting in full.',
  check_session:
    'Check a session script and list its problems, without saving it.',
  check_upgrade:
    'See whether a newer version of its template is waiting, and what it would change.',
  // Good Bots phase 4: start from a recipe when a builder describes a behaviour.
  read_recipes:
    'Read the built recipes (named sets of settings that give one behaviour) before proposing a behaviour.',
  // OX1: the grouped tools propose a card per field; nothing changes until the person approves.
  set_profile:
    'Propose changes to who it is: name, chat name, greeting, purpose, audience.',
  set_answer_style:
    'Propose changes to how it answers: tone, instructions, languages, model.',
  set_hours_and_contact:
    'Propose changes to opening hours and how people reach a person.',
  set_topics_and_rules: 'Propose topics to avoid and the owner’s own rules.',
  set_chat_page: 'Propose changes to the chat page and channel messages.',
  set_access: 'Propose who can chat (always a confirm card).',
  set_ai_and_costs:
    'Propose privacy, models or a spending limit (always a confirm card; a limit only as the exact amount the author named, one card each).',
  set_safety_settings:
    'Propose safety and privacy settings (always a confirm card; loosening is the owner’s).',
  edit_knowledge: 'Propose changes to the notes it knows.',
  set_status: 'Propose pausing or resuming it (never the first go-live).',
  set_exact_answer: 'Propose adding, changing or removing one exact answer.',
  set_list:
    'Propose one change to a list’s rules or settings, not its entries.',
  set_test_questions:
    'Propose adding, changing or removing one saved test question.',
  manage_team:
    'Propose inviting, changing a role or removing someone (never above your own role).',
  // COPY: needs approval (Good Bots phase 2)
  propose_changes:
    'Propose several settings as one card, such as a first draft; approved together, all or nothing, with one Undo.',
  set_quick_replies:
    'Propose adding, rewording, switching off or removing one quick reply (not on a live good bot).',
  fix_learned_fact:
    'Propose correcting one detail it learned (not on a live good bot).',
  set_media_when:
    'Propose when one item in What it can send goes out (waits for Apply on a live good bot).',
  set_helplines:
    'Propose the helpline numbers crisis replies give, as the person typed them (always a confirm card).',
  refuse:
    'Say plainly what it can’t do and why (crisis floor, locked rules, access).',
  open_screen:
    'Open the screen where the person does it, pre-filled where possible.',
};

const available = (
  needs: keyof BuilderFeatures | undefined,
  features: BuilderFeatures,
): boolean => !needs || Boolean(features[needs]);

/** The field's one line for `read_config`. */
export function fieldAbout(name: string): string | undefined {
  return FIELD_GUIDE[name]?.about;
}

/**
 * The short index for the copilot's cached system block: the topics, the purposes on this
 * platform and the features switched on or off. Detail is one `explain_builder` call away.
 */
export function builderIndex(features: BuilderFeatures): string {
  const topics = Object.entries(TOPIC_GUIDE)
    .filter(([, t]) => available(t.needs, features))
    .map(([id, t]) => `${id} (${t.title})`)
    .join('; ');
  const purposes = Object.entries(PURPOSE_GUIDE)
    .filter(([, p]) => available(p.needs, features))
    .map(([id, p]) => `${id}: ${p.about}`)
    .join('\n- ');
  const on = (flag: boolean) => (flag ? 'on' : 'off');
  return [
    'THE BUILDER (you know all of it; authors don’t, so suggest the right control for what they want):',
    '- Each message: crisis checks first (their fixed reply always wins), then the agent answers from knowledge, following purpose, instructions, tone and the safety pack; code checks every reply.',
    '- Before go-live changes apply at once with Undo; after go-live answer-shaping changes wait for Apply.',
    '- Its success measure (successMeasure: answered, booked or session finished) is what counts as a good conversation; aim your suggestions at it, never by making it guess or hand over less.',
    `- Purposes:\n- ${purposes}`,
    `- Topics you can explain in full with explain_builder: ${topics}.`,
    '- read_config gives each setting with a one-line guide; explain_builder field="<name>" gives when to use it and an example.',
    `- Switched on here: guided sessions ${on(features.sessions)}; session crisis follow-up ${on(features.sessionCrisis)}; session results ${on(features.sessionResults)}; session check-in ${on(features.sessionCheckIn)}; practice steps ${on(features.practiceStep)}${features.wallet ? '; AI and costs on' : ''}. Never offer a feature that is off; say it isn’t available yet.`,
  ].join('\n');
}

export type ExplainResult =
  | {
      ok: true;
      topic?: { id: string; title: string; text: string };
      field?: FieldGuide & { name: string };
    }
  | { ok: false; error: string; message: string; topics: string[] };

/** `explain_builder`: a topic, a field, or both, in full. */
export function explainBuilder(
  input: { topic?: unknown; field?: unknown },
  features: BuilderFeatures,
): ExplainResult {
  const topics = Object.entries(TOPIC_GUIDE)
    .filter(([, t]) => available(t.needs, features))
    .map(([id]) => id);
  const topicId = typeof input.topic === 'string' ? input.topic : '';
  const fieldName = typeof input.field === 'string' ? input.field : '';
  const topic =
    topicId && topics.includes(topicId)
      ? { id: topicId, ...TOPIC_GUIDE[topicId] }
      : undefined;
  const guide = fieldName ? FIELD_GUIDE[fieldName] : undefined;
  const field =
    guide && available(guide.needs, features)
      ? { name: fieldName, ...guide }
      : undefined;
  if (!topic && !field) {
    return {
      ok: false,
      error: 'unknown_topic',
      message:
        topicId || fieldName
          ? `There is nothing to explain for "${topicId || fieldName}" on this platform.`
          : 'Name a topic or a field.',
      topics,
    };
  }
  return {
    ok: true,
    ...(topic
      ? { topic: { id: topic.id, title: topic.title, text: topic.text } }
      : {}),
    ...(field ? { field } : {}),
  };
}

/** The topic ids `explain_builder` accepts (all of them; one switched off is refused politely). */
export const TOPIC_IDS = Object.keys(TOPIC_GUIDE);
