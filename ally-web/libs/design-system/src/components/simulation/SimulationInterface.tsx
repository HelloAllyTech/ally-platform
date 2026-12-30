"use client";

import { FC, ReactNode, useEffect, useRef, useState, useMemo } from "react";

import {
  RoomAudioRenderer,
  useLocalParticipant,
  useRemoteParticipants,
} from "@livekit/components-react";
import { AnimatePresence, motion } from "framer-motion";
import { LogOut, Mic, RotateCw } from "lucide-react";

import { FEATURE_FLAGS_MAP, TEXT_CHAT_MAX_MESSAGE_LENGTH } from "@ally-ui-mono/shared";
import type {
  MicrophoneError,
  MicrophoneErrorKind,
  TextChatController,
} from "@ally-ui-mono/shared";

import { CallControlButton } from "../CallControlButton";
import { ParticipantCard } from "../ParticipantCard";
import { TextChatPanel } from "../TextChatPanel";
import { TurnState } from "../TurnIndicator";
import { ActorVideo } from "./ActorVideo";
import { SessionSidebar } from "./SessionSidebar";
import {
  SimulationEventType,
  ChecklistItem,
  ChecklistMode,
  StateInstruction,
  SimulationTranslations,
  SessionSidebarExtraTab,
  AgentTurnStatus,
} from "./types";

import type { SupervisorNoteType } from "../SupervisorNotes";

export enum RoomStatus {
  CONNECTED = "connected",
  CONNECTING = "connecting",
  DISCONNECTED = "disconnected",
  DISCONNECTING = "disconnecting",
  AGENT_JOINED = "agent_joined",
  /**
   * LiveKit is transparently re-establishing a dropped connection. Deliberately
   * NOT a loading or error state: the session is intact and the learner keeps
   * the live call UI, with a small pill saying what's happening. It matters
   * because data-channel packets (supervisor hints) are dropped while it lasts.
   */
  RECONNECTING = "reconnecting",
}

// Visual 3-2-1 countdown shown the moment this component mounts, matching the
// start-simulation audio cue which also starts unconditionally on mount
// (SimulationPage.tsx). One second per number, fixed length regardless of how
// long the room actually takes to connect — see COUNTDOWN_STEPS below.
const COUNTDOWN_STEPS = [3, 2, 1] as const;
const COUNTDOWN_STEP_MS = 1000;

export interface SimulationInterfaceProps {
  roomStatus: RoomStatus;
  roomData: any;
  events: SimulationEventType[];
  detectedEventIds?: string[];
  supervisorNotes?: SupervisorNoteType[];
  supervisorNotesEnabled?: boolean;
  /**
   * EXPERIMENTAL. This roleplay is allowed to show the AI actor's video over
   * its call card. Permission, not a promise: the agent has its own global
   * kill-switch and falls back to an audio-only session on any avatar failure,
   * so ActorVideo renders nothing until a track genuinely arrives. Default
   * false, which is every roleplay that has not opted in.
   */
  videoActorEnabled?: boolean;
  liveTabEnabled?: boolean;
  sidebarExtraTabs?: SessionSidebarExtraTab[];
  renderRichText?: (content: string) => ReactNode;
  isFocusMode: boolean;
  isMuted: boolean;
  isPaused?: boolean;
  pausedOffsetMs?: number;
  checklistMode?: ChecklistMode;
  checklistItems?: ChecklistItem[];
  isMicrophoneGranted: boolean;
  onEnableMicrophone: () => void;
  /**
   * A connection attempt genuinely failed (message from the failing connect).
   * Non-null means: stop pretending to connect and say so — see
   * renderConnectionFailedContent.
   */
  connectionError?: string | null;
  /**
   * The room connected but the browser refused the microphone. Its own state,
   * not a connectionError: the learner's network is fine and telling them to
   * check it sends them after the wrong problem.
   */
  microphoneError?: MicrophoneError | null;
  /** The room connected but no agent participant ever joined within the cap. */
  agentJoinTimedOut?: boolean;
  /** Start the whole connection attempt over. */
  onRetryConnection?: () => void;
  /** Leave the simulation entirely (back to the learner's own pages). */
  onExitSimulation?: () => void;
  /** Supervisor hints whose sequence numbers prove they never arrived. */
  missedSupervisorNoteCount?: number;
  agentTurnStatus?: AgentTurnStatus;
  score?: number;
  stateNames?: StateInstruction[];
  difficultyLevel?: string;
  startTime?: string;
  maxTimeSeconds?: number;
  translations?: SimulationTranslations;
  /**
   * Text-chat roleplay: the call cards are replaced by a chat panel driven by
   * `textChat`, and nothing here touches audio. Default false — every voice
   * session renders exactly as before.
   */
  isTextChat?: boolean;
  textChat?: TextChatController;
  /** The learner has ended the session; the chat composer locks. */
  isEndingSession?: boolean;
}

