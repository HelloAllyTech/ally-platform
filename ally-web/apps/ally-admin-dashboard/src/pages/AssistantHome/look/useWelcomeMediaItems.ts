import { useMemo } from "react";

import { useGetMediaLibraryQuery } from "@api";

import { sendableFile } from "./StartCardsEditor";

import type { WelcomeMedia } from "../../../botPage/types";

/** One item of "What it can send" (MM1's `ChatbotMediaItem`) the welcome may show. */
export interface WelcomeMediaChoice extends WelcomeMedia {
  id: string;
}

/**
 * CP1: the images and sounds of "What it can send" (MM1's library) the welcome can show: switched
 * on and published, image or audio only. The preview draws a photo from its short-lived thumbnail;
 * the page itself gets its own link from ally-be.
 */
export const useWelcomeMediaItems = (botId: string): WelcomeMediaChoice[] => {
  const { data } = useGetMediaLibraryQuery(botId);
  return useMemo(
    () =>
      (data?.items ?? []).flatMap(item =>
        (item.kind === "image" || item.kind === "audio") && sendableFile(item)
          ? [
              {
                id: item.id,
                kind: item.kind,
                title: item.title,
                url: item.thumbUrl ?? "",
                alt: item.altText,
                caption: item.caption,
                durationSec: item.file.durationSec,
                width: item.file.width,
                height: item.file.height,
              },
            ]
          : [],
      ),
    [data],
  );
};
