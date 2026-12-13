export const DEFAULT_ROOM_TTL = 3600;
export const MAX_PARTICIPANTS = 5;

/**
 * Ally guide voice rooms are named `guide-…` and served by their own agent
 * worker, never the roleplay one. The webhook handlers use this to leave them
 * alone: no roleplay agent dispatch, no scenario-session end handling.
 */
export const GUIDE_ROOM_PREFIX = 'guide-';

export const isGuideRoom = (roomName?: string | null): boolean =>
  !!roomName?.startsWith(GUIDE_ROOM_PREFIX);

/**
 * Roleplay Lab rooms are named `lab-…` (src/roleplay-lab). The roleplay worker
 * serves them, but with a code-authored roleplay instead of a scenario: no
 * scenario session exists, so the webhook handlers leave them alone.
 */
export const ROLEPLAY_LAB_ROOM_PREFIX = 'lab-';

export const isRoleplayLabRoom = (roomName?: string | null): boolean =>
  !!roomName?.startsWith(ROLEPLAY_LAB_ROOM_PREFIX);

/** Emitted (EventEmitter2) when a guide room finishes; payload `{ roomName }`. */
export const GUIDE_VOICE_ROOM_FINISHED_EVENT = 'guide.voice.room.finished';

export interface GuideVoiceRoomFinishedEventParams {
  roomName: string;
}
