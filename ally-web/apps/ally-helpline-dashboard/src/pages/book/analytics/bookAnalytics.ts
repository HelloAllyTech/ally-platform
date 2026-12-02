/**
 * Analytics for the Handbook reader (PLAN §14): which parts of the reader people
 * use, never what they read, searched for or wrote.
 *
 *  - No query text (search sends only how many results there were), no note or
 *    highlight text, no feedback text, no reading-setting values beyond the depth
 *    choice (a two-way switch the product decisions turn on).
 *  - Properties are ids, counts and coarse enums, declared in ANALYTICS_PROPS.
 *  - The reader is public, so these go through `captureEvent` (a plain function)
 *    rather than `useAnalytics`, which needs the signed-in app's providers.
 */
import { useCallback } from "react";

import {
  ANALYTICS_EVENTS,
  ANALYTICS_PROPS,
  type AnalyticsEventName,
} from "@constants/analyticsEvents";
import { captureEvent } from "@utils/analytics";

import { useBookData } from "../BookContext";
import { readAccount } from "../state/account";

type Props = Record<string, string | number | boolean | undefined>;

/** Sends one reader event, with the book and whether the reader is signed in. */
export const sendBookEvent = (slug: string, event: AnalyticsEventName, props: Props = {}): void => {
  try {
    captureEvent(event, {
      [ANALYTICS_PROPS.BOOK_SLUG]: slug,
      [ANALYTICS_PROPS.BOOK_SIGNED_IN]: !!readAccount(),
      ...props,
    });
  } catch {
    // Measurement must never get in the way of reading.
  }
};

export const useBookTrack = () => {
  const { slug } = useBookData();
  return useCallback(
    (event: AnalyticsEventName, props?: Props) => sendBookEvent(slug, event, props),
    [slug],
  );
};

export { ANALYTICS_EVENTS as BOOK_EVENTS, ANALYTICS_PROPS as BOOK_PROPS };
