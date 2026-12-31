import React from "react";

import { Link } from "@ally-ui-mono/design-system";
import { ROUTES, en } from "@constants";
import type { WhyBlocked } from "@types";

const S = en.assistantCopilot.creditsOut;

/** What `CreditsLine` and `sortedCredits` read from a feed item. */
interface CreditsTurn {
  id: string;
  role: string;
  isStreaming?: boolean;
  error?: string;
  errorCode?: string;
  errorWhy?: WhyBlocked;
}

/**
 * CL-12: a refused turn stays in the thread, but once a later turn of the copilot worked it is no
 * longer the state of things. Those refusals are "sorted".
 */
export const sortedCredits = (messages: readonly CreditsTurn[]): Set<string> => {
  const sorted = new Set<string>();
  let workedLater = false;
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const m = messages[i];
    if (m.role !== "assistant" || m.isStreaming) continue;
    if (m.errorCode === "credits_required") {
      if (workedLater) sorted.add(m.id);
    } else if (!m.error) workedLater = true;
  }
  return sorted;
};

/**
 * FX17 F4 (M12-18): a turn the credits gate refused, in one short line. An empty balance is "out
 * of credits" with "Add credits"; any other reason is the server's own words for it (`WhyBlocked`),
 * with "Change the limit" for the account's limits. Never "out of credits" for a limit.
 */
export const CreditsLine: React.FC<{ message: CreditsTurn; sorted: boolean }> = ({
  message,
  sorted,
}) => {
  const why = message.errorWhy ?? "balance";
  const text = why === "balance" || !message.error ? S.line : message.error;
  const action = why === "balance" ? S.action : why === "account_limit" ? S.raiseLimit : null;
  return (
    <p
      className={`ally-copilot__credits${sorted ? " ally-copilot__muted" : ""}`}
      role="note"
      data-testid="copilot-credits-out"
      data-why={why}
    >
      <span>{text}</span>
      {sorted ? (
        <>
          {" "}
          <span data-testid="copilot-credits-sorted">{S.resolved}</span>
        </>
      ) : (
        action && (
          <>
            {" "}
            <Link href={`${ROUTES.WHATSAPP_BOT}?tab=credits`}>{action}</Link>
          </>
        )
      )}
    </p>
  );
};
