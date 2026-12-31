import React, { useState } from "react";

import { Button } from "@ally-ui-mono/design-system";
import { GoodBotsWordmark } from "@components/brand";

import { ExampleChats } from "./ExampleChats";
import { LANDING } from "./heroCopy";
import { TemplateGallery } from "./TemplateGallery";
import { STATIC_TILES } from "../Onboarding/flow/staticTiles";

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
    <div data-look="good-bots" className="ally-landing" data-testid="assistants-landing">
      <header className="ally-landing__top">
        <GoodBotsWordmark data-testid="assistants-login-wordmark" />
        <div>
          <Button variant="secondary" data-testid="landing-login" onClick={onLogIn}>
            {LANDING.logIn}
          </Button>
        </div>
      </header>

      <main>
        <section className="ally-landing__hero" data-testid="landing-hero">
          <div className="ally-landing__pitch">
            <p className="ds-type-caption ally-landing__eyebrow">{H.eyebrow}</p>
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
                  <strong className="ds-type-h3 ally-landing__feature-title">
                    {feature.title}
                  </strong>
                  <span className="ds-type-body-compact ally-landing__feature-line">
                    {feature.line}
                  </span>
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
          <h2 id={`${GALLERY_ID}-title`} className="ds-type-h1 ally-landing__h2" tabIndex={-1}>
            {G.title}
          </h2>
          <p className="ds-type-body ally-landing__lede ds-type-body ally-landing__lede--small">
            {G.lede}
          </p>
          <TemplateGallery tiles={STATIC_TILES} onChoose={onChoose} />
        </section>
      </main>
    </div>
  );
};
