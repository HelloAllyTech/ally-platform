import { TrackItemType, UserRole } from "@types";

/**
 * Learner tours (OPP-0508). The server only remembers which tours a learner
 * has seen (`welcome`, `item:<TrackItemType>`); the words live here and in
 * the locale files under `learnerTour`.
 */
export const WELCOME_TOUR = "welcome";

export const itemTourKey = (type: TrackItemType | string): string => `item:${type}`;

export interface TourStep {
  title: string;
  body: string;
}

/** i18n key stems for each tour's cards, in order. */
const WELCOME_STEPS = ["welcome", "learn", "progress", "help"];
const ITEM_STEPS = ["what", "how"];

export const tourStepKeys = (tourKey: string): string[] | null => {
  if (tourKey === WELCOME_TOUR) {
    return WELCOME_STEPS.map(step => `learnerTour.welcome.${step}`);
  }
  const type = tourKey.startsWith("item:") ? tourKey.slice("item:".length) : "";
  if (!(Object.values(TrackItemType) as string[]).includes(type)) return null;
  return ITEM_STEPS.map(step => `learnerTour.item.${type}.${step}`);
};

// Anyone who also runs, reviews or supervises is not new to the app. Listed
// from the enum, not @constants, so a suite that mocks @constants still
// renders anything that asks.
const STAFF_ROLES: string[] = [
  UserRole.ADMIN,
  UserRole.HELPLINE_SUPERVISOR,
  UserRole.SIMULATION_REVIEWER,
  UserRole.SCRIBE_REVIEWER,
  UserRole.SUPER_ADMIN,
  UserRole.SUPER_DUPER_ADMIN,
  UserRole.MULTI_TENANT_ADMIN,
  UserRole.PLATFORM_ADMIN,
];

/** Tours are for learners only, for now: a learner role and no staff role. */
export const isLearnerOnly = (user?: { role?: UserRole; roles?: UserRole[] } | null): boolean => {
  const held: string[] = user?.roles?.length ? user.roles : user?.role ? [user.role] : [];
  return held.includes(UserRole.LEARNER) && !held.some(role => STAFF_ROLES.includes(role));
};
