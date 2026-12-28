import { randomUUID } from 'crypto';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { versionOf } from 'src/bot-draft/home/home-fields';
import {
  StartCardsInvalid,
  parseStartCardsChoice,
} from 'src/chatbot/bot-page/start-cards';
import type {
  CopilotPageDeps,
  CopilotPageView,
} from 'src/copilot-core/gateway/copilot-deps';

const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v ?? null));

const invalid = (message: string) =>
  new BadRequestException({ errorCode: 'invalid_value', message });

const DEFAULT_VIEW: CopilotPageView = {
  title: 'Chat with us',
  assistantName: 'Assistant',
  welcome: '',
  colour: null,
  bubble: 'brand',
  theme: 'light',
  startCards: null,
  startCardOptions: [],
  people: [],
};

/**
 * AF2 step 4: one eval run's chat page, made up, by the Share screen's own rules (start cards
 * checked as `saveBrand` checks them, the invite list only once the page is saved). Nothing here
 * reaches a real page or a real person.
 */
export class CopilotEvalPage implements CopilotPageDeps {
  private view: CopilotPageView;
  private readonly saved: boolean;
  private readonly initial: Record<string, string>;

  constructor(
    seed: (Partial<CopilotPageView> & { saved?: boolean }) | undefined,
    private readonly assertBot: (chatbotId: string) => void,
  ) {
    const { saved, ...rest } = seed ?? {};
    this.saved = saved !== false;
    this.view = { ...clone(DEFAULT_VIEW), ...clone(rest) };
    this.initial = this.parts();
  }

  private parts(): Record<string, string> {
    const { bubble, people, ...look } = this.view;
    return {
      chat_page_look: versionOf(look as never),
      website_bubble: versionOf({ bubble } as never),
      who_can_chat: versionOf(people.map((p) => p.value) as never),
    };
  }

  /** The parts the run changed, by lever: `chat_page_look`, `website_bubble`, `who_can_chat`. */
  changed(): string[] {
    const now = this.parts();
    return Object.keys(now).filter((k) => now[k] !== this.initial[k]);
  }

  read(chatbotId: string): Promise<CopilotPageView> {
    this.assertBot(chatbotId);
    return Promise.resolve(clone(this.view));
  }

  setWords(
    chatbotId: string,
    _userId: number,
    patch: { title?: string; assistantName?: string; welcome?: string },
  ): Promise<void> {
    this.assertBot(chatbotId);
    if (patch.welcome !== undefined && patch.welcome.length > 140)
      throw invalid('The welcome line can be up to 140 characters.');
    this.view = { ...this.view, ...patch };
    return Promise.resolve();
  }

  setLook(
    chatbotId: string,
    _userId: number,
    patch: {
      accent?: string;
      bubbleColour?: string;
      theme?: string;
      startCards?: unknown;
    },
  ): Promise<void> {
    this.assertBot(chatbotId);
    if (patch.accent !== undefined) this.view.colour = patch.accent;
    if (patch.bubbleColour !== undefined) this.view.bubble = patch.bubbleColour;
    if (patch.theme !== undefined) this.view.theme = patch.theme;
    if (patch.startCards !== undefined) {
      try {
        this.view.startCards = parseStartCardsChoice(patch.startCards);
      } catch (error) {
        if (error instanceof StartCardsInvalid) throw invalid(error.message);
        throw error;
      }
    }
    return Promise.resolve();
  }

  addPeople(chatbotId: string, _userId: number, emails: string[]) {
    this.assertBot(chatbotId);
    this.assertSaved();
    for (const value of emails) {
      if (this.view.people.some((p) => p.value === value)) continue;
      this.view.people.push({ id: randomUUID(), kind: 'email', value });
    }
    return Promise.resolve();
  }

  removePerson(chatbotId: string, _userId: number, entryId: string) {
    this.assertBot(chatbotId);
    this.assertSaved();
    this.view.people = this.view.people.filter((p) => p.id !== entryId);
    return Promise.resolve();
  }

  private assertSaved() {
    if (!this.saved) {
      throw new NotFoundException('Save the chat page first, then add people.');
    }
  }
}
