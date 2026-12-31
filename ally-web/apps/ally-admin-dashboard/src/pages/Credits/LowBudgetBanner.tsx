import React from "react";

import { Link } from "react-router-dom";

import { useGetMyCreditsQuery } from "@api";
import type { CreditBudgetLine } from "@api";
import { ROUTES } from "@constants";

import { LOW_BUDGET_COPY as C } from "./copy";

/** Running low = under a fifth of what was set aside is left (the same line co-owners see). */
const LOW_FRACTION = 0.2;

const money = (usd: number) => `$${Math.max(0, usd).toFixed(2)}`;

export type LowBudget = CreditBudgetLine & { state: "used_up" | "running_low" };

/** The creator's live budgets that are used up or under a fifth left, used up first. */
export const lowBudgets = (budgets: CreditBudgetLine[] | undefined): LowBudget[] =>
  (budgets ?? [])
    .filter(b => !b.archived && b.setAsideUsd > 0)
    .map(b => ({
      ...b,
      state:
        b.remainingUsd <= 0
          ? ("used_up" as const)
          : b.remainingUsd < b.setAsideUsd * LOW_FRACTION
            ? ("running_low" as const)
            : null,
    }))
    .filter((b): b is LowBudget => b.state !== null)
    .sort((a, b) =>
      a.state === b.state ? a.remainingUsd - b.remainingUsd : a.state === "used_up" ? -1 : 1,
    );

const budgetLink = (chatbotId: string) =>
  `${ROUTES.CHATBOT_DETAIL.replace(":botId", chatbotId)}?section=settings`;

/** The banner, given the data (also drawn by the tests). */
export const LowBudgetNotice: React.FC<{ budgets: LowBudget[]; freeUsd: number }> = ({
  budgets,
  freeUsd,
}) => {
  if (!budgets.length) return null;
  return (
    <div role="status" className="ally-plan__alerts" data-testid="low-budget-banner">
      {budgets.map(b => {
        const name = b.name ?? C.unnamed;
        return (
          <p
            key={b.chatbotId}
            className="ds-type-body text-ds-ink-2"
            data-testid="low-budget-line"
            data-state={b.state}
          >
            {b.state === "used_up"
              ? C.usedUp(name)
              : C.runningLow(name, money(b.remainingUsd), money(b.setAsideUsd))}{" "}
            {freeUsd > 0 ? C.fromFree(money(freeUsd)) : C.askAlly}{" "}
            <Link to={budgetLink(b.chatbotId)}>{C.topUp}</Link>
          </p>
        );
      })}
    </div>
  );
};

/**
 * FX2 (Stop 3, answer 3): warns the creator on their assistants list when an assistant's budget is
 * running low or used up, so customers aren't cut off while money sits in the free balance. The
 * email at 50/80/95% already goes (`CreditWarningService`). Only the creator moves money and sees
 * dollars: anyone else gets 403 from `GET v1/me/credits`, and the banner draws nothing.
 */
export const LowBudgetBanner: React.FC = () => {
  const { data, isError } = useGetMyCreditsQuery();
  if (!data || isError) return null;
  return <LowBudgetNotice budgets={lowBudgets(data.budgets)} freeUsd={data.freeBalanceUsd} />;
};
