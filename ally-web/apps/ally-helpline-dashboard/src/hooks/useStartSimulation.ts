import { useState } from "react";

import { useNavigate } from "react-router-dom";
import { toast } from "sonner";

import { logger } from "@ally-ui-mono/ui-shared";
import type { InteractionMode } from "@ally-ui-mono/ui-shared";
import {
  useEndSimulationMutation,
  useLazyGetScenarioQuery,
  useStartSimulationMutation,
} from "@api";
import { useUser } from "@hooks";
import { ACTIVE_TRACK_CONTEXT_KEY } from "@types";

import { isLabEngine, labContainerOf, labRoleplayRoute } from "../pages/lab-roleplay/labRoleplay";
import { saveRoomData } from "../utils/roomDataStore";

interface StartSimulationParams {
  scenarioId: number;
  scenarioPathSessionItemId?: string;
  caseSessionItemId?: string;
  /** Track 2.0: link this session to a track item progress row. */
  trackItemProgressId?: string;
  languageId?: number;
  /** TEXT opens a text-chat roleplay. Omitted (or VOICE) is a voice call. */
  interactionMode?: InteractionMode;
  /**
   * The scenario's engine, when the caller has it. A Roleplay Lab roleplay plays on the Lab call
   * screen; when this is omitted the hook looks it up (cached), so no caller can start a Lab
   * roleplay as a Simulation by forgetting to check.
   */
  engine?: string | null;
}

interface SimulationMetadata {
  title?: string;
  coverImageUrl?: string;
}

interface UseStartSimulationOptions {
  onSuccess?: () => void;
  onError?: (error: unknown) => void;
  isReplaceScreen?: boolean;
}

interface UseStartSimulationReturn {
  startSimulation: ({
    params,
    metadata,
  }: {
    params: StartSimulationParams;
    metadata?: SimulationMetadata;
  }) => Promise<void>;
  isStarting: boolean;
}

/** The blocking session's id when a start was rejected for an existing ACTIVE session. */
const getActiveSessionId = (error: unknown): string | undefined => {
  const data = (error as { data?: { statusCode?: number; entityId?: string } } | undefined)?.data;
  return data?.statusCode === 400 && data.entityId ? data.entityId : undefined;
};

/**
 * Custom hook for starting simulations with error handling and navigation
 */
