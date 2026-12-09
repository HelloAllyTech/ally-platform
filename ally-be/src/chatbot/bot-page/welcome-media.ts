import { Injectable, Optional } from '@nestjs/common';
import { MediaLibraryService } from '../media/media-library.service';

/**
 * CP1: the welcome's picture or sound comes from "What it can send", MM1's media library
 * (`chatbot_media`, `ChatbotMediaItem`; MM1-STEP0.md "For CP1"). The page stores only the item's
 * id (`brand.welcomeMediaId`) and never copies a file.
 *
 * This is the one seam between the two: CP1 asks for the published item and a link to show it.
 * MM1's `MediaLibraryService.liveItem` backs it once MM1 is merged (see `chatbot.module.ts`);
 * until then nothing is published, so every id resolves to null and the welcome shows no media.
 */
export const WELCOME_MEDIA_SOURCE = Symbol('WELCOME_MEDIA_SOURCE');

/** What the welcome can show. Only images and sound: the brief's "an image or a short audio greeting". */
export interface WelcomeMedia {
  id: string;
  kind: 'image' | 'audio';
  title: string;
  /** Signed for one hour, as MM1 signs chat page links. */
  url: string;
  /** Images: required by MM1. */
  alt: string | null;
  caption: string | null;
  durationSec: number | null;
  width: number | null;
  height: number | null;
}

export interface WelcomeMediaSource {
  /**
   * The published, switched-on item with a fresh link, or null (removed, off, never published, a
   * video or document, or another assistant's). Never throws for a missing item.
   */
  liveItem(chatbotId: string, mediaId: string): Promise<WelcomeMedia | null>;
}

/** Before MM1: no library, so no welcome media. */
export class NoWelcomeMedia implements WelcomeMediaSource {
  async liveItem(): Promise<WelcomeMedia | null> {
    return null;
  }
}

/** TEXTS-CP1 `owner.mediaGone`, word for word: refused when an id isn't a live image or sound. */
export const WELCOME_MEDIA_GONE =
  "That picture or sound was removed from What it can send, so it's no longer on your welcome.";

/**
 * The welcome's picture or sound from "What it can send": the published, switched-on item, with
 * a link signed for an hour (an image's page-size copy, else its file). Videos and documents
 * never show on the welcome.
 */
@Injectable()
export class LibraryWelcomeMedia implements WelcomeMediaSource {
  constructor(@Optional() private readonly media?: MediaLibraryService) {}

  async liveItem(
    chatbotId: string,
    mediaId: string,
  ): Promise<WelcomeMedia | null> {
    if (!this.media) return null;
    try {
      const item = await this.media.liveItem(chatbotId, mediaId);
      if (!item || (item.kind !== 'image' && item.kind !== 'audio')) {
        return null;
      }
      const links = await this.media.links(item);
      return {
        id: item.id,
        kind: item.kind,
        title: item.title,
        url: item.kind === 'image' ? (links.page ?? links.main) : links.main,
        alt: item.altText ?? null,
        caption: item.caption ?? null,
        durationSec: item.durationSec,
        width: item.width,
        height: item.height,
      };
    } catch {
      return null;
    }
  }
}
