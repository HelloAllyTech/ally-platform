/** Pure helpers for the Lab's runs and feedback, so their exact output is unit-tested. */

/** `4:05` for a run's length; a dash when it never ended. */
export const formatRunLength = (seconds: number | null | undefined): string => {
  if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds < 0) return "—";
  const whole = Math.round(seconds);
  const minutes = Math.floor(whole / 60);
  return `${minutes}:${String(whole % 60).padStart(2, "0")}`;
};

/** What a person may save as feedback: at least one of the three, text trimmed. */
export const feedbackPayload = (input: {
  rating: number | null;
  whatWorked: string;
  whatToChange: string;
}): { rating?: number; whatWorked?: string; whatToChange?: string } | null => {
  const whatWorked = input.whatWorked.trim();
  const whatToChange = input.whatToChange.trim();
  if (input.rating === null && !whatWorked && !whatToChange) return null;
  return {
    ...(input.rating !== null ? { rating: input.rating } : {}),
    ...(whatWorked ? { whatWorked } : {}),
    ...(whatToChange ? { whatToChange } : {}),
  };
};
