import { useRef } from "react";

import { useDispatch } from "react-redux";

import { baseAPI } from "@api";
import { TAG_TYPES } from "@constants";

import { useAllySocket } from "./useAllySocket";

const NAMESPACE = "strategy-agent";

/**
 * Live nudges from the `/strategy-agent` namespace (docs/strategy-agent/api.md). Events carry ids
 * only, so each one invalidates the matching RTK Query tags and whatever is on screen refetches:
 * `feed.updated` and `state.updated` the owner's state (and the target list), `document.updated` the
 * document and its history. The socket is an optimisation: the owner's page also polls `GET /state` every 30 s.
 */
export const useStrategyAgentSocket = (enabled = true) => {
  const dispatch = useDispatch();
  const dispatchRef = useRef(dispatch);
  dispatchRef.current = dispatch;

  const handlersRef = useRef<Record<string, (payload: unknown) => void>>({
    "feed.updated": () => {
      dispatchRef.current(baseAPI.util.invalidateTags([TAG_TYPES.STRATEGY_AGENT_STATE]));
    },
    "document.updated": () => {
      dispatchRef.current(baseAPI.util.invalidateTags([TAG_TYPES.STRATEGY_AGENT_DOCUMENT]));
    },
    // Target runs (chunk 12) change strategy_runs too, so the target list refetches with it.
    "state.updated": () => {
      dispatchRef.current(
        baseAPI.util.invalidateTags([
          TAG_TYPES.STRATEGY_AGENT_STATE,
          TAG_TYPES.STRATEGY_AGENT_RUNS,
          TAG_TYPES.STRATEGY_AGENT_TARGETS,
        ]),
      );
    },
  });

  useAllySocket({
    namespace: NAMESPACE,
    label: "strategy-agent",
    handlers: handlersRef.current,
    enabled,
    // Anything pushed while the socket was down is lost: refetch the lot.
    onReconnected: () => {
      dispatchRef.current(
        baseAPI.util.invalidateTags([
          TAG_TYPES.STRATEGY_AGENT_STATE,
          TAG_TYPES.STRATEGY_AGENT_DOCUMENT,
          TAG_TYPES.STRATEGY_AGENT_RUNS,
          TAG_TYPES.STRATEGY_AGENT_TARGETS,
        ]),
      );
    },
  });
};
