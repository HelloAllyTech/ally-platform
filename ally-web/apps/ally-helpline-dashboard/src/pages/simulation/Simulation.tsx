import { useEffect, useMemo, useRef, useState } from "react";

import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router-dom";

import { SimulationPage } from "@ally-ui-mono/design-system";
import type { SimulationTranslations } from "@ally-ui-mono/design-system";
import { logger } from "@ally-ui-mono/shared";
import { getSimulationEvents } from "@ally-ui-mono/shared";
import { useEndSimulationMutation, useGetLatestDebriefPointsQuery } from "@api";
import { SimulationWarningIllustration } from "@assets";
import { ButtonVariant, ConfirmationDialog } from "@components";
import { ErrorBoundary } from "@components/error-boundary/ErrorBoundary";
import { buildCourseChatRoute, buildJourneyRoute, ROUTES } from "@constants";
import { useLiveKitRoom } from "@hooks";
import { RoomStatus } from "@types";
import { readTrackContext } from "@utils/trackContext";

export const Simulation = () => {
  const navigate = useNavigate();
  const { id, scenarioTitle } = useParams();
  const { t, i18n } = useTranslation();
  const [isBackConfirmOpen, setIsBackConfirmOpen] = useState(false);

  const simulationTranslations: SimulationTranslations = {
    mute: t("simulationPage.mute"),
    unmute: t("simulationPage.unmute"),
    pause: t("simulationPage.pause"),
    resume: t("simulationPage.resume"),
    pauseControlError: t("simulationPage.pauseControlError"),
    focus: t("simulationPage.focus"),
    focused: t("simulationPage.focused"),
    endSession: t("simulationPage.endSession"),
    sessionDuration: t("simulationPage.sessionDuration"),
    dataSafe: t("simulationPage.dataSafe"),
    waitingForAgent: t("simulationPage.waitingForAgent"),
    connectingToSession: t("simulationPage.connectingToSession"),
    simulationCountdownLabel: t("simulationPage.simulationCountdownLabel"),
    allowMicrophone: t("simulationPage.allowMicrophone"),
    microphonePromptBrowser: t("simulationPage.microphonePromptBrowser"),
    microphonePrompt: t("simulationPage.microphonePrompt"),
    clickToAllow: t("simulationPage.clickToAllow"),
    closePreview: t("simulationPage.closePreview"),
    points: t("simulationPage.points"),
    sessionTimer: t("simulationPage.sessionTimer"),
    timeRemaining: t("simulationPage.timeRemaining"),
    sessionChecklist: t("simulationPage.sessionChecklist"),
    progress: t("simulationPage.progress"),
    completed: t("simulationPage.completed"),
    of: t("simulationPage.of"),
    min: t("simulationPage.min"),
    sec: t("simulationPage.sec"),
    remindersTab: t("simulationPage.remindersTab"),
    descriptionTab: t("simulationPage.descriptionTab"),
    noRemindersYet: t("simulationPage.noRemindersYet"),
    supervisorTab: t("simulationPage.supervisorTab"),
    supervisorEmptyState: t("simulationPage.supervisorEmptyState"),
    supervisorAiLabel: t("simulationPage.supervisorAiLabel"),
    supervisorAiTooltip: t("simulationPage.supervisorAiTooltip"),
    connectionFailedTitle: t("simulationPage.connectionFailedTitle"),
    connectionFailedMessage: t("simulationPage.connectionFailedMessage"),
    agentNotJoinedTitle: t("simulationPage.agentNotJoinedTitle"),
    agentNotJoinedMessage: t("simulationPage.agentNotJoinedMessage"),
    microphoneFailedTitle: t("simulationPage.microphoneFailedTitle"),
    microphoneBlockedMessage: t("simulationPage.microphoneBlockedMessage"),
    microphoneNotFoundMessage: t("simulationPage.microphoneNotFoundMessage"),
    microphoneInUseMessage: t("simulationPage.microphoneInUseMessage"),
    microphoneUnknownMessage: t("simulationPage.microphoneUnknownMessage"),
    retryConnection: t("simulationPage.retryConnection"),
    exitSimulation: t("simulationPage.exitSimulation"),
    reconnecting: t("simulationPage.reconnecting"),
    missedSupervisorHints: t("simulationPage.missedSupervisorHints"),
    // Read only by a text-chat roleplay; a voice session never renders them.
    textChat: {
      panelLabel: t("simulationPage.textChat.panelLabel"),
      inChat: t("simulationPage.textChat.inChat"),
      typing: t("simulationPage.textChat.typing"),
      emptyState: t("simulationPage.textChat.emptyState"),
      inputLabel: t("simulationPage.textChat.inputLabel"),
      placeholder: t("simulationPage.textChat.placeholder"),
      send: t("simulationPage.textChat.send"),
      notSent: t("simulationPage.textChat.notSent"),
      retry: t("simulationPage.textChat.retry"),
      charactersLeft: t("simulationPage.textChat.charactersLeft"),
      you: t("simulationPage.textChat.you"),
      connectingHint: t("simulationPage.textChat.connectingHint"),
    },
    assessmentTurnCounter: {
      progress: t("simulationPage.assessmentTurnCounter.progress"),
      reached: t("simulationPage.assessmentTurnCounter.reached"),
    },
    turnIndicator: {
      speaking: t("simulationPage.turnIndicator.speaking"),
      listening: t("simulationPage.turnIndicator.listening"),
      yourTurnToSpeak: t("simulationPage.turnIndicator.yourTurnToSpeak"),
      yourTurnToListen: t("simulationPage.turnIndicator.yourTurnToListen"),
      thinking: t("simulationPage.turnIndicator.thinking"),
      paused: t("simulationPage.turnIndicator.paused"),
    },
  };

  const [endSimulation] = useEndSimulationMutation();

  const handleRoomDisconnected = () => {
    navigate(`${ROUTES.SIMULATION_SUMMARY}/${id}`, { replace: true });
  };

  const endSessionButtonRef = useRef<boolean>(false);

  const {
    room,
    roomData,
    roomStatus,
    startTime,
    events,
    score,
    detectedEventIds,
    agentTurnStatus,
    supervisorNotes,
    // Previously destructured by nobody, so a failed connect set an error the
    // UI never read and offered a retry nothing could call — the learner just
    // watched "Connecting…" forever.
    error,
    microphoneError,
    agentJoinTimedOut,
    missedSupervisorNoteCount,
    handleRetryConnection,
  } = useLiveKitRoom(handleRoomDisconnected, endSessionButtonRef);

  // The way out when a session can't be started at all. Goes to Learn rather
  // than the post-session summary: there is no session to summarise, and
  // handleRoomDisconnected's summary route would land on an empty debrief.
  // A roleplay Ally's guided journey launched goes back to Ally instead, who
  // acknowledges it without judgement (plan §11 C-5).
  // One a chat course launched goes back to the conversation, on the same part.
  const handleExitSimulation = () => {
    const trackContext = readTrackContext();
    navigate(
      trackContext?.returnTo === "guided"
        ? buildJourneyRoute(trackContext.trackId, {
            returned: trackContext.cardId,
            outcome: "aborted",
          })
        : trackContext?.returnTo === "chat"
          ? buildCourseChatRoute(trackContext.trackId)
          : ROUTES.LEARN,
      { replace: true },
    );
  };

  // Assessment roleplays launched from a course: the player stashed the turn
  // minimum with the track context. Ignore it when it names another scenario.
  const trackContext = readTrackContext();
  const contextScenarioMatches =
    trackContext?.assessmentScenarioId == null ||
    roomData?.scenarioId == null ||
    String(trackContext.assessmentScenarioId) === String(roomData.scenarioId);
  const assessmentRequiredTurns = contextScenarioMatches
    ? trackContext?.assessmentRequiredTurns
    : undefined;

  if (roomData) {
    roomData["title"] = scenarioTitle;
  }

  // The "Work on this" points from the learner's last debrief for this
  // roleplay join its reminders, so they stay in mind during the call
  // (OPP-1050; the app's Reminders tab does the same).
  const reminderScenarioId = Number(roomData?.scenarioId ?? roomData?.roomId);
  const { data: debriefPoints } = useGetLatestDebriefPointsQuery(reminderScenarioId, {
    skip: !Number.isFinite(reminderScenarioId) || reminderScenarioId <= 0,
  });
  const roomDataWithPoints = useMemo(() => {
    const points = debriefPoints?.workOnThis ?? [];
    if (!roomData || points.length === 0) return roomData;
    const pointLines = points.map(point =>
      point.trySaying
        ? `${point.lead} ${t("tracks2.roleplay.wayForward.trySaying", { text: point.trySaying })}`
        : point.lead,
    );
    return { ...roomData, reminders: [...(roomData.reminders ?? []), ...pointLines] };
  }, [roomData, debriefPoints, t]);

  const onEndSimulation = async () => {
    try {
      await endSimulation({ sessionId: id, languageCode: i18n.language });
      logger.info(`Ended simulation for session: ${id}`);
    } catch (error) {
      logger.error(`Failed to end simulation: ${error}`);
    }
  };

  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };

    window.addEventListener("beforeunload", handleBeforeUnload);

    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, []);

  const renderWarningDialog = ({ isOpen, onClose, onContinue, onEnd }) => (
    <ConfirmationDialog
      isOpen={isOpen}
      onClose={onClose}
      title={{
        normal: t("simulationPage.warningDialog.titleNormal"),
        italic: t("simulationPage.warningDialog.titleItalic"),
      }}
      content={t("simulationPage.warningDialog.content")}
      buttonText={t("simulationPage.warningDialog.continueSession")}
      buttonVariant={ButtonVariant.PRIMARY}
      icon={SimulationWarningIllustration}
      onButtonClick={onContinue}
      secondaryButtonText={t("simulationPage.warningDialog.endSession")}
      onSecondaryButtonClick={onEnd}
    />
  );

  return (
    <ErrorBoundary variant="panel" resetKey={id}>
      <SimulationPage
        room={room}
        roomData={roomDataWithPoints}
        roomStatus={roomStatus}
        sessionId={id}
        isEndingSession={
          roomStatus !== RoomStatus.CONNECTED &&
          roomStatus !== RoomStatus.AGENT_JOINED &&
          // A transient reconnect is still a live session — the learner must
          // keep being able to end it rather than have the control greyed out.
          roomStatus !== RoomStatus.RECONNECTING
        }
        connectionError={error}
        microphoneError={microphoneError}
        agentJoinTimedOut={agentJoinTimedOut}
        onRetryConnection={handleRetryConnection}
        onExitSimulation={handleExitSimulation}
        missedSupervisorNoteCount={missedSupervisorNoteCount}
        startTime={startTime?.toISOString()}
        events={getSimulationEvents(events)}
        detectedEventIds={detectedEventIds}
        supervisorNotes={(supervisorNotes ?? []).map(({ note, seq, turn_index, timestamp }) => ({
          note,
          seq,
          turnIndex: turn_index,
          timestamp,
        }))}
        score={score}
        onEndSimulation={onEndSimulation}
        renderWarningDialog={renderWarningDialog}
        endSessionButtonRef={endSessionButtonRef}
        stateNames={roomData?.stateNames ?? []}
        difficultyLevel={roomData?.difficultyLevel ?? ""}
        translations={simulationTranslations}
        agentTurnStatus={agentTurnStatus}
        assessmentRequiredTurns={assessmentRequiredTurns}
      />
      <ConfirmationDialog
        isOpen={isBackConfirmOpen}
        onClose={() => setIsBackConfirmOpen(false)}
        title={{
          normal: t("simulationPage.endDialog.titleNormal"),
          italic: t("simulationPage.endDialog.titleItalic"),
        }}
        content={t("simulationPage.endDialog.content")}
        buttonText={t("simulationPage.endDialog.endSession")}
        buttonVariant={ButtonVariant.PRIMARY}
        icon={SimulationWarningIllustration}
        onButtonClick={onEndSimulation}
        secondaryButtonText={t("simulationPage.endDialog.cancel")}
        onSecondaryButtonClick={() => setIsBackConfirmOpen(false)}
      />
    </ErrorBoundary>
  );
};
