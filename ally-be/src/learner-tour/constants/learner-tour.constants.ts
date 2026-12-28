import { TrackItemType } from 'src/track/type/track.type';

/**
 * Learner tours (OPP-0508): a short tour of the app on a learner's first visit
 * (`welcome`), and one the first time they open each kind of course item
 * (`item:QUIZ`, `item:ROLEPLAY`, …). The words live in the apps; the server
 * only remembers which tours a learner has seen, so a tour finished on the web
 * is not shown again in the app.
 */
export const WELCOME_TOUR_KEY = 'welcome';

export const itemTourKey = (type: TrackItemType): string => `item:${type}`;

export const LEARNER_TOUR_KEYS: readonly string[] = [
  WELCOME_TOUR_KEY,
  ...Object.values(TrackItemType).map(itemTourKey),
];

export const isLearnerTourKey = (value: string): boolean =>
  LEARNER_TOUR_KEYS.includes(value);
