import React, { useState } from "react";

import { GoodBotsWordmark } from "@components/brand";
import { Button } from "@components/button";
import { ButtonVariant } from "@components/types";

import { ExampleChats } from "./ExampleChats";
import { LANDING } from "./heroCopy";
import { TemplateGallery } from "./TemplateGallery";
import { STATIC_TILES } from "../Onboarding/flow/staticTiles";

import "../../components/v2/core/tokens.css";
import "../Onboarding/flow/flow.css";
import "./landing.css";

const GALLERY_ID = "templates";

/**
 * The signed-out page for good bots: a landing page that starts the journey. A sticky bar (the
 * wordmark, Log in), what Ally Good Bots is (an example chat and a ruled list of selling points), then every template to start
 * from. Picking a card opens sign-in and, once in, carries on with that choice. Log in (top right)
 * signs in and goes to the usual first screen.
 */
export const LandingStart: React.FC<{
  onChoose: (id: string) => void;
  onLogIn: () => void;
}> = ({ onChoose, onLogIn }) => {
  const H = LANDING.hero;
  const G = LANDING.gallery;
  const [example, setExample] = useState(0);
  return (
    <div className="ally-v2 ally-gb ally-flow ally-landing" data-testid="assistants-landing">
      <header className="ally-flow__top ally-landing__top">
        <GoodBotsWordmark data-testid="assistants-login-wordmark" />
        <Button
          variant={ButtonVariant.SECONDARY}
          size="sm"
          type="button"
          className="ml-auto ally-landing__login"
          data-testid="landing-login"
          onClick={onLogIn}
        >
          {LANDING.logIn}
        </Button>
      </header>

      <main>
        <section className="ally-landing__hero" data-testid="landing-hero">
          <div className="ally-landing__pitch">
            <p className="ally-flow__eyebrow">{H.eyebrow}</p>
            <h1 className="ally-landing__title" data-testid="landing-headline">
              {LANDING.examples.chats.map((chat, i) => (
                <span
                  key={chat.name}
                  className="ally-landing__headline"
                  data-active={i === example}
                  aria-hidden={i !== example}
                >
                  {H.headline.lead} <span className="ally-landing__does">{chat.does}</span>{" "}
                  {H.headline.tail}
                </span>
              ))}
            </h1>
          </div>
          <div className="ally-landing__show">
            <ExampleChats onIndexChange={setExample} onChoose={onChoose} />
            <ul className="ally-landing__features" data-testid="landing-features">
              {H.features.map(feature => (
                <li
                  key={feature.title}
                  className="ally-landing__feature"
                  data-testid="landing-feature"
                >
                  <strong className="ally-landing__feature-title">{feature.title}</strong>
                  <span className="ally-landing__feature-line">{feature.line}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section
          id={GALLERY_ID}
          className="ally-landing__gallery"
          aria-labelledby={`${GALLERY_ID}-title`}
          data-testid="landing-start"
        >
          <h2 id={`${GALLERY_ID}-title`} className="ally-landing__h2" tabIndex={-1}>
            {G.title}
          </h2>
          <p className="ally-landing__lede ally-landing__lede--small">{G.lede}</p>
          <TemplateGallery tiles={STATIC_TILES} onChoose={onChoose} />
        </section>
      </main>
    </div>
  );
};