export const SimulationInterface: FC<SimulationInterfaceProps> = ({
  roomStatus,
  roomData,
  events,
  detectedEventIds,
  supervisorNotes = [],
  supervisorNotesEnabled = false,
  videoActorEnabled = false,
  liveTabEnabled = true,
  sidebarExtraTabs,
  renderRichText,
  isFocusMode,
  isMuted,
  isPaused = false,
  pausedOffsetMs = 0,
  checklistMode = ChecklistMode.OFF,
  checklistItems = [],
  isMicrophoneGranted,
  onEnableMicrophone,
  connectionError = null,
  microphoneError = null,
  agentJoinTimedOut = false,
  onRetryConnection,
  onExitSimulation,
  missedSupervisorNoteCount = 0,
  agentTurnStatus,
  score = 0,
  stateNames = [],
  difficultyLevel = "",
  startTime,
  maxTimeSeconds,
  translations,
  isTextChat = false,
  textChat,
  isEndingSession = false,
}) => {
  const { localParticipant } = useLocalParticipant();
  const remoteParticipants = useRemoteParticipants();
  const remoteParticipant = remoteParticipants?.[0];

  // `null` once the countdown has finished. Runs once on mount, unconditional
  // of connection/microphone state — same trigger as the audio cue — and
  // gates the switch into the live call UI below so the learner is never
  // shown (or expected to respond to) the agent before it completes, even if
  // the agent joins and starts speaking faster than 3 seconds.
  const [countdownStep, setCountdownStep] = useState<(typeof COUNTDOWN_STEPS)[number] | null>(
    COUNTDOWN_STEPS[0],
  );

  useEffect(() => {
    const timers = COUNTDOWN_STEPS.slice(1).map((step, index) =>
      setTimeout(() => setCountdownStep(step), (index + 1) * COUNTDOWN_STEP_MS),
    );
    timers.push(
      setTimeout(() => setCountdownStep(null), COUNTDOWN_STEPS.length * COUNTDOWN_STEP_MS),
    );
    return () => timers.forEach(clearTimeout);
  }, []);

  const isCountingDown = countdownStep !== null;

  // Once the call has actually been live, a reconnect must not throw the
  // learner back to a loading screen — so remember that it happened. Before
  // the agent ever joined there is nothing to preserve, and the connecting
  // copy is still the honest thing to show.
  const [hasBeenLive, setHasBeenLive] = useState(false);
  useEffect(() => {
    if (roomStatus === RoomStatus.AGENT_JOINED) setHasBeenLive(true);
  }, [roomStatus]);

  const isReconnecting = roomStatus === RoomStatus.RECONNECTING;
  // Two genuinely different failures, both of which used to render as
  // "Connecting…" forever. Kept separate because the fix a learner should try
  // differs: a failed connect is usually their network, a no-show agent is us.
  const hasConnectionFailure = !!connectionError || !!microphoneError || agentJoinTimedOut;

  // Debounce remote speaking to avoid flickering on natural pauses
  const [debouncedRemoteSpeaking, setDebouncedRemoteSpeaking] = useState(false);
  const remoteSpeakingTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    const isRemoteSpeaking = remoteParticipant?.isSpeaking || false;

    if (isRemoteSpeaking) {
      setDebouncedRemoteSpeaking(true);
      if (remoteSpeakingTimeoutRef.current) {
        clearTimeout(remoteSpeakingTimeoutRef.current);
        remoteSpeakingTimeoutRef.current = null;
      }
    } else {
      remoteSpeakingTimeoutRef.current = setTimeout(() => {
        setDebouncedRemoteSpeaking(false);
      }, 1500);
    }

    return () => {
      if (remoteSpeakingTimeoutRef.current) {
        clearTimeout(remoteSpeakingTimeoutRef.current);
      }
    };
  }, [remoteParticipant?.isSpeaking]);

  // Map agentTurnStatus from hook + LiveKit speaking into TurnState for each card
  const { remoteTurnState, localTurnState } = useMemo(() => {
    // While paused, both cards show "Paused" — the underlying speaking/thinking/
    // your-turn status is frozen and would otherwise be stale and misleading.
    if (isPaused) {
      return {
        remoteTurnState: TurnState.PAUSED,
        localTurnState: TurnState.PAUSED,
      };
    }

    const isLocalSpeaking = localParticipant?.isSpeaking || false;
    const isThinking = agentTurnStatus === "thinking";

    let remoteTurnState: TurnState = TurnState.IDLE;
    let localTurnState: TurnState = TurnState.IDLE;

    if (isThinking) {
      remoteTurnState = TurnState.THINKING;
    } else if (debouncedRemoteSpeaking) {
      remoteTurnState = TurnState.AI_SPEAKING;
      localTurnState = TurnState.USER_TURN_TO_LISTEN;
    } else if (isLocalSpeaking) {
      remoteTurnState = TurnState.AI_LISTENING;
      localTurnState = TurnState.IDLE;
    } else {
      remoteTurnState = TurnState.AI_LISTENING;
      localTurnState = TurnState.USER_TURN_TO_SPEAK;
    }

    return { remoteTurnState, localTurnState };
  }, [isPaused, agentTurnStatus, debouncedRemoteSpeaking, localParticipant?.isSpeaking]);

  const hasStateNames = stateNames.length > 0;
  const sessionReminders: string[] = roomData?.reminders ?? [];
  const sessionDescription: string | undefined = roomData?.description;
  const showSessionInfo = sessionReminders.length > 0 || !!sessionDescription;

  // The sidebar's stepper only needs actual stateNames — a timerMode-only
  // session with no other content shows no sidebar, since the timer display
  // itself now lives in the page header (SessionTimeBar), not here.
  const showSidebar =
    !isFocusMode &&
    (showSessionInfo ||
      hasStateNames ||
      (checklistMode !== ChecklistMode.OFF && checklistItems.length > 0) ||
      (checklistMode === ChecklistMode.OFF && events?.length > 0 && liveTabEnabled) ||
      // The Supervisor tab earns the sidebar on its own: it shows from the
      // start of the session, before any note has arrived.
      supervisorNotesEnabled === true ||
      // An extra tab earns the sidebar too: a preview whose only sidebar
      // content is the monologue should still get somewhere to put it.
      (sidebarExtraTabs?.length ?? 0) > 0);

  // The chat takes the call cards' place in the middle column; the sidebar,
  // header, timer and controls around it are the voice session's own.
  const renderTextChat = () => (
    <TextChatPanel
      messages={textChat?.messages ?? []}
      isClientTyping={
        // Either signal is enough: LiveKit's agent-state attribute, or the
        // worker's own thinking marker on the events channel.
        (textChat?.isClientTyping ?? false) || agentTurnStatus === "thinking"
      }
      onSend={text => textChat?.send(text)}
      onRetry={id => textChat?.retry(id)}
      clientName={roomData?.remoteParticipant?.name}
      clientAvatarUrl={roomData?.remoteParticipant?.coverImageUrl}
      disabled={isEndingSession || isReconnecting}
      maxLength={TEXT_CHAT_MAX_MESSAGE_LENGTH}
      labels={translations?.textChat}
    />
  );

  const renderConnectedContent = () => (
    <>
      {/* Not mounted until roomStatus/countdown both clear (see isCountingDown
          below): this is the earliest point the learner should be able to
          hear the agent. If the agent starts speaking mid-countdown, its
          opening words are inaudible rather than played early — a deliberate
          trade so the countdown can't be skipped by a fast agent join. A text
          chat has nothing to hear, and its early messages are held by the
          page-level chat state instead. */}
      {!isTextChat && <RoomAudioRenderer />}
      <div className="flex md:flex-row flex-col-reverse justify-between md:max-h-[calc(100dvh-220px)] lg:max-h-[calc(100dvh-280px)] gap-2 sm:gap-4 w-full h-full">
        {showSidebar && (
          <div
            data-testid="simulation-sidebar-column"
            className="order-3 md:order-2 flex flex-col gap-4 w-full md:w-[280px] lg:w-[320px] xl:w-[360px] shrink-0 h-full min-h-0 max-h-[35dvh] md:max-h-none"
          >
            <SessionSidebar
              reminders={sessionReminders}
              description={sessionDescription}
              stateNames={stateNames}
              difficultyLevel={difficultyLevel}
              score={score}
              startTime={startTime}
              maxTimeSeconds={roomData?.timerMode ? maxTimeSeconds : undefined}
              isPaused={isPaused}
              pausedOffsetMs={pausedOffsetMs}
              checklistMode={checklistMode}
              checklistItems={checklistItems}
              detectedEventIds={detectedEventIds}
              events={events}
              supervisorNotes={supervisorNotes}
              supervisorNotesEnabled={supervisorNotesEnabled}
              liveTabEnabled={liveTabEnabled}
              extraTabs={sidebarExtraTabs}
              renderRichText={renderRichText}
              translations={translations}
            />
          </div>
        )}

        {isTextChat ? (
          <div
            data-testid="simulation-middle-column"
            className="order-1 relative flex-1 min-w-0 h-full min-h-[320px]"
          >
            {renderTextChat()}
          </div>
        ) : (
          <div
            data-testid="simulation-middle-column"
            className="order-1 relative flex-1 min-w-0 h-full min-h-[240px]"
          >
            <ParticipantCard
              name={roomData?.remoteParticipant?.name ?? ""}
              imageUrl={roomData?.remoteParticipant?.coverImageUrl}
              speaking={remoteParticipant?.isSpeaking}
              turnState={FEATURE_FLAGS_MAP.TURN_INDICATOR_FLAG ? remoteTurnState : undefined}
              turnLabels={translations?.turnIndicator}
            />
            {/* Mounted only for a roleplay that opted in, so the track
              subscription inside it never runs for anyone else. Absolutely
              positioned over the card above (z-10) and under the self-view
              below (z-20), and it renders null until a track actually
              publishes — so an audio-only fallback simply leaves the card
              showing, with nothing for the learner to notice. */}
            {videoActorEnabled && <ActorVideo />}
            {/* Learner's own self-view: a small inlaid picture-in-picture bubble
              over the AI card, like a WhatsApp/Zoom video call, rather than an
              equal-size card of its own. */}
            <div
              data-testid="simulation-pip-self-view"
              className="absolute bottom-3 right-3 sm:bottom-4 sm:right-4 z-20 w-24 h-32 sm:w-28 sm:h-36 md:w-32 md:h-40 lg:w-36 lg:h-44 rounded-ds-card overflow-hidden border-2 border-ds-immersive-line shadow-ds-float"
            >
              <ParticipantCard
                name={roomData?.localParticipant?.name || "You"}
                imageUrl={roomData?.localParticipant?.coverImageUrl || undefined}
                speaking={localParticipant.isSpeaking}
                muted={isMuted}
                turnState={FEATURE_FLAGS_MAP.TURN_INDICATOR_FLAG ? localTurnState : undefined}
                turnLabels={translations?.turnIndicator}
                compact
              />
            </div>
          </div>
        )}
      </div>
    </>
  );

  const connectingText = useMemo(() => {
    if (roomStatus === RoomStatus.CONNECTED || roomStatus === RoomStatus.CONNECTING)
      return (
        translations?.waitingForAgent ??
        "Waiting for the agent to join, this could take a few seconds…"
      );
    if (!isMicrophoneGranted)
      return translations?.clickToAllow ?? "Click to allow microphone and join the session.";
    return translations?.connectingToSession ?? "Connecting to session...";
  }, [roomStatus, translations]);

  const renderPendingStartContent = () => (
    <div
      data-testid="simulation-interface-pending-start"
      className="flex flex-col items-center text-center gap-ds-4"
    >
      <p className="ds-type-h3 text-ds-immersive-ink">
        <span className="font-medium italic">{connectingText}</span>
      </p>
      <p className="ds-type-caption text-ds-immersive-muted">
        {translations?.microphonePromptBrowser ??
          "To start the simulation, please allow microphone permission from your browser."}
      </p>
      <CallControlButton
        icon={<Mic />}
        tone="active"
        onClick={onEnableMicrophone}
        label={translations?.allowMicrophone ?? "Allow microphone permission"}
      />
    </div>
  );

  const renderLoadingContent = () => (
    <div
      data-testid="simulation-interface-connecting"
      className="flex flex-col items-center text-center"
    >
      <p className="ds-type-h3 text-ds-immersive-ink">
        <span className="font-medium italic">{connectingText}</span>
      </p>
      <p className="ds-type-caption text-ds-immersive-muted">
        {isTextChat
          ? (translations?.textChat?.connectingHint ??
            "Your conversation will appear here as soon as it opens.")
          : (translations?.microphonePrompt ??
            "To start the simulation, please allow us to use your microphone.")}
      </p>
    </div>
  );

  /**
   * The honest failure state. Replaces the old behaviour where DISCONNECTED
   * was routed through renderLoadingContent, so a dead LiveKit server produced
   * the exact same "Connecting to session… allow microphone access" copy as a
   * healthy connect in progress — telling the learner to fix something that
   * was never the problem, forever.
   *
   * Deliberately distinct from renderPendingStartContent (the microphone
   * prompt, which is correct and still owns the permission case): this one is
   * role="alert", apologises, says which of the two things failed, and offers
   * both a retry and a way out of the page. Never a dead end.
   */
  const microphoneMessage = (kind: MicrophoneErrorKind): string => {
    switch (kind) {
      case "blocked":
        return (
          translations?.microphoneBlockedMessage ??
          "Your browser or computer is blocking the microphone for this site. Click the lock icon next to the web address and set Microphone to Allow. On Windows, also check Settings → Privacy → Microphone. Then try again."
        );
      case "notFound":
        return (
          translations?.microphoneNotFoundMessage ??
          "We couldn't find a microphone on this device. Plug in a headset or microphone, check it is selected in your computer's sound settings, then try again."
        );
      case "inUse":
        return (
          translations?.microphoneInUseMessage ??
          "Your microphone is busy, usually because another app such as Teams, Zoom or Meet is using it. Close those apps (or leave the call), then try again."
        );
      default:
        return (
          translations?.microphoneUnknownMessage ??
          "Your browser wouldn't let us use your microphone. Check that a microphone is connected and allowed for this site, then try again."
        );
    }
  };

  const renderConnectionFailedContent = () => {
    // Order matters: a failed connect makes the other two meaningless, and a
    // refused microphone is what actually broke a session the agent did join.
    const failureKind = connectionError
      ? "connect-failed"
      : microphoneError
        ? "microphone"
        : "agent-absent";
    const title =
      failureKind === "connect-failed"
        ? (translations?.connectionFailedTitle ?? "We couldn't connect you to this session")
        : failureKind === "microphone"
          ? (translations?.microphoneFailedTitle ?? "We couldn't use your microphone")
          : (translations?.agentNotJoinedTitle ?? "Your practice partner didn't join");
    const message =
      failureKind === "connect-failed"
        ? (translations?.connectionFailedMessage ??
          "Sorry — something went wrong setting up this roleplay. Check your internet connection and try again.")
        : failureKind === "microphone" && microphoneError
          ? microphoneMessage(microphoneError.kind)
          : (translations?.agentNotJoinedMessage ??
            "Sorry — we reached the session but no one picked up on the other side. Trying again usually sorts it.");
    const errorDetail = connectionError
      ? connectionError
      : microphoneError
        ? `${microphoneError.name}: ${microphoneError.message}`
        : null;

    return (
      <div
        data-testid="simulation-interface-connection-error"
        data-failure-kind={failureKind}
        role="alert"
        className="flex max-w-md flex-col items-center gap-ds-4 px-ds-4 text-center"
      >
        <p className="ds-type-h3 italic text-ds-immersive-ink">{title}</p>
        <p className="ds-type-body-compact text-ds-immersive-muted">{message}</p>
        <div className="flex flex-wrap items-center justify-center gap-ds-3">
          {onRetryConnection && (
            <CallControlButton
              icon={<RotateCw />}
              tone="active"
              data-testid="simulation-retry-connection"
              onClick={onRetryConnection}
              label={translations?.retryConnection ?? "Try again"}
            />
          )}
          {onExitSimulation && (
            <CallControlButton
              icon={<LogOut />}
              data-testid="simulation-exit-session"
              onClick={onExitSimulation}
              label={translations?.exitSimulation ?? "Leave this session"}
            />
          )}
        </div>
        {/* The underlying message, kept small: useless to most learners but the
            one thing that makes a bug report actionable. */}
        {!!errorDetail && (
          <p
            data-testid="simulation-connection-error-detail"
            className="ds-type-caption break-words text-ds-immersive-muted"
          >
            {errorDetail}
          </p>
        )}
      </div>
    );
  };

  /**
   * Non-blocking status pills over the live call. A transient reconnect is not
   * an error and must not take the session UI away — but it must not be
   * invisible either, since supervisor hints published while it lasts are lost.
   */
  const renderStatusPills = () => {
    if (!isReconnecting && missedSupervisorNoteCount <= 0) return null;
    return (
      <div className="absolute top-2 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center gap-2 pointer-events-none">
        {isReconnecting && (
          <div
            data-testid="simulation-reconnecting-pill"
            role="status"
            aria-live="polite"
            className="flex items-center gap-2 rounded-full bg-ds-immersive-surface px-ds-3 py-ds-1 ds-type-caption text-ds-immersive-ink shadow-ds-float"
          >
            <span
              aria-hidden
              className="h-2 w-2 rounded-full bg-ds-immersive-warning animate-pulse"
            />
            {translations?.reconnecting ?? "Reconnecting…"}
          </div>
        )}
        {missedSupervisorNoteCount > 0 && (
          <div
            data-testid="simulation-missed-hints-pill"
            role="status"
            aria-live="polite"
            className="rounded-full bg-ds-immersive-surface px-ds-3 py-ds-1 ds-type-caption text-ds-immersive-muted shadow-ds-float"
          >
            {translations?.missedSupervisorHints ??
              "Some supervisor hints may not have reached you"}
          </div>
        )}
      </div>
    );
  };

  // Fixed-length overlay, independent of connection progress: it always runs
  // the full 3 seconds it started with, whatever else is happening
  // underneath (mic prompt, connecting, or the agent already having joined).
  const renderCountdownContent = () => (
    <div
      data-testid="simulation-interface-countdown"
      role="status"
      aria-live="assertive"
      className="flex flex-col items-center text-center gap-4"
    >
      <AnimatePresence mode="wait">
        <motion.div
          key={countdownStep}
          initial={{ opacity: 0, scale: 0.6 }}
          animate={{ opacity: 1, scale: 1 }}
          exit={{ opacity: 0, scale: 1.3 }}
          transition={{ duration: 0.3, ease: [0.4, 0, 0.2, 1] }}
          className="flex items-center justify-center w-[120px] h-[120px] sm:w-[140px] sm:h-[140px] ds-type-display rounded-full border-2 border-ds-immersive-accent bg-ds-immersive-surface text-ds-immersive-ink"
        >
          {countdownStep}
        </motion.div>
      </AnimatePresence>
      <p className="ds-type-body-compact text-ds-immersive-muted">
        {translations?.simulationCountdownLabel ?? "Your simulation is about to begin…"}
      </p>
    </div>
  );

  const renderContent = () => {
    // Ahead of the countdown on purpose: "3… 2… 1… your simulation is about to
    // begin" over an attempt that has already failed is the same lie the
    // loading state used to tell, just prettier.
    if (hasConnectionFailure) return renderConnectionFailedContent();
    if (isCountingDown) return renderCountdownContent();
    if (!isMicrophoneGranted) return renderPendingStartContent();

    // Even if the agent already joined during the countdown, hold the switch
    // into the live call UI until the countdown above has fully played out —
    // isCountingDown covers that window, so by the time we reach here it's
    // safe to key purely off roomStatus.
    switch (roomStatus) {
      case RoomStatus.AGENT_JOINED:
        return renderConnectedContent();
      // A blip mid-call keeps the call on screen (with the pill above it); a
      // blip before the agent ever arrived has no call to keep.
      case RoomStatus.RECONNECTING:
        return hasBeenLive ? renderConnectedContent() : renderLoadingContent();
      case RoomStatus.CONNECTED:
      case RoomStatus.CONNECTING:
      case RoomStatus.DISCONNECTING:
      case RoomStatus.DISCONNECTED:
      default:
        return renderLoadingContent();
    }
  };

  return (
    <motion.div
      data-testid="simulation-interface"
      layout="position"
      transition={{ duration: 0.3, ease: [0.4, 0, 0.2, 1] }}
      className="w-full flex justify-center items-center flex-1 relative"
    >
      {renderStatusPills()}
      {renderContent()}
    </motion.div>
  );
};
