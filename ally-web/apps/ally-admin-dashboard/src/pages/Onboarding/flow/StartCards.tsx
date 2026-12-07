import React from "react";

import { Button } from "@components/button";
import { ButtonVariant } from "@components/types";

import { CardIcon } from "./CardIcon";
import { FLOW_COPY } from "./copy";
import { SCRATCH } from "./groups";

import type { GroupView } from "./groups";

import "./flow.css";

/**
 * Step 1's cards: the four nonprofit starting points and Start from scratch. One component so the
 * signed-out landing page and the screen inside the app can never drift apart.
 */
export const StartCards: React.FC<{
  groups: readonly Pick<GroupView, "id" | "title" | "question">[];
  /** The card picked, a group id or `SCRATCH`; none on the landing page. */
  chosen?: string | null;
  onChoose: (id: string) => void;
}> = ({ groups, chosen = null, onChoose }) => {
  const C = FLOW_COPY.helpWith;
  return (
    <div className="ally-flow__cards" role="group" aria-label={C.title}>
      {groups.map(g => (
        <Button
          key={g.id}
          variant={ButtonVariant.TERTIARY}
          type="button"
          className="ally-flow__card"
          aria-pressed={chosen === g.id}
          data-testid={`flow-group-${g.id}`}
          onClick={() => onChoose(g.id)}
        >
          <CardIcon id={g.id} />
          <span className="ally-flow__card-title">{g.title}</span>
          <span className="ally-flow__card-q">{g.question}</span>
        </Button>
      ))}
      <Button
        variant={ButtonVariant.TERTIARY}
        type="button"
        className="ally-flow__card"
        aria-pressed={chosen === SCRATCH}
        data-testid="flow-group-scratch"
        onClick={() => onChoose(SCRATCH)}
      >
        <CardIcon id={SCRATCH} />
        <span className="ally-flow__card-title">{C.scratchTitle}</span>
        <span className="ally-flow__card-q">{C.scratchQuestion}</span>
      </Button>
    </div>
  );
};
