import type { RoadmapFlowError } from "../../../types/roadmapV2Flow";

export const errorCode = (error: unknown): string | undefined =>
  (error as RoadmapFlowError)?.data?.code;

/**
 * The server's own sentence for a refusal (4xx only: its 403/409/422 messages are written to be
 * read), or undefined so the caller shows its generic line. A 5xx message is never shown, unless
 * the action names that status in `alsoStatuses` (Link PR's 503 "GitHub isn't configured").
 */
export const errorMessage = (
  error: unknown,
  /** 5xx statuses whose message is written to be read (an action opts in; the default is none). */
  alsoStatuses: readonly number[] = [],
): string | undefined => {
  const status = errorStatus(error);
  if (status === undefined || status < 400) return undefined;
  if (status >= 500 && !alsoStatuses.includes(status)) return undefined;
  const message = (error as { data?: { message?: unknown } })?.data?.message;
  return typeof message === "string" && message.trim() ? message : undefined;
};

export const errorStatus = (error: unknown): number | undefined => {
  const status = (error as RoadmapFlowError)?.status;
  return typeof status === "number" ? status : undefined;
};
