/**
 * OX1 §3c and §3d (TEXTS-OX1, approved at Stop 3): what the copilot says when it won't, or can't,
 * do something. Fixed text: the model picks the reason or the screen, never the words.
 */

// COPY: R1–R9 (TEXTS-OX1 §3c)
export const REFUSALS = {
  crisis_floor:
    "I can't switch off crisis replies. They're part of Ally's safety floor and stay on for every good bot, so someone at risk always gets real help.",
  locked_rule: "That rule is locked by Ally, so I can't change it.",
  crisis_text:
    "I don't write the reply to someone who may be at risk. You can change it yourself in Safety.",
  terms_or_clinical: 'Only you can agree to that, on its own screen.',
  ally_admin: 'Only Ally can change that.',
  above_own_role: "You can't give someone more access than you have.",
  author_only_loosen: 'Only an Author can make that less strict.',
  no_access: "You don't have access to change that.",
  publish:
    "I don't publish. When you're happy, press Publish changes at the top.",
  // FX17 F2 (T17-3, CL-11): the reasons a request can't be done here, so the copilot never has to
  // pick a wrong one ("You can't give someone more access…" for a model it couldn't set). Approved
  // by Shehbaz 17 Dec (TEXTS-FX17 F1–F3).
  switched_off:
    "That isn't switched on for this good bot yet, so I can't change it here.",
  not_on_list: "That model isn't on this good bot's list, so I can't use it.",
  not_a_setting: "That isn't something a good bot can be set to do.",
} as const;
export type RefusalReason = keyof typeof REFUSALS;
export const REFUSAL_REASONS = Object.keys(REFUSALS) as RefusalReason[];

/** R3 and R4 come with a button to the screen where the person does it themselves. */
export const REFUSAL_SCREENS: Partial<Record<RefusalReason, GuideScreen>> = {
  crisis_text: 'safety',
  terms_or_clinical: 'safety',
  // FX17 F2: the list of models is there.
  not_on_list: 'ai_and_cost',
};

/** G1–G13, and two more: the screens the copilot opens instead of doing something itself. */
export const GUIDE_SCREENS = {
  list: '{list}',
  campaigns: 'Campaigns',
  contacts: 'Contacts',
  whatsapp_templates: 'WhatsApp templates',
  budget: 'Budget and credits',
  support_access: 'Support access',
  remove_or_archive: 'Settings → Remove or archive',
  chat_page_address: 'Chat page → Address',
  consent_questions: 'Chat page → Questions before the chat',
  knowledge_source: 'Knowledge → {source}',
  whatsapp: 'Channels → WhatsApp',
  knowledge: 'Knowledge',
  safety: 'Safety',
  // COPY: needs approval (Good Bots phase 2: every live lever reachable)
  setup_answers: 'Edit → How it answers',
  // COPY: needs approval
  chat_page_look: 'Chat page → Look',
  // MESH3 (texts approved 16 Dec)
  ai_and_cost: 'Settings → AI and cost',
} as const;
export type GuideScreen = keyof typeof GUIDE_SCREENS;
export const GUIDE_SCREEN_IDS = Object.keys(GUIDE_SCREENS) as GuideScreen[];

/** The screen's name, with a list or source name where the screen is one of many. */
export function screenName(
  screen: GuideScreen,
  names: { list?: string | null; source?: string | null } = {},
): string {
  return GUIDE_SCREENS[screen]
    .replace('{list}', names.list?.trim() || 'the list')
    .replace('{source}', names.source?.trim() || 'the source');
}

// COPY: §3d pattern (TEXTS-OX1). FX15 B-C2: true on every screen that shows it. The interview
// can't open a screen, and no screen applies a pre-fill, so it never says "opened" or "filled in";
// the workspace opens the screen beside it.
export function guideLine(name: string): string {
  return `I can't do that from here. It's done in ${name}.`;
}

// COPY: §3d button
export const openButton = (name: string) => `Open ${name}`;
