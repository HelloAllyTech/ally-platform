import React, { useState } from "react";

import { Button, Card } from "@ally-ui-mono/design-system";
import { useGetAssistantPlanQuery } from "@api";
import type { AssistantPlan } from "@api";
import { TE1_COPY } from "@components/assistant-workspace/te1/copy";
import { fillIn, rich } from "@components/assistant-workspace/te1/rich";

import { PutBackDialog } from "./PutBackDialog";

import "./plan.css";

const P = TE1_COPY.plan;
const DAY_MS = 24 * 60 * 60 * 1000;

/** A setup question as a short name: "When is it open?" → "When is it open". */
const shortName = (ask: string) => ask.trim().replace(/[?.!:]+$/, "");

/** What the template added, one line each, in the order the texts give them. */
export const addedLines = (added: AssistantPlan["added"]): string[] => [
  ...added.lists.map(l =>
    [fillIn(P.addedList, { list: l.name }), l.line].filter(Boolean).join(" "),
  ),
  ...(added.answers.n > 0
    ? [
        fillIn(P.addedAnswers, {
          n: added.answers.n,
          names: added.answers.names.map(shortName).join(", "),
        }),
      ]
    : []),
  ...(added.checkups.n > 0
    ? [
        fillIn(P.addedCheckups, {
          n: added.checkups.n,
          risk: added.checkups.at_risk ? P.addedCheckupsRisk : "",
        }),
      ]
    : []),
  ...(added.pack ? [fillIn(P.addedPack, { pack: added.pack })] : []),
];

/**
 * The plan's parts, as Here's what I'll do shows them: what it adds, how it behaves, what it aims
 * for, later, and the not-on note. FIX-14DEC (UI4): shared with a template's preview, with the
 * first heading said as the preview says it ("It adds", before anything is added).
 */
export const PlanParts: React.FC<{ plan: AssistantPlan; addedHeading?: string }> = ({
  plan,
  addedHeading = P.added,
}) => {
  const added = addedLines(plan.added);
  return (
    <>
      {added.length > 0 && (
        <div className="ally-plan__part" data-testid="plan-added">
          <h4 className="ally-plan__heading">{addedHeading}</h4>
          <ul className="ally-plan__list">
            {added.map(line => (
              <li key={line}>{rich(line)}</li>
            ))}
          </ul>
        </div>
      )}

      {plan.behaves.length > 0 && (
        <div className="ally-plan__part" data-testid="plan-behaves">
          <h4 className="ally-plan__heading">{P.behaves}</h4>
          <ul className="ally-plan__list">
            {plan.behaves.map(b => (
              <li key={`${b.chip}:${b.text}`}>
                {b.text}{" "}
                <span
                  className={
                    b.chip === "rule"
                      ? "ally-badge ally-plan__chip"
                      : "ally-badge ally-plan__chip ally-plan__chip--fixed"
                  }
                >
                  {b.chip === "rule" ? P.ruleChip : P.fixedChip}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="ally-plan__part" data-testid="plan-aims">
        <h4 className="ally-plan__heading">{P.aims}</h4>
        {plan.aims.length ? (
          plan.aims.map(a => (
            <p className="ds-type-body text-ds-ink-2" key={a.outcome}>
              {rich(a.text)}
            </p>
          ))
        ) : (
          <p className="ds-type-body text-ds-ink-2">{P.aimsNone}</p>
        )}
      </div>

      {plan.later && (
        <div className="ally-plan__part" data-testid="plan-later">
          <h4 className="ally-plan__heading">{P.later}</h4>
          <p className="ds-type-body text-ds-ink-2">{plan.later}</p>
        </div>
      )}

      {plan.not_on && (
        <p className="ally-plan__note ds-type-body-compact" role="note" data-testid="plan-not-on">
          {rich(P.notOn)}
        </p>
      )}
    </>
  );
};

/**
 * TE1 phase 1 (TEXTS-TE1 §3): "Here's what I'll do" on the good bot's Home. What the template gave
 * it, how it behaves (the owner's rules and Ally's fixed ones), what it aims for and what comes
 * later, read back from the bot itself. "Just set up" while it is new and has never been on;
 * "How it works" after. Draws nothing until the plan arrives, or if it can't be read.
 */
export const PlanCard: React.FC<{
  botId: string;
  /** Never turned on (a draft). */
  draft: boolean;
  /** When the good bot was made (ISO). */
  createdAt?: string;
  /** Editors and owners: Change something and Put back. */
  canEdit: boolean;
  live: boolean;
  /** Opens the copilot (or the change form) the home already uses for changes. */
  onChange?: () => void;
}> = ({ botId, draft, createdAt, canEdit, live, onChange }) => {
  const { data: plan } = useGetAssistantPlanQuery(botId, { skip: !botId });
  const [putBack, setPutBack] = useState(false);
  // An answer that isn't a plan (an old server, a proxy's error page) draws nothing rather than
  // taking the whole Overview down with it.
  if (!plan || !plan.added || !Array.isArray(plan.behaves) || !Array.isArray(plan.aims))
    return null;

  const fresh =
    draft && Boolean(createdAt) && Date.now() - new Date(createdAt as string).getTime() < DAY_MS;
  return (
    <Card data-testid="plan-card" data-block="plan">
      <section className="ally-home__group ally-plan" aria-labelledby="plan-title">
        <p className="ally-plan__eyebrow">{fresh ? P.eyebrowNew : P.eyebrowLater}</p>
        <h3 className="ally-plan__title" id="plan-title">
          {P.title}
        </h3>
        <p className="ally-plan__lead ds-type-body-compact">
          {plan.template
            ? rich(fillIn(P.madeFrom, { template: plan.template.name }))
            : P.madeFromNone}
        </p>

        <PlanParts plan={plan} />

        {canEdit && (
          <div className="ally-btn-row ally-plan__actions">
            {onChange && (
              <Button variant="primary" type="button" onClick={onChange}>
                {P.change}
              </Button>
            )}
            {plan.template && !plan.gone && (
              <Button variant="ghost" type="button" onClick={() => setPutBack(true)}>
                {P.putBack}
              </Button>
            )}
          </div>
        )}
        {canEdit && plan.gone && (
          <p className="ally-plan__gone ds-type-body-compact" data-testid="plan-gone">
            {TE1_COPY.putBack.gone}
          </p>
        )}

        {putBack && <PutBackDialog botId={botId} live={live} onClose={() => setPutBack(false)} />}
      </section>
    </Card>
  );
};
