/**
 * The Lab call screens, shared by the admin Roleplay Lab and the helpline's Lab roleplays:
 * join (portrait, brief, focus skills, microphone check), call (portrait tile, transcript,
 * mute, pause/resume, coach with an unread dot, overview, end with confirm, elapsed time) and
 * the pieces the results screens are built from. "Behind the scenes" is offered only where the
 * app asks for it (the admin Lab); a counselor's room never even receives it.
 */
export * from "./types";
export * from "./strings";
export * from "./labProtocol";
export * from "./labCall";
export * from "./useCallMedia";
export * from "./useLabCallSession";
export * from "./CallIcons";
export * from "./LabCallPanels";
export * from "./LabPortrait";
export * from "./CallOverview";
export * from "./JoinScreen";
export * from "./CallScreen";