export const useStartSimulation = (
  options?: UseStartSimulationOptions,
): UseStartSimulationReturn => {
  const navigate = useNavigate();
  const [isStarting, setIsStarting] = useState(false);
  const [startSimulationMutation] = useStartSimulationMutation();
  const [getScenario] = useLazyGetScenarioQuery();
  const [endSimulation] = useEndSimulationMutation();
  const { user } = useUser();

  const { isReplaceScreen = false, onSuccess = () => {}, onError = () => {} } = options || {};

  const startSimulation = async ({
    params,
    metadata,
  }: {
    params: StartSimulationParams;
    metadata?: SimulationMetadata;
  }) => {
    if (isStarting) return;
    setIsStarting(true);
    // Set once the server has started a session; cleared once the learner is on
    // their way to it. If anything in between throws, the catch below ends this
    // session, so a failed start never leaves an empty one behind for the next
    // click to end silently (bug v2-72).
    let startedSessionId: string | null = null;
    try {
      const {
        scenarioId,
        scenarioPathSessionItemId,
        caseSessionItemId,
        trackItemProgressId,
        languageId,
        interactionMode,
      } = params;
      const dataParams: {
        scenarioId: number;
        scenarioPathSessionItemId?: string;
        caseSessionItemId?: string;
        trackItemProgressId?: string;
        languageId?: number;
        platform: "web" | "mobile-ios" | "mobile-android";
        interactionMode?: InteractionMode;
      } = {
        scenarioId,
        languageId,
        platform: "web",
      };

      // Only a text chat is sent explicitly: a voice start stays the exact
      // request it has always been, so nothing changes for it. A literal, not
      // ui-shared's INTERACTION_MODE: suites mock that package wholesale.
      if (interactionMode === "TEXT") {
        dataParams.interactionMode = "TEXT";
      }

      if (scenarioPathSessionItemId?.length > 0) {
        dataParams.scenarioPathSessionItemId = scenarioPathSessionItemId;
      }

      if (caseSessionItemId?.length > 0) {
        dataParams.caseSessionItemId = caseSessionItemId;
      }

      if (trackItemProgressId?.length > 0) {
        dataParams.trackItemProgressId = trackItemProgressId;
      }

      // A roleplay started on its own, outside any course, path or case:
      // forget a course it may have been launched from earlier in this tab,
      // so its summary shows no stale course breadcrumb or Continue.
      if (
        !(trackItemProgressId?.length > 0) &&
        !(caseSessionItemId?.length > 0) &&
        !(scenarioPathSessionItemId?.length > 0)
      ) {
        try {
          sessionStorage.removeItem(ACTIVE_TRACK_CONTEXT_KEY);
        } catch {
          // sessionStorage unavailable: nothing stored to clear.
        }
      }

      // A Roleplay Lab roleplay is played on its own call screen, still as the course, case or
      // pathway item it was opened from. Unknown engine: ask (one cached request); if that fails,
      // start as usual and let the server say no, as before.
      let engine = params.engine;
      if (engine === undefined) {
        try {
          engine = (await getScenario({ scenarioId, isPrivate: true }, true).unwrap())?.engine;
        } catch {
          engine = undefined;
        }
      }
      if (isLabEngine(engine)) {
        navigate(
          labRoleplayRoute(
            scenarioId,
            labContainerOf({ trackItemProgressId, caseSessionItemId, scenarioPathSessionItemId }),
          ),
          { replace: isReplaceScreen },
        );
        onSuccess?.();
        setIsStarting(false);
        return;
      }

      let { data, error } = await startSimulationMutation(dataParams);

      // The backend allows one ACTIVE roleplay per learner and rejects a start
      // with a 400 carrying the blocking session's id (`entityId`) — usually a
      // call that was never hung up, or one whose client never joined the room.
      // End that session and retry the start exactly once, so the learner lands
      // in the roleplay they asked for instead of having to click Start again.
      const staleSessionId = getActiveSessionId(error);
      if (staleSessionId) {
        const endResult = await endSimulation({ sessionId: staleSessionId });
        if (endResult && "error" in endResult && endResult.error) {
          logger.error("Failed to end previous simulation");
          toast.error("We couldn't end your previous roleplay. Please try again.");
          onError?.(endResult.error);
          setIsStarting(false);
          return;
        }
        ({ data, error } = await startSimulationMutation(dataParams));
      }

      // Handle success
      if (data) {
        const { scenarioSession, scenario, accessToken } = data;
        startedSessionId = scenarioSession?.id ?? null;
        if (!scenarioSession?.id || !accessToken?.token) {
          throw new Error("Start response is missing the session or its access token");
        }

        // Hand the roleplay to the simulation screen (memory first; browser
        // storage is a best-effort copy, see utils/roomDataStore)
        saveRoomData({
          roomId: scenario?.id,
          title: metadata?.title || scenario?.title,
          // Challenge description + reminders stay viewable during the
          // roleplay (SessionSidebar on the simulation screen). Reminders
          // are also gated server-side, but check remindersEnabled here
          // too so the client never displays them when the switch is off.
          description: scenario?.description,
          reminders: scenario?.remindersEnabled ? scenario?.reminders || [] : [],
          triggerWarnings: scenario?.triggerWarnings || [],
          localParticipant: {
            name: user?.name,
            coverImageUrl: user?.profileImageUrl,
          },
          remoteParticipant: {
            name: scenario?.metadata?.name || metadata?.title,
            coverImageUrl: scenario?.coverImageUrl || metadata?.coverImageUrl,
          },
          accessToken: accessToken.token,
          createdAt: scenarioSession.startedAt,
          serverUrl: accessToken.serverUrl,
          checklistEvents: scenario?.checklistEvents || [],
          experienceMode: scenario?.experienceMode,
          checklistType: scenario?.checklistType,
          maxTimeValue: scenario?.maxTimeValue,
          timerMode: scenario?.timerMode,
          showScoreMeter: scenario?.showScoreMeter,
          pauseEnabled: scenario?.pauseEnabled,
          // Opt-in per roleplay — drives the Supervisor tab in the session
          // sidebar. The agent gates note generation independently, so this
          // only controls whether the learner has somewhere to read them.
          supervisorNotesEnabled: scenario?.supervisorNotesEnabled === true,
          // Opt-in per roleplay, same shape. The agent decides separately
          // whether to publish video (its own global kill-switch), and the
          // interface only swaps in a video surface once a track actually
          // arrives — so this being true never degrades the audio-only view.
          videoActorEnabled: scenario?.videoActorEnabled === true,
          // Opt-out per roleplay, unlike supervisorNotesEnabled above: only an
          // explicit false hides the learner-facing Live tab.
          liveTabEnabled: scenario?.liveTabEnabled !== false,
          stateNames: scenario?.stateNames || [],
          difficultyLevel: scenario?.difficultyLevel,
          // Which session screen to open. The server's answer, not the
          // request: it is what the agent was actually dispatched as.
          interactionMode: scenario?.interactionMode ?? "VOICE",
        });

        // Call success callback if provided
        onSuccess?.();

        // Navigate to simulation room
        const scenarioTitle = metadata?.title || scenario?.title;
        navigate(`/simulation/${scenarioSession.id}/${encodeURIComponent(scenarioTitle)}`, {
          replace: isReplaceScreen,
        });
        startedSessionId = null;

        setIsStarting(false);
        return;
      }

      // Handle error
      if (error) {
        const errorData = error as {
          data?: { statusCode?: number; entityId?: string; message?: string };
        };

        if (errorData.data?.statusCode === 403) {
          // The roleplay v2 gate throws two distinct, useful messages —
          // "not currently enabled" (rollout not live yet) vs. "not
          // available for this account yet" (allowlist) — collapsing both
          // into one generic string left the learner with no way to tell a
          // platform-wide rollout state from an account-specific one. Only
          // the two known, curated gate strings are shown verbatim; any
          // other 403 still gets the safe generic message.
          const knownGateMessages = [
            "Roleplay v2 is not currently enabled.",
            "Roleplay v2 is not available for this account yet.",
            // Text-chat gate (org switch off, or the roleplay doesn't offer
            // it). Both name the way forward: start it as a voice call.
            "Text chat roleplays are not switched on for your organisation. You can still start this roleplay as a voice call.",
            "This roleplay is not available as a text chat. You can still start it as a voice call.",
          ];
          const backendMessage = errorData.data?.message;
          toast.error(
            backendMessage && knownGateMessages.includes(backendMessage)
              ? backendMessage
              : "You are not authorized to start this simulation",
          );
        } else if (getActiveSessionId(error)) {
          // Still blocked after ending the old session and retrying once (e.g.
          // another tab started one in between). Don't loop; don't show the raw
          // backend string with its session id.
          toast.error("You already have a roleplay in progress. End it before starting a new one.");
        } else {
          toast.error(errorData?.data?.message || "Failed to start simulation");
        }

        // Call error callback if provided
        onError?.(error);
        setIsStarting(false);
        return;
      }
    } catch (error) {
      logger.error(
        `Failed to start simulation: ${(error as Error)?.name ?? "Error"}: ${
          (error as Error)?.message ?? String(error)
        }`,
      );
      if (startedSessionId) {
        // The server started it but the learner never got there: end it now
        // rather than leave it running until the next Start ends it.
        try {
          await endSimulation({ sessionId: startedSessionId });
        } catch {
          // best effort: the server's stale-session handling still covers it
        }
      }
      toast.error("An unexpected error occurred");
      onError?.(error);
      setIsStarting(false);
    }
  };

  return {
    startSimulation,
    isStarting,
  };
};
