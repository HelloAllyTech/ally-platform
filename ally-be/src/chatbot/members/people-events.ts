/**
 * FX2 R2: someone came off an assistant (its team, its page's list, or "Who can use it"). Billing
 * listens and frees any seat they held, so the place can go to someone else. Emitted after the
 * change is saved; a listener that fails never undoes it.
 */
export const PEOPLE_REMOVED_EVENT = 'chatbot.people.removed';

export interface PeopleRemovedEvent {
  chatbotId: string;
  /** Who made the change, when known. */
  actorUserId?: number | null;
}
