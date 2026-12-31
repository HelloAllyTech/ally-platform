import React from "react";

import { Button } from "@ally-ui-mono/design-system";

import { fill } from "../copy";
import { RouteLink } from "../RouteLink";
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
  /** A tab's name where it isn't the section's own (the shell's tabs say "Settings"). */
  tabLabels?: Partial<Record<SectionId, string>>;
  current: SectionId;
  onGo: (id: SectionId) => void;
  counts: TabCounts;
  /**
   * TE1 UI: the header's actions on the right, Try it, Copilot and the ··· menu. With them the
   * save state is a quiet line under the name.
   */
  actions?: React.ReactNode;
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
  tabLabels,
  current,
  onGo,
  counts,
  actions,
}) => (
  <header
    className={`ally-bot-header${actions ? " ally-bot-header--actions" : ""}`}
    data-testid="bot-header"
  >
    <div className="ally-bot-header__bar">
      <nav className="ally-bot-header__crumb ds-type-body-compact" aria-label="Breadcrumb">
        <span className="ally-bot-header__back">
          <RouteLink to={backTo}>{backLabel}</RouteLink>
        </span>
      </nav>
      {/* TE1 UI audit (W2): with the actions, the face wears the page's own accent, not the org's. */}
      <AssistantAvatar
        name={name}
        colour={colour}
        tone={actions ? "accent" : undefined}
        size={28}
      />
      {actions ? (
        <div className="ally-bot-header__name">
          <h1 className="ally-bot-header__title">{name}</h1>
          <div className="ally-bot-header__saving ally-bot-header__saving--under ds-type-caption">
            {saving}
          </div>
        </div>
      ) : (
        <h1 className="ally-bot-header__title">{name}</h1>
      )}
      {/* The greeting has no room beside the name and the actions: it stays in About the bot. */}
      {!actions && <AssistantGreeting text={greeting} />}
      <div className="ally-bot-header__status">{status}</div>
      {!actions && <div className="ally-bot-header__saving">{saving}</div>}
      {actions && <div className="ally-bot-header__actions">{actions}</div>}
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
              variant="ghost"
              type="button"
              aria-current={id === current ? "page" : undefined}
              onClick={() => onGo(id)}
            >
              {tabLabels?.[id] ?? STRUCTURE.sections[id]}
              <SectionCounts id={id} counts={counts} />
            </Button>
          </li>
        ))}
      </ul>
    </nav>
  </header>
);

/** The numbers a section carries beside its name: open questions, people waiting, unread, live. */
export const SectionCounts: React.FC<{ id: SectionId; counts: TabCounts }> = ({ id, counts }) => (
  <>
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
  </>
);
