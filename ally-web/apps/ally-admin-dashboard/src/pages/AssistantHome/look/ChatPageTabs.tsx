import React, { useState } from "react";

import { LookTab } from "./LookTab";
import { CP1_COPY } from "../copy/cp1";
import { CustomDomain } from "../sections/CustomDomain";
import { LinkQr } from "../sections/LinkQr";
import { PageLimitsGroup, PagePrechatGroup, PageStatusGroups } from "../sections/Page";
import { Parts } from "../ui/Parts";

import type { BotPageView } from "../../../types/botPage";
import type { SectionProps } from "../sections/props";

const TABS = ["link", "look", "prechat", "limits"] as const;
export type ChatPageTab = (typeof TABS)[number];

/**
 * CP1 (decided 7 Dec): Share → Chat page, in four tabs: Link and QR, Look, Before the chat, Limits.
 * The same pieces as before, plus the Look tab, which replaces Look and feel. A care-team
 * assistant has no web address, so its Link tab has only the page's state and name.
 */
export const ChatPageTabs: React.FC<
  SectionProps & { page: BotPageView | undefined; careTeam: boolean; initial?: ChatPageTab }
> = ({ page, careTeam, initial = "link", ...props }) => {
  const [tab, setTab] = useState<ChatPageTab>(initial);
  const [link, look, prechat, limits] = CP1_COPY.tabs;
  return (
    <section className="cp1-chat-page" aria-label={CP1_COPY.crumbPage} data-testid="chat-page-tabs">
      <h2 className="ally-heading cp1-chat-page__title">{CP1_COPY.crumbPage}</h2>
      <Parts
        parts={TABS}
        value={tab}
        onChange={setTab}
        labels={{ link, look, prechat, limits }}
        testId="chat-page-parts"
      />
      <div id={`part-panel-${tab}`} role="tabpanel" aria-labelledby={`part-tab-${tab}`}>
        {tab === "link" && (
          <div className="ally-home__stack">
            <LinkQr page={page} botId={props.bot.id} canEdit={props.canEdit} />
            {!careTeam && <CustomDomain botId={props.bot.id} canEdit={props.canEdit} />}
            <PageStatusGroups {...props} />
          </div>
        )}
        {tab === "look" && <LookTab {...props} />}
        {tab === "prechat" && <PagePrechatGroup {...props} />}
        {tab === "limits" && <PageLimitsGroup {...props} />}
      </div>
    </section>
  );
};
