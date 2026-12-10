import React from "react";

import { useGetAssistantConfigQuery, useGetGoLiveChecklistQuery } from "@api";
import {
  SetupNavigator,
  WORKSPACE_COPY as WS,
  WORKSPACE_SECTIONS,
  firstNeedingYou,
  groupInfoOf,
  useHiddenSections,
} from "@components/assistant-workspace";
import type { WorkspaceScreenId } from "@components/assistant-workspace";
import { Button, Select } from "@components/v2";

import { SectionCounts } from "./BotHeader";
import { STRUCTURE } from "../copy/structure";

import type { TabCounts } from "./BotHeader";
import type { SectionId } from "../sections";

import "./homeMenu.css";

const GO_LIVE = "goLive";

/**
 * TE1 UI: a good bot page's one menu. Setting it up (the workspace's sections, each with its done,
 * needs-you or locked mark, then Go live) and, under More, the page's other sections (Home, Test it,
 * Inbox, Share, What it knows, History, Settings) with their counts. It replaces the tabs, the
 * progress strip and the workspace's own navigator. On a phone it is one "Section" picker.
 */
export const HomeMenu: React.FC<{
  chatbotId: string;
  name: string;
  canEdit: boolean;
  live: boolean;
  /** Before you go live is shown (the good bot isn't live yet). */
  goLiveShown: boolean;
  section: SectionId;
  screen: WorkspaceScreenId;
  /** The page's other sections, in order (Edit is the setup group above them). */
  pages: readonly SectionId[];
  counts: TabCounts;
  phone: boolean;
  onScreen: (id: string, target?: string | null) => void;
  onPage: (id: SectionId) => void;
}> = ({
  chatbotId,
  name,
  canEdit,
  live,
  goLiveShown,
  section,
  screen,
  pages,
  counts,
  phone,
  onScreen,
  onPage,
}) => {
  const config = useGetAssistantConfigQuery(chatbotId);
  const checklist = useGetGoLiveChecklistQuery(chatbotId).data;
  const hidden = useHiddenSections(chatbotId, { canEdit, goLiveShown });
  const groups = groupInfoOf(config.data);
  const inSetup = section === "build";
  // Go live opens Before you go live where it sits: the first section that needs you.
  const openGoLive = () => onScreen(firstNeedingYou(checklist?.items) ?? "safety_privacy", GO_LIVE);
  const goLiveLabel = WS.progress.steps.goLive;
  const goLiveState = live ? "done" : checklist && !checklist.ok ? "needsYou" : null;

  if (phone) {
    const setup = WORKSPACE_SECTIONS.filter(s => !hidden.includes(s.id)).map(s => ({
      value: `ws:${s.id}`,
      label: groups.find(g => g.id === s.id)?.label ?? WS.nav.sections[s.id] ?? s.id,
    }));
    const options = [
      ...setup,
      { value: `ws:${GO_LIVE}`, label: goLiveLabel },
      ...pages.map(id => ({
        value: `page:${id}`,
        label: STRUCTURE.sections[id],
      })),
    ];
    return (
      <div className="ally-home-menu ally-home-menu--phone" data-testid="home-menu">
        <Select
          label={STRUCTURE.shell.picker}
          value={inSetup ? `ws:${screen}` : `page:${section}`}
          options={options}
          testId="home-menu-picker"
          onChange={value => {
            const [kind, id] = value.split(":");
            if (kind === "page") onPage(id as SectionId);
            else if (id === GO_LIVE) openGoLive();
            else onScreen(id);
          }}
        />
      </div>
    );
  }

  return (
    <nav className="ally-home-menu" aria-label={name} data-testid="home-menu">
      <p className="ally-home-menu__heading">{WS.nav.label}</p>
      {/* The workspace's navigator, drawn by the page: the same items, marks and names. */}
      <div className="ally-ws ally-home-menu__setup">
        <SetupNavigator
          chatbotId={chatbotId}
          current={inSetup ? screen : null}
          onSelect={id => onScreen(id)}
          groups={groups}
          hidden={hidden}
        />
        <Button
          variant="bare"
          type="button"
          className="ally-ws-nav__item ally-home-menu__golive"
          onClick={openGoLive}
          data-testid="nav-goLive"
        >
          <span className="ally-ws-nav__label">{goLiveLabel}</span>
          <span className="ally-ws-nav__marks">
            {goLiveState === "needsYou" && (
              <span className="ally-ws-nav__dot">
                <span className="ally-sr-only">{WS.nav.state.needsYou}</span>
              </span>
            )}
            {goLiveState === "done" && (
              <span className="ally-ws-nav__done">
                <span aria-hidden="true">✓</span>
                <span className="ally-sr-only">{WS.nav.state.done}</span>
              </span>
            )}
          </span>
        </Button>
      </div>
      {pages.length > 0 && (
        <>
          <p className="ally-home-menu__heading">{STRUCTURE.shell.more}</p>
          <ul className="ally-home-menu__pages">
            {pages.map(id => (
              <li key={id}>
                <Button
                  variant="bare"
                  type="button"
                  className="ally-home-menu__page"
                  aria-current={id === section ? "page" : undefined}
                  onClick={() => onPage(id)}
                  data-testid={`menu-${id}`}
                >
                  <span className="ally-home-menu__page-label">{STRUCTURE.sections[id]}</span>
                  <SectionCounts id={id} counts={counts} />
                </Button>
              </li>
            ))}
          </ul>
        </>
      )}
    </nav>
  );
};
