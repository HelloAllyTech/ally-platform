import React, { useState } from "react";

import { LANDING } from "./heroCopy";

/** How long each example stays up, in seconds. The progress bar under the chat runs for this long. */
const DWELL_S = 9;

/**
 * Example chats that slide by themselves, one use case each, so a visitor can picture their own good
 * bot. The progress bar under the chat is also the timer: when it ends the next example slides in
 * (`onAnimationEnd`), so pausing it pauses the slider and nothing can drift out of step. It stops
 * while the pointer or focus is on it, and from the Pause button; with reduced motion there is no
 * autoplay and no pause button, and the bars still pick an example.
 */
export const ExampleChats: React.FC = () => {
  const E = LANDING.examples;
  const count = E.chats.length;
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [engaged, setEngaged] = useState(false);
  const next = () => setIndex(i => (i + 1) % count);

  return (
    <section
      className="ally-landing__chats"
      aria-roledescription="carousel"
      aria-label={E.label}
      data-testid="landing-example"
      data-playing={!paused && !engaged}
      style={{ "--landing-dwell": `${DWELL_S}s` } as React.CSSProperties}
      onMouseEnter={() => setEngaged(true)}
      onMouseLeave={() => setEngaged(false)}
      onFocusCapture={() => setEngaged(true)}
      onBlurCapture={() => setEngaged(false)}
    >
      <div className="ally-landing__chat">
        <div className="ally-landing__track" style={{ transform: `translateX(-${index * 100}%)` }}>
          {E.chats.map((chat, i) => (
            <figure
              key={chat.name}
              className="ally-landing__slide"
              role="group"
              aria-roledescription="slide"
              aria-label={`${i + 1} of ${count}: ${chat.tag}`}
              aria-hidden={i !== index}
              data-active={i === index}
              data-testid="landing-example-slide"
            >
              <div className="ally-landing__chat-head">
                <span className="ally-landing__chat-dot" aria-hidden="true">
                  {chat.name.charAt(0)}
                </span>
                <span>
                  <strong>{chat.name}</strong>
                  <span className="ally-landing__chat-status">{chat.status}</span>
                </span>
              </div>
              <div className="ally-landing__chat-body">
                {chat.messages.map((message, n) => (
                  <p
                    key={message.text}
                    className={`ally-landing__bubble ally-landing__bubble--${message.from}`}
                    style={{ "--landing-n": n } as React.CSSProperties}
                  >
                    {message.text}
                  </p>
                ))}
              </div>
            </figure>
          ))}
        </div>
      </div>

      <div className="ally-landing__chat-controls">
        <span className="ally-landing__chat-tag" data-testid="landing-example-tag">
          {E.chats[index].tag}
        </span>
        <div className="ally-landing__dots" role="group" aria-label={E.pick}>
          {E.chats.map((chat, i) => (
            <button
              key={chat.name}
              type="button"
              className="ally-landing__dot"
              aria-label={chat.tag}
              aria-current={i === index}
              data-testid={`landing-example-dot-${i}`}
              onClick={() => setIndex(i)}
            >
              <span
                className="ally-landing__dot-fill"
                data-testid={i === index ? "landing-example-timer" : undefined}
                onAnimationEnd={i === index ? next : undefined}
              />
            </button>
          ))}
        </div>
        <button
          type="button"
          className="ally-landing__pause"
          aria-label={paused ? E.play : E.pause}
          aria-pressed={paused}
          data-testid="landing-example-pause"
          onClick={() => setPaused(p => !p)}
        >
          <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true" focusable="false">
            {paused ? (
              <path d="M3 2l7 4-7 4z" fill="currentColor" />
            ) : (
              <path d="M3 2h2v8H3zM7 2h2v8H7z" fill="currentColor" />
            )}
          </svg>
        </button>
      </div>
    </section>
  );
};
