import { useCallback, useEffect, useRef, useState } from "react";

import { Room, RoomEvent, Track } from "livekit-client";

import {
  clockEnd,
  clockLive,
  clockPause,
  clockResume,
  IDLE_CLOCK,
  type CallClock,
} from "./labCall";
import {
  addActivity,
  encodeControl,
  parseLabPacket,
  ROLEPLAY_LAB_TOPIC,
  SEGMENT_ID_ATTRIBUTE,
  TRANSCRIPTION_TOPIC,
  upsertCaption,
  type CaptionLine,
  type LabActivity,
  type LabCoachInfo,
  type LabControl,
  type LabVoiceInfo,
  type Speaker,
} from "./labProtocol";

import type { LabCallRoleplay } from "./types";
import type { Participant, TextStreamReader } from "livekit-client";

/**
 * idle: choosing a roleplay. starting: ally-be is opening the room. connecting: joining it.
 * waiting: in the room, the roleplay not yet. live: talking. ended: the room is closed.
 */
export type LabPhase = "idle" | "starting" | "connecting" | "waiting" | "live" | "ended";
export type LabError = "start" | "microphone" | "noShow" | "connection";

/** How long the tab waits for the roleplay worker to join before giving up. */
export const AGENT_JOIN_TIMEOUT_MS = 30_000;

/** The attribute a LiveKit agent sets to `listening`, `thinking` or `speaking`. */
export const AGENT_STATE_ATTRIBUTE = "lk.agent.state";

const ACTIVE: LabPhase[] = ["starting", "connecting", "waiting", "live"];

export interface LabStartOptions {
  language?: string;
  /** The microphone picked on the join screen; the browser's default when missing. */
  microphoneId?: string;
}

/**
 * What the app's start call returns: the room to join, and whatever it knows that the screens
 * show (the admin Lab's run reference, a counselor's scenario session).
 */
export interface LabCallStarted<R extends LabCallRoleplay = LabCallRoleplay> {
  token: string;
  serverUrl: string;
  /** The server's copy of the roleplay, laid over the one the call was started with. */
  roleplay?: Partial<R>;
  /** The admin Lab's run (`LAB-001-R12`). */
  run?: { id: string; ref: string } | null;
  /** A counselor's scenario session, for the results. */
  sessionId?: string | null;
}

/** Thrown by a start call to show the server's own words (e.g. "being updated"). */
export class LabStartError extends Error {}

export interface UseLabCallSession<R extends LabCallRoleplay = LabCallRoleplay> {
  phase: LabPhase;
  error: LabError | null;
  /** The server's words when the start was refused with a reason; else null. */
  errorDetail: string | null;
  /** A counselor's scenario session, once started. */
  sessionId: string | null;
  /** The worker left first: the roleplay (or its time limit) ended the session. */
  endedByRoleplay: boolean;
  room: Room | null;
  roleplay: R | null;
  /** The run ally-be recorded for this session (`LAB-001-R12`), once it has started. */
  run: { id: string; ref: string } | null;
  captions: CaptionLine[];
  activity: LabActivity[];
  report: Record<string, unknown> | null;
  micEnabled: boolean;
  /** The microphone being sent, for a level meter; null while off or not yet on. */
  micTrack: MediaStreamTrack | null;
  /** The character is talking (its agent state, else LiveKit's active speakers). */
  characterSpeaking: boolean;
  /** The call is paused: the microphone is off and the character waits. */
  paused: boolean;
  /** The coach is on: hidden, it makes no notes until it is shown again. */
  coachEnabled: boolean;
  /** The coach as the worker offers it for this call; null until it says (or an older worker). */
  coach: LabCoachInfo | null;
  /** The voice the character speaks in, as the worker says; null until it does. */
  voice: LabVoiceInfo | null;
  /** The call's clock: counts up from when the character joined, stopped while paused. */
  clock: CallClock;
  start: (roleplay: R, options?: LabStartOptions) => Promise<void>;
  stop: () => Promise<void>;
  toggleMic: () => Promise<void>;
  togglePause: () => Promise<void>;
  setCoachEnabled: (enabled: boolean) => void;
  /** Back to the catalog, once a session has ended. */
  reset: () => void;
}

