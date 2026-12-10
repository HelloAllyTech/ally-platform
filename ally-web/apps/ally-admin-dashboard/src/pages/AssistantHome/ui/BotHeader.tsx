import React from "react";

import { Link } from "react-router-dom";

import { Button } from "@components/button";
import { ButtonVariant } from "@components/types";

import { fill } from "../copy";
import { AssistantAvatar, AssistantGreeting } from "./AssistantFace";
import { STRUCTURE } from "../copy/structure";

import type { SectionId } from "../sections";

import "./botHeader.css";

/** The numbers some tabs carry: open questions, people waiting, unread chats, chats live now. */
export interface TabCounts {
  unanswered: number;
  waiting: number;
  unread: number;
  live: number;
}

/**
 * The one header of a bot's home: the way back, its face and name, where it stands, and the tabs,
 * in two compact rows that stay put while the page scrolls. It used to be three pieces (a crumb,
 * a title block and a tab bar) that took a third of the screen and only half of which stuck.
 */
export const BotHeader: React.FC<{
  name: string;
  backTo: string;
  backLabel: string;
  colour: string | null;
  greeting?: string | null;
  /** The status pill, the checklist pill: what it is and what is left. */
  status: React.ReactNode;
  /** "Saving…", "Changes save as you go" and, once it is on, the publish state. */
  saving: React.ReactNode;
  /** The archived banner, when it is one. */
  banner?: React.ReactNode;
  sections: readonly SectionId[];
  current: SectionId;
  onGo: (id: SectionId) => void;
  counts: TabCounts;
}> = ({
  name,
  backTo,
  backLabel,
  colour,
  greeting,
  status,
  saving,
  banner,
  sections,
  current,
  onGo,
  counts,
}) => (
  <header className="ally-bot-header" data-testid="bot-header">
    <div className="ally-bot-header__bar">
      <nav className="ally-bot-header__crumb" aria-label="Breadcrumb">
        <Link to={backTo} className="ally-link ally-bot-header__back">
          {backLabel}
        </Link>
      </nav>
      <AssistantAvatar name={name} colour={colour} size={28} />
      <h1 className="ally-bot-header__title">{name}</h1>
      <AssistantGreeting text={greeting} />
      <div className="ally-bot-header__status">{status}</div>
      <div className="ally-bot-header__saving">{saving}</div>
    </div>
    {banner}
    <nav
      className="ally-bot-header__tabs"
      aria-label={name}
      hidden={sections.length < 2}
      data-testid="home-nav"
    >
      <ul>
        {sections.map(id => (
          <li key={id}>
            <Button
              variant={ButtonVariant.TEXT}
              type="button"
              className="ally-bot-header__tab"
              aria-current={id === current ? "page" : undefined}
              onClick={() => onGo(id)}
            >
              {STRUCTURE.sections[id]}
              {id === "knowledge" && counts.unanswered > 0 && (
                <span className="ally-home__count">{counts.unanswered}</span>
              )}
              {id === "conversations" && counts.waiting > 0 && (
                <span className="ally-home__count" data-testid="waiting-count">
                  {counts.waiting}
                </span>
              )}
              {id === "conversations" && !counts.waiting && counts.unread > 0 && (
                <span
                  className="ally-home__count ally-home__count--quiet"
                  data-testid="unread-count"
                  aria-label={fill(STRUCTURE.inboxTab.unread, { n: counts.unread })}
                >
                  {counts.unread}
                </span>
              )}
              {id === "conversations" && counts.live > 0 && (
                <span
                  className="ally-home__live"
                  data-testid="live-dot"
                  role="img"
                  aria-label={fill(STRUCTURE.inboxTab.live, { n: counts.live })}
                  title={fill(STRUCTURE.inboxTab.live, { n: counts.live })}
                />
              )}
            </Button>
          </li>
        ))}
      </ul>
    </nav>
  </header>
);
