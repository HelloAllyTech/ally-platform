/**
 * AF3-M: an **Open** link to the screen a fact came from, on any bot in scope. A path inside the
 * admin dashboard (never a full address); the panel opens it. Sections are AssistantHome's.
 */
export const OPEN_SCREENS = {
  overview: { section: 'overview' },
  conversations: { section: 'conversations' },
  tests: { section: 'checkup' },
  lists: { section: 'knowledge', part: 'lists' },
  knowledge: { section: 'knowledge', part: 'knows' },
  settings: { section: 'settings' },
  history: { section: 'history' },
} as const;

export type OpenScreen = keyof typeof OPEN_SCREENS;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function openLink(chatbotId: string, screen: OpenScreen = 'overview') {
  const target: { section: string; part?: string } = OPEN_SCREENS[screen];
  const id = UUID.test(chatbotId) ? chatbotId : encodeURIComponent(chatbotId);
  const part = target.part ? `&part=${target.part}` : '';
  return `/assistants/${id}?section=${target.section}${part}`;
}
