import { useGetStrategyAgentMeQuery } from "@api";

export interface StrategyAccess {
  /** The owner answers the questions, edits, comments and changes the settings. */
  isOwner: boolean;
  isLoading: boolean;
}

/**
 * Who is looking, from `GET /v1/strategy-agent/me`. The page already needs a Roadmap role, so a
 * failed read leaves the reader's view: the document, read-only. The owner's parts follow
 * `isOwner` only; the server gates them with the `strategy_agent` toggle.
 */
export const useStrategyAccess = (): StrategyAccess => {
  const { data, isLoading } = useGetStrategyAgentMeQuery();
  return { isOwner: Boolean(data?.isOwner), isLoading };
};
