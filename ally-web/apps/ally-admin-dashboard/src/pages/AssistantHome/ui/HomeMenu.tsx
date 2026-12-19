import React from "react";

import { useGetAssistantConfigQuery, useGetGoLiveChecklistQuery } from "@api";
import {
  GO_LIVE_SCREEN,
  SetupNavigator,
  WORKSPACE_COPY as WS,
  WORKSPACE_SECTIONS,
  groupInfoOf,
  useHiddenSections,
} from "@components/assistant-workspace";
import type { WorkspaceScreenId } from "@components/assistant-workspace";
import { Button, Select } from "@components/v2";

import { SectionCounts } from "./BotHeader";
import { PartsMenu } from "./PartsMenu";
import { STRUCTURE } from "../copy/structure";

import type { TabCounts } from "./BotHeader";
import type { PartId, SectionId } from "../sections";

import "./homeMenu.css";

const GO_LIVE = "goLive";
const MEDIA: PartId = "media";

/**
 * TE1 UI: a good bot page's one menu. Setting it up (the workspace's sections, each with its done,
 * needs-you or locked mark, then Go live) and, under More, the page's other sections (Home, Test it,
 * Inbox, Share, What it knows, History, Settings) with their counts. It replaces the tabs, the
 * progress strip and the workspace's own navigator. On a phone it is one "Section" picker.
 * TE1 UI (11 Dec): What it knows is followed by What it can send, its media part, so the media
 * library has a way in of its own.
 */
export const HomeMenu: React.FC<{
  chatbotId: string;
  name: string;
  canEdit: boolean;
  live: boolean;
  /** Before you go live is shown (the good bot isn't live yet). */
  goLiveShown: boolean;
  section: SectionId;
  /** The open section's part (`?part=`): What it can send marks its own item. */
  part?: PartId | null;
  screen: WorkspaceScreenId;
  /** The page's other sections, in order (Edit is the setup group above them). */
  pages: readonly SectionId[];
  counts: TabCounts;
  phone: boolean;
  onScreen: (id: string, target?: string | null) => void;
  onPage: (id: SectionId, part?: PartId) => void;
  /** PL1: the setup group is the part list (the server's `partsLayout`). */
  partsLayout?: boolean;
  /** PL1: the part list's Preview opens Try it (editors only). */
  onTry?: () => void;
}> = ({
  chatbotId,
  name,
  canEdit,
  live,
  goLiveShown,
  section,
  part = null,
  screen,
  pages,
  counts,
  phone,
  onScreen,
  onPage,
  partsLayout = false,
  onTry,
}) => {
  const config = useGetAssistantConfigQuery(chatbotId);
  const checklist = useGetGoLiveChecklistQuery(chatbotId).data;
  const hidden = useHiddenSections(chatbotId, { canEdit, goLiveShown });
  const groups = groupInfoOf(config.data);
  const inSetup = section === "build";
  // Go live opens Before you go live, which lists what is left and links to each (RX1 E3).
  const openGoLive = () => onScreen(GO_LIVE_SCREEN, GO_LIVE);
  const goLiveLabel = WS.progress.steps.goLive;
  const goLiveState = live ? "done" : checklist && !checklist.ok ? "needsYou" : null;
  // More's items: each page, and What it can send right after What it knows.
  const onMedia = section === "knowledge" && part === MEDIA;
  const items: { id: SectionId; part?: PartId; label: string; current: boolean }[] = pages.flatMap(
    id => {
      const page = {
        id,
        label: STRUCTURE.sections[id],
        current: id === section && !(id === "knowledge" && onMedia),
      };
      return id === "knowledge"
        ? [page, { id, part: MEDIA, label: STRUCTURE.parts.media, current: onMedia }]
        : [page];
    },
  );

  const partList = partsLayout ? (
    <PartsMenu
      chatbotId={chatbotId}
      screen={inSetup ? screen : null}
      section={section}
      part={part}
      phone={phone}
      onScreen={id => onScreen(id)}
      onPage={onPage}
      onTry={onTry}
    />
  ) : null;

  if (phone) {
    const setup = WORKSPACE_SECTIONS.filter(s => !hidden.includes(s.id)).map(s => ({
      value: `ws:${s.id}`,
      label: groups.find(g => g.id === s.id)?.label ?? WS.nav.sections[s.id] ?? s.id,
    }));
    const options = [
      // PL1: the parts are in the list above; the picker keeps the open one so it never reads blank.
      ...(partsLayout ? setup.filter(o => inSetup && o.value === `ws:${screen}`) : setup),
      { value: `ws:${GO_LIVE}`, label: goLiveLabel },
      ...items.map(item => ({
        value: item.part ? `page:${item.id}:${item.part}` : `page:${item.id}`,
        label: item.label,
      })),
    ];
    return (
      <div className="ally-home-menu ally-home-menu--phone" data-testid="home-menu">
        {partList}
        <Select
          label={STRUCTURE.shell.picker}
          value={
            inSetup ? `ws:${screen}` : onMedia ? `page:${section}:${MEDIA}` : `page:${section}`
          }
          options={options}
          testId="home-menu-picker"
          onChange={value => {
            const [kind, id, next] = value.split(":");
            if (kind === "page") onPage(id as SectionId, next ? (next as PartId) : undefined);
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
        {partList ?? (
          <SetupNavigator
            chatbotId={chatbotId}
            current={inSetup ? screen : null}
            onSelect={id => onScreen(id)}
            groups={groups}
            hidden={hidden}
          />
        )}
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
            {items.map(item => (
              <li key={item.part ? `${item.id}-${item.part}` : item.id}>
                <Button
                  variant="bare"
                  type="button"
                  className="ally-home-menu__page"
                  aria-current={item.current ? "page" : undefined}
                  onClick={() => onPage(item.id, item.part)}
                  data-testid={item.part ? `menu-${item.id}-${item.part}` : `menu-${item.id}`}
                >
                  <span className="ally-home-menu__page-label">{item.label}</span>
                  {!item.part && <SectionCounts id={item.id} counts={counts} />}
                </Button>
              </li>
            ))}
          </ul>
        </>
      )}
    </nav>
  );
};
