/**
 * FX17 A4 (T17-5, CL-19): a limit at or below what this period has already spent stops the bots
 * at once. The server refuses it (`limit_below_spend`, with its own sentence and the spend) until
 * the builder says yes; every limit form asks through this one helper, so none can save with a
 * bare "Saved." again.
 *
 * Copy: TEXTS-FX17 A4 (approved by Shehbaz 17 Dec). The sentence itself is the server's.
 */
export const BELOW_SPEND_COPY = {
  title: "Save a limit below what's already spent?",
  confirm: "Save the limit",
} as const;

export const belowSpendMessage = (error: unknown): string | null => {
  const data = (error as { data?: { errorCode?: string; message?: unknown } })?.data;
  return data?.errorCode === "limit_below_spend" && typeof data.message === "string"
    ? data.message
    : null;
};

type Ask = (options: {
  title: string;
  consequence: string;
  confirmLabel: string;
  irreversible?: boolean;
}) => Promise<boolean>;

/**
 * Save once; if the server says the limit is below spend, show its sentence and save again with
 * `acceptBelowSpend` only on yes. Resolves true when saved, false when the builder said no.
 */
export async function saveAskingBelowSpend(
  save: (acceptBelowSpend?: boolean) => Promise<unknown>,
  ask: Ask,
): Promise<boolean> {
  try {
    await save();
    return true;
  } catch (error) {
    const sentence = belowSpendMessage(error);
    if (!sentence) throw error;
    const ok = await ask({
      title: BELOW_SPEND_COPY.title,
      consequence: sentence,
      confirmLabel: BELOW_SPEND_COPY.confirm,
    });
    if (!ok) return false;
    await save(true);
    return true;
  }
}
