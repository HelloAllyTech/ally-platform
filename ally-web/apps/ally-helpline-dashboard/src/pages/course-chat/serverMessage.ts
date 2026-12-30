/** The message the server sent with a refusal, when it sent one a person can read. */
export const serverMessage = (error: unknown): string | null => {
  const message = (error as { data?: { message?: unknown } } | null)?.data?.message;
  if (typeof message === "string" && message.trim()) return message;
  if (Array.isArray(message) && typeof message[0] === "string") return message[0];
  return null;
};
