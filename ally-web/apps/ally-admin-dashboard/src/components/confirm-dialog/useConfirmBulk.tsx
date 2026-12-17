import { useCallback } from "react";

import { useConfirm } from "./useConfirm";

/**
 * FX17 A: the one confirmation every admin write that reaches more than one bot goes through.
 * It always says what will change, how many, and the cost when there is one. The server checks
 * the same number again (`@ConfirmedAction`), so this dialog and the server can't disagree
 * silently: a moved count comes back as `confirm_mismatch` and the plan is read again.
 *
 * Copy: `BULK_CONFIRM_COPY` (TEXTS-FX17 §A, approved by Shehbaz 17 Dec).
 */
export const BULK_CONFIRM_COPY = {
  count: { one: "{n} bot", other: "{n} bots" },
  consequence: "{what} This changes {count}.",
  cost: " About {amount}, paid by Ally.",
  nothing: "Nothing to change: no bot matches.",
  moved: "The number of bots changed since you looked. Look at the plan again.",
} as const;

export interface BulkConfirmOptions {
  title: string;
  /** What will change, as a sentence ending with a full stop. */
  what: string;
  count: number;
  /** Already formatted, or null when it costs nothing. */
  cost?: string | null;
  confirmLabel: string;
  irreversible?: boolean;
}

const countText = (n: number) =>
  (n === 1 ? BULK_CONFIRM_COPY.count.one : BULK_CONFIRM_COPY.count.other).replace(
    "{n}",
    n.toLocaleString("en-US"),
  );

/** The sentence the dialog shows, for tests and for the caller's own summary line. */
export const bulkConsequence = ({ what, count, cost }: BulkConfirmOptions): string =>
  BULK_CONFIRM_COPY.consequence.replace("{what}", what).replace("{count}", countText(count)) +
  (cost ? BULK_CONFIRM_COPY.cost.replace("{amount}", cost) : "");

export const useConfirmBulk = () => {
  const { confirm, dialog } = useConfirm();
  const confirmBulk = useCallback(
    (options: BulkConfirmOptions) =>
      options.count > 0
        ? confirm({
            title: options.title,
            consequence: bulkConsequence(options),
            confirmLabel: options.confirmLabel,
            irreversible: options.irreversible,
          })
        : Promise.resolve(false),
    [confirm],
  );
  return { confirmBulk, dialog };
};

/** True when the server refused because the count moved since the plan. */
export const countMoved = (error: unknown): boolean => {
  const code = (error as { data?: { errorCode?: string } })?.data?.errorCode;
  return code === "confirm_mismatch" || code === "confirm_token" || code === "confirm_expired";
};
