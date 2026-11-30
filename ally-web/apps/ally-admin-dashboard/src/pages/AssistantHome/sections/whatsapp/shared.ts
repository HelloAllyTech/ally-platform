/** What a WA-B route refused with: its `errorCode` and, for a template, the problems by name. */
export const refusalOf = (
  error: unknown,
): { errorCode?: string; problems?: string[]; message?: string } => {
  const data = (error as { data?: unknown })?.data as
    | { errorCode?: string; problems?: string[]; message?: string | string[] }
    | undefined;
  return {
    errorCode: data?.errorCode,
    problems: data?.problems,
    message: Array.isArray(data?.message) ? data?.message.join(" ") : data?.message,
  };
};

export const shortDate = (iso: string | null | undefined): string =>
  iso
    ? new Date(iso).toLocaleString(undefined, {
        day: "numeric",
        month: "short",
        hour: "numeric",
        minute: "2-digit",
      })
    : "";
