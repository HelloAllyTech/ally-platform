import React from "react";

import { Button } from "@components/button";
import { ButtonVariant } from "@components/types";

import { LANDING } from "./heroCopy";
import { FLOW_COPY } from "../Onboarding/flow/copy";
import { GROUPS } from "../Onboarding/flow/groups";
import { StartCards } from "../Onboarding/flow/StartCards";

import "../../components/v2/core/tokens.css";
import "../Onboarding/flow/flow.css";

/**
 * The signed-out page for assistants: step 1 of New assistant as it looks inside the app, ready to
 * start. Nothing explains the product; picking a card opens sign-in and, once in, carries on with
 * that card. Log in (top right) signs in and goes to the usual first screen.
 */
export const LandingStart: React.FC<{
  onChoose: (group: string) => void;
  onLogIn: () => void;
}> = ({ onChoose, onLogIn }) => {
  const C = FLOW_COPY.helpWith;
  return (
    <div className="ally-v2 ally-gb ally-flow" data-testid="assistants-landing">
      <header className="ally-flow__top">
        <span className="ally-flow__brand" data-testid="assistants-login-wordmark">
          {FLOW_COPY.brand} <span className="ally-flow__step">assistants</span>
        </span>
        <span className="ally-flow__step">
          {FLOW_COPY.step.replace("{n}", "1")} · {FLOW_COPY.steps[0]}
        </span>
        <Button
          variant={ButtonVariant.SECONDARY}
          size="sm"
          type="button"
          className="ml-auto"
          data-testid="landing-login"
          onClick={onLogIn}
        >
          {LANDING.logIn}
        </Button>
      </header>
      <div className="ally-flow__progress" aria-hidden="true">
        <i style={{ width: `${(1 / 7) * 100}%` }} />
      </div>
      <div className="ally-flow__layout">
        <div className="ally-flow__stage">
          <div className="ally-flow__col">
            <section className="ally-flow__screen" data-testid="landing-start">
              <p className="ally-flow__eyebrow">{FLOW_COPY.step.replace("{n}", "1")}</p>
              <h1 className="ally-flow__title">{C.title}</h1>
              <p className="ally-flow__lede">{C.lede}</p>
              <p className="ally-small">{C.templates}</p>
              <StartCards groups={GROUPS} onChoose={onChoose} />
            </section>
          </div>
        </div>
      </div>
    </div>
  );
};
