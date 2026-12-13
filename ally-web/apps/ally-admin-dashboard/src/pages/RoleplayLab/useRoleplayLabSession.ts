import { useCallback, useEffect, useRef, useState } from "react";

import { Room, RoomEvent } from "livekit-client";

import { useStartRoleplayLabSessionMutation, type RoleplayLabRoleplay } from "@api";
import { LIVEKIT_CONFIG } from "@constants";

import {
  addActivity,
  parseLabPacket,
  ROLEPLAY_LAB_TOPIC,
  SEGMENT_ID_ATTRIBUTE,
  TRANSCRIPTION_TOPIC,
  upsertCaption,
  type CaptionLine,
  type LabActivity,
  type Speaker,
} from "./labProtocol";

import type { TextStreamReader } from "livekit-client";

/**
 * idle: choosing a roleplay. starting: ally-be is opening the room. connecting: joining it.
 * waiting: in the room, the roleplay not yet. live: talking. ended: the room is closed.
 */
export type LabPhase = "idle" | "starting" | "connecting" | "waiting" | "live" | "ended";
export type LabError = "start" | "microphone" | "noShow" | "connection";

/** How long the tab waits for the roleplay worker to join before giving up. */
export const AGENT_JOIN_TIMEOUT_MS = 30_000;

const ACTIVE: LabPhase[] = ["starting", "connecting", "waiting", "live"];

export interface UseRoleplayLabSession {
  phase: LabPhase;
  error: LabError | null;
  /** The worker left first: the roleplay (or its time limit) ended the session. */
  endedByRoleplay: boolean;
  room: Room | null;
  roleplay: RoleplayLabRoleplay | null;
  /** The run ally-be recorded for this session (`LAB-001-R12`), once it has started. */
  run: { id: string; ref: string } | null;
  captions: CaptionLine[];
  activity: LabActivity[];
  report: Record<string, unknown> | null;
  micEnabled: boolean;
  start: (roleplay: RoleplayLabRoleplay, language?: string) => Promise<void>;
  stop: () => Promise<void>;
  toggleMic: () => Promise<void>;
  /** Back to the catalog, once a session has ended. */
  reset: () => void;
}

/**
 * One Roleplay Lab session in the tab: ask ally-be for a room, join it with the microphone on,
 * and fold what the worker sends (captions, activity, report) into state.
 *
 * The room is joined from `start`, which runs on a click: never from an effect, so StrictMode's
 * double mount cannot open or abort a connection (see hooks/useLiveKitRoom.ts for that history).
 */
export const useRoleplayLabSession = ({
  createRoom = () => new Room(LIVEKIT_CONFIG),
}: { createRoom?: () => Room } = {}): UseRoleplayLabSession => {
  const [startSession] = useStartRoleplayLabSessionMutation();
  const [phase, setPhaseState] = useState<LabPhase>("idle");
  const [error, setError] = useState<LabError | null>(null);
  const [endedByRoleplay, setEndedByRoleplay] = useState(false);
  const [room, setRoom] = useState<Room | null>(null);
  const [roleplay, setRoleplay] = useState<RoleplayLabRoleplay | null>(null);
  const [run, setRun] = useState<{ id: string; ref: string } | null>(null);
  const [captions, setCaptions] = useState<CaptionLine[]>([]);
  const [activity, setActivity] = useState<LabActivity[]>([]);
  const [report, setReport] = useState<Record<string, unknown> | null>(null);
  const [micEnabled, setMicEnabled] = useState(false);

  const roomRef = useRef<Room | null>(null);
  const phaseRef = useRef<LabPhase>("idle");
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const setPhase = useCallback((next: LabPhase) => {
    phaseRef.current = next;
    setPhaseState(next);
  }, []);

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
    async (chosen: RoleplayLabRoleplay, language?: string) => {
      if (ACTIVE.includes(phaseRef.current)) return;
      setError(null);
      setEndedByRoleplay(false);
      setCaptions([]);
      setActivity([]);
      setReport(null);
      setRoleplay(chosen);
      setRun(null);
      setPhase("starting");

      let session;
      try {
        session = await startSession({ roleplayId: chosen.id, language }).unwrap();
      } catch {
        setError("start");
        setPhase("idle");
        return;
      }
      setRoleplay(session.roleplay);
      setRun(session.runId ? { id: session.runId, ref: session.runRef } : null);

      const lab = createRoom();
      roomRef.current = lab;
      setRoom(lab);
      const isCurrent = () => roomRef.current === lab;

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

      lab.on(RoomEvent.DataReceived, (payload, _participant, _kind, topic) => {
        if (topic !== ROLEPLAY_LAB_TOPIC || !isCurrent()) return;
        const packet = parseLabPacket(payload);
        if (!packet) return;
        if (packet.type === "hello") {
          setRoleplay(packet.roleplay);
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
      lab.on(RoomEvent.ParticipantConnected, () => {
        if (!isCurrent() || phaseRef.current !== "waiting") return;
        clearTimer();
        setPhase("live");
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
        await lab.localParticipant.setMicrophoneEnabled(true);
        setMicEnabled(true);
      } catch {
        setError("microphone");
        await lab.disconnect();
        return;
      }
      if (!isCurrent() || phaseRef.current === "ended") return;
      if (lab.remoteParticipants.size > 0) {
        setPhase("live");
        return;
      }
      setPhase("waiting");
      timerRef.current = setTimeout(() => {
        if (!isCurrent() || phaseRef.current !== "waiting") return;
        setError("noShow");
        void lab.disconnect();
      }, AGENT_JOIN_TIMEOUT_MS);
    },
    [clearTimer, createRoom, setPhase, startSession],
  );

  const stop = useCallback(async () => {
    clearTimer();
    await roomRef.current?.disconnect();
  }, [clearTimer]);

  const toggleMic = useCallback(async () => {
    const lab = roomRef.current;
    if (!lab) return;
    const next = !lab.localParticipant.isMicrophoneEnabled;
    try {
      await lab.localParticipant.setMicrophoneEnabled(next);
      setMicEnabled(next);
    } catch {
      setError("microphone");
    }
  }, []);

  const reset = useCallback(() => {
    if (ACTIVE.includes(phaseRef.current)) return;
    roomRef.current = null;
    setRoom(null);
    setRoleplay(null);
    setRun(null);
    setError(null);
    setEndedByRoleplay(false);
    setCaptions([]);
    setActivity([]);
    setReport(null);
    setPhase("idle");
  }, [setPhase]);

  return {
    phase,
    error,
    endedByRoleplay,
    room,
    roleplay,
    run,
    captions,
    activity,
    report,
    micEnabled,
    start,
    stop,
    toggleMic,
    reset,
  };
};
