import type { WelcomeMedia } from "../../../botPage/types";

/** One item of "What it can send" (MM1's `ChatbotMediaItem`) the welcome may show. */
export interface WelcomeMediaChoice extends WelcomeMedia {
  id: string;
}

/**
 * CP1: the images and sounds of "What it can send" (MM1's library) the welcome can show: active
 * and published, image or audio only. MM1 isn't merged yet, so there's no library to read and the
 * Look tab shows "Nothing yet". After the rebase this reads MM1's list query (and its signed
 * links); the shape is fixed in MM1-STEP0.md.
 */
export const useWelcomeMediaItems = (botId: string): WelcomeMediaChoice[] => {
  void botId;
  return [];
};