/** Tell the worker something on the Lab's topic. A lost packet is never worth an error. */
const sendControl = (room: Room, control: LabControl) => {
  try {
    void room.localParticipant
      .publishData(encodeControl(control), { reliable: true, topic: ROLEPLAY_LAB_TOPIC })
      .catch(() => undefined);
  } catch {
    // The room is closing.
  }
};

/** The microphone track the room is sending, if any. */
const microphoneTrack = (room: Room): MediaStreamTrack | null => {
  try {
    return (
      room.localParticipant.getTrackPublication?.(Track.Source.Microphone)?.track
        ?.mediaStreamTrack ?? null
    );
  } catch {
    return null;
  }
};

/**
 * One Lab call (the admin Lab's, or a counselor's): ask ally-be for a room, join it with the microphone on,
 * and fold what the worker sends (captions, activity, report) into state. The tab can pause and
 * resume the call and hide or show the coach; each sends the worker a control packet.
 *
 * The room is joined from `start`, which runs on a click (Join call): never from an effect, so
 * StrictMode's double mount cannot open or abort a connection (see hooks/useLiveKitRoom.ts).
 */
export const useLabCallSession = <R extends LabCallRoleplay = LabCallRoleplay>({
  startSession,
  createRoom = () => new Room(),
}: {
  /** Ask the app's backend for a room; throw (a LabStartError to show its words) to refuse. */
  startSession: (roleplay: R, options: LabStartOptions) => Promise<LabCallStarted<R>>;
  createRoom?: () => Room;
}): UseLabCallSession<R> => {
  const [phase, setPhaseState] = useState<LabPhase>("idle");
  const [error, setError] = useState<LabError | null>(null);
  const [errorDetail, setErrorDetail] = useState<string | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [endedByRoleplay, setEndedByRoleplay] = useState(false);
  const [room, setRoom] = useState<Room | null>(null);
  const [roleplay, setRoleplay] = useState<R | null>(null);
  const [run, setRun] = useState<{ id: string; ref: string } | null>(null);
  const [captions, setCaptions] = useState<CaptionLine[]>([]);
  const [activity, setActivity] = useState<LabActivity[]>([]);
  const [report, setReport] = useState<Record<string, unknown> | null>(null);
  const [micEnabled, setMicEnabled] = useState(false);
  const [micTrack, setMicTrack] = useState<MediaStreamTrack | null>(null);
  const [agentState, setAgentState] = useState<string | null>(null);
  const [remoteTalking, setRemoteTalking] = useState(false);
  const [paused, setPausedState] = useState(false);
  const [coachEnabled, setCoachEnabledState] = useState(true);
  const [coach, setCoach] = useState<LabCoachInfo | null>(null);
  const [voice, setVoice] = useState<LabVoiceInfo | null>(null);
  const [clock, setClock] = useState<CallClock>(IDLE_CLOCK);

  const roomRef = useRef<Room | null>(null);
  const phaseRef = useRef<LabPhase>("idle");
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pausedRef = useRef(false);
  const coachEnabledRef = useRef(true);
  /** Whether the microphone was on when the call was paused, so Resume can put it back. */
  const micBeforePauseRef = useRef(true);

  const setPhase = useCallback((next: LabPhase) => {
    phaseRef.current = next;
    setPhaseState(next);
  }, []);

  const setPaused = useCallback((next: boolean) => {
    pausedRef.current = next;
    setPausedState(next);
  }, []);

  const goLive = useCallback(() => {
    setPhase("live");
    setClock(clockLive(Date.now()));
  }, [setPhase]);

  const clearTimer = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
  }, []);

  // Leaving the page leaves the room; the worker then ends the session.
  useEffect(
    () => () => {
      clearTimer();
      void roomRef.current?.disconnect();
    },
    [clearTimer],
  );

  const start = useCallback(
    async (chosen: R, options: LabStartOptions = {}) => {
      if (ACTIVE.includes(phaseRef.current)) return;
      setError(null);
      setErrorDetail(null);
      setSessionId(null);
      setEndedByRoleplay(false);
      setCaptions([]);
      setActivity([]);
      setReport(null);
      setRoleplay(chosen);
      setRun(null);
      setAgentState(null);
      setRemoteTalking(false);
      setPaused(false);
      coachEnabledRef.current = true;
      setCoachEnabledState(true);
      setCoach(null);
      setVoice(null);
      setClock(IDLE_CLOCK);
      setPhase("starting");

      let session: LabCallStarted<R>;
      try {
        session = await startSession(chosen, options);
      } catch (failure) {
        setError("start");
        setErrorDetail(failure instanceof LabStartError ? failure.message || null : null);
        setPhase("idle");
        return;
      }
      // The server's copy over the one the call started with; keep what only the tab had.
      setRoleplay(prev => ({ ...(prev ?? chosen), ...(session.roleplay ?? {}) }) as R);
      setRun(session.run ?? null);
      setSessionId(session.sessionId ?? null);

      const lab = createRoom();
      roomRef.current = lab;
      setRoom(lab);
      const isCurrent = () => roomRef.current === lab;
      const isCharacter = (participant?: Participant) =>
        !!participant && participant.identity !== lab.localParticipant.identity;

      const readCaption = async (reader: TextStreamReader, speaker: Speaker) => {
        const id = reader.info.attributes?.[SEGMENT_ID_ATTRIBUTE] ?? reader.info.id;
        try {
          if (speaker === "you") {
            // The player's captions come whole, each one a better guess than the last.
            const text = await reader.readAll();
            if (isCurrent()) {
              setCaptions(prev => upsertCaption(prev, { id, speaker, text, mode: "replace" }));
            }
            return;
          }
          // The character's come in pieces, in step with its voice.
          for await (const piece of reader) {
            if (!isCurrent()) return;
            setCaptions(prev => upsertCaption(prev, { id, speaker, text: piece, mode: "append" }));
          }
        } catch {
          // A dropped caption is not worth interrupting the session for.
        }
      };

      const readAgentState = (participant?: Participant) => {
        const value = participant?.attributes?.[AGENT_STATE_ATTRIBUTE];
        if (isCurrent() && isCharacter(participant) && value) setAgentState(value);
      };

      lab.on(RoomEvent.DataReceived, (payload, _participant, _kind, topic) => {
        if (topic !== ROLEPLAY_LAB_TOPIC || !isCurrent()) return;
        const packet = parseLabPacket(payload);
        if (!packet) return;
        if (packet.type === "hello") {
          // The worker's manifest, over the catalog's richer copy (focus skills, portrait…).
          setRoleplay(
            prev =>
              ({
                ...(prev ?? packet.roleplay),
                ...packet.roleplay,
                ...(packet.brief ? { brief: packet.brief } : {}),
              }) as R,
          );
          setVoice(packet.voice ?? null);
          setCoach(packet.coach ?? null);
        } else if (packet.type === "activity") {
          const { seq, t, agent, kind, text, data } = packet;
          setActivity(prev => addActivity(prev, { seq, t, agent, kind, text, data }));
        } else {
          setReport(packet.data);
        }
      });
      lab.registerTextStreamHandler(TRANSCRIPTION_TOPIC, (reader, participant) => {
        const speaker =
          participant.identity === lab.localParticipant.identity ? "you" : "character";
        void readCaption(reader, speaker);
      });
      lab.on(RoomEvent.ParticipantConnected, participant => {
        if (!isCurrent()) return;
        readAgentState(participant);
        // The coach was hidden before the character joined: tell it now.
        if (!coachEnabledRef.current) sendControl(lab, { action: "coach", enabled: false });
        if (phaseRef.current !== "waiting") return;
        clearTimer();
        goLive();
      });
      lab.on(RoomEvent.ParticipantAttributesChanged, (_changed, participant) =>
        readAgentState(participant),
      );
      lab.on(RoomEvent.ActiveSpeakersChanged, (speakers: Participant[]) => {
        if (isCurrent()) setRemoteTalking(speakers.some(isCharacter));
      });
      lab.on(RoomEvent.ParticipantDisconnected, () => {
        // The worker leaves when the roleplay ends the session (or its time is up).
        if (!isCurrent() || lab.remoteParticipants.size > 0) return;
        if (phaseRef.current === "live") setEndedByRoleplay(true);
        void lab.disconnect();
      });
      lab.on(RoomEvent.Disconnected, () => {
        if (!isCurrent()) return;
        clearTimer();
        setMicEnabled(false);
        setMicTrack(null);
        setPaused(false);
        setAgentState(null);
        setRemoteTalking(false);
        setClock(prev => clockEnd(prev, Date.now()));
        setPhase("ended");
      });

      setPhase("connecting");
      try {
        await lab.connect(session.serverUrl, session.token);
      } catch {
        if (isCurrent()) {
          setError("connection");
          setPhase("ended");
        }
        return;
      }
      try {
        // Joined from a click, so the browser lets the character's voice play.
        await lab.startAudio();
      } catch {
        // Audio unlocks on the next click instead.
      }
      try {
        if (options.microphoneId) {
          await lab.localParticipant.setMicrophoneEnabled(true, {
            deviceId: options.microphoneId,
          });
        } else {
          await lab.localParticipant.setMicrophoneEnabled(true);
        }
        setMicEnabled(true);
        setMicTrack(microphoneTrack(lab));
      } catch {
        setError("microphone");
        await lab.disconnect();
        return;
      }
      if (!isCurrent() || phaseRef.current === "ended") return;
      if (lab.remoteParticipants.size > 0) {
        lab.remoteParticipants.forEach(participant => readAgentState(participant));
        goLive();
        return;
      }
      setPhase("waiting");
      timerRef.current = setTimeout(() => {
        if (!isCurrent() || phaseRef.current !== "waiting") return;
        setError("noShow");
        void lab.disconnect();
      }, AGENT_JOIN_TIMEOUT_MS);
    },
    [clearTimer, createRoom, goLive, setPaused, setPhase, startSession],
  );

  const stop = useCallback(async () => {
    clearTimer();
    await roomRef.current?.disconnect();
  }, [clearTimer]);

  const toggleMic = useCallback(async () => {
    const lab = roomRef.current;
    // Paused, the microphone stays off until Resume.
    if (!lab || pausedRef.current) return;
    const next = !lab.localParticipant.isMicrophoneEnabled;
    try {
      await lab.localParticipant.setMicrophoneEnabled(next);
      setMicEnabled(next);
      setMicTrack(next ? microphoneTrack(lab) : null);
    } catch {
      setError("microphone");
    }
  }, []);

  const togglePause = useCallback(async () => {
    const lab = roomRef.current;
    if (!lab || phaseRef.current !== "live") return;
    const next = !pausedRef.current;
    setPaused(next);
    setClock(prev => (next ? clockPause(prev, Date.now()) : clockResume(prev, Date.now())));
    sendControl(lab, { action: next ? "pause" : "resume" });
    try {
      if (next) {
        micBeforePauseRef.current = lab.localParticipant.isMicrophoneEnabled;
        if (micBeforePauseRef.current) await lab.localParticipant.setMicrophoneEnabled(false);
        setMicEnabled(false);
        setMicTrack(null);
      } else if (micBeforePauseRef.current) {
        await lab.localParticipant.setMicrophoneEnabled(true);
        setMicEnabled(true);
        setMicTrack(microphoneTrack(lab));
      }
    } catch {
      setError("microphone");
    }
  }, [setPaused]);

  const setCoachEnabled = useCallback((enabled: boolean) => {
    if (coachEnabledRef.current === enabled) return;
    coachEnabledRef.current = enabled;
    setCoachEnabledState(enabled);
    const lab = roomRef.current;
    if (lab && ACTIVE.includes(phaseRef.current)) sendControl(lab, { action: "coach", enabled });
  }, []);

  const reset = useCallback(() => {
    if (ACTIVE.includes(phaseRef.current)) return;
    roomRef.current = null;
    setRoom(null);
    setRoleplay(null);
    setRun(null);
    setError(null);
    setErrorDetail(null);
    setSessionId(null);
    setEndedByRoleplay(false);
    setCaptions([]);
    setActivity([]);
    setReport(null);
    setCoach(null);
    setVoice(null);
    setClock(IDLE_CLOCK);
    setPhase("idle");
  }, [setPhase]);

  return {
    phase,
    error,
    errorDetail,
    sessionId,
    endedByRoleplay,
    room,
    roleplay,
    run,
    captions,
    activity,
    report,
    micEnabled,
    micTrack,
    characterSpeaking: agentState ? agentState === "speaking" : remoteTalking,
    paused,
    coachEnabled,
    coach,
    voice,
    clock,
    start,
    stop,
    toggleMic,
    togglePause,
    setCoachEnabled,
    reset,
  };
};
