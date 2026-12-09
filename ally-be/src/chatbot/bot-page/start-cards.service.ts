import { Injectable, Optional } from '@nestjs/common';
import { offeredListTools } from '../agent-tools/list-tools';
import { ListToolsService } from '../agent-tools/list-tools.service';
import type { Chatbot } from '../entity/chatbot.entity';
import { MediaLibraryService } from '../media/media-library.service';
import type { ChatbotSettingsOverride } from '../type/chatbot.type';
import {
  allStartCards,
  MAX_START_CARDS,
  START_CARD_BOUNDS,
  type StartCard,
  type StartCardsChoice,
} from './start-cards';

/** What a new chat shows: the cards, and whether "Talk to a person" is one of them. */
export interface PageStartCards {
  cards: StartCard[];
  person: boolean;
}

/**
 * The bot page's start cards: the automatic ones (what the assistant can do: its lists and files),
 * or the owner's own choice and order. A card whose list or file isn't available right now is left
 * out, never shown broken. Any failure shows no cards: the page keeps its questions.
 */
@Injectable()
export class StartCardsService {
  constructor(
    @Optional() private readonly listTools?: ListToolsService,
    @Optional() private readonly media?: MediaLibraryService,
  ) {}

  /** Every automatic card for this assistant, uncapped: what the owner chooses from. */
  async options(
    chatbot: Pick<Chatbot, 'id' | 'settings'>,
  ): Promise<StartCard[]> {
    const [lists, media] = await Promise.all([
      this.listTools?.lists(chatbot.id) ?? Promise.resolve([]),
      this.media?.offerFor(chatbot.id, null) ?? Promise.resolve([]),
    ]);
    // A page visitor always has a contact, so lists about a person are offered too.
    const offered = lists.length
      ? offeredListTools(lists, chatbot.settings as ChatbotSettingsOverride, {
          knowsPerson: true,
        }).definitions
      : [];
    return allStartCards({ lists, offered, media });
  }

  /** The cards a new chat on this page shows. */
  async forPage(
    chatbot: Pick<Chatbot, 'id' | 'settings'>,
    choice: StartCardsChoice | null | undefined,
  ): Promise<PageStartCards> {
    try {
      const options = await this.options(chatbot);
      if (!choice) {
        return { cards: options.slice(0, MAX_START_CARDS), person: true };
      }
      const cards: StartCard[] = [];
      for (const chosen of choice.cards.slice(0, START_CARD_BOUNDS.maxCards)) {
        if (chosen.type === 'own') {
          const { title, sub, send, icon } = chosen;
          cards.push({ kind: 'own', title, sub, send, icon });
        } else if (chosen.type === 'list') {
          const card = options.find((o) => 'key' in o && o.key === chosen.key);
          if (card) cards.push(card);
        } else {
          const card = await this.fileCard(chatbot.id, chosen.mediaId);
          if (card) cards.push(card);
        }
      }
      return { cards, person: choice.person };
    } catch {
      return { cards: [], person: true };
    }
  }

  /** A published, switched-on file, with a link to show a picture; null otherwise. */
  private async fileCard(
    chatbotId: string,
    mediaId: string,
  ): Promise<StartCard | null> {
    if (!this.media) return null;
    const item = await this.media.sendableById(chatbotId, mediaId);
    if (!item) return null;
    let image: string | null = null;
    if (item.kind === 'image') {
      const links = await this.media.links(item).catch(() => null);
      image = links?.page ?? links?.main ?? null;
    }
    return { kind: 'file', media: item.kind, title: item.title, image };
  }
}
