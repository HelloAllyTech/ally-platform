import React from "react";

import { useGetBotPageQuery } from "@api";

import { HOME } from "../copy";
import { CustomDomain } from "./CustomDomain";
import { LinkQr } from "./LinkQr";
import { PageSection } from "./Page";
import { ShareGroups } from "./Share";
import { isCareTeam } from "../careTeam";
import { CampaignsPart } from "./whatsapp/CampaignsPart";
import { ContactsPart } from "./whatsapp/ContactsPart";
import { WhoMayChat } from "./WhoMayChat";
import { WidgetSites } from "./WidgetSites";
import { MD1 } from "../copy/md1";
import { STRUCTURE } from "../copy/structure";
import { WA_B } from "../copy/waB";
import { WA_C } from "../copy/waC";
import { Group, SectionHead } from "../fields";
import { Parts } from "../ui/Parts";
import { BuiltInPanel } from "../userLists/ListsSection";
import { TemplatesPart } from "./whatsapp/TemplatesPart";

import type { SectionProps } from "./props";
import type { ChannelsPart } from "../sections";

/**
 * Channels (stage 2): where people reach the assistant. The page (Look and feel, questions
 * before a chat, limits), its link and QR code, who can open it, the website widget, WhatsApp
 * numbers, and the "pages" tool. Pure relocation of the old Page and Share sections.
 *
 * WA-B: two more parts, the WhatsApp templates (with the automatic messages) and contacts.
 * WA-C: a fourth, the campaigns.
 */
export const ChannelsSection: React.FC<
  SectionProps & { part?: ChannelsPart; onPart?: (part: ChannelsPart) => void }
> = ({ part = "reach", onPart, ...props }) => (
  <>
    {/* MD1: a care-team assistant has no WhatsApp, so no templates, contacts or campaigns. */}
    {onPart && !isCareTeam(props.home) && (
      <Parts
        parts={["reach", "templates", "contacts", "campaigns"] as const}
        value={part}
        onChange={onPart}
        labels={{ ...WA_B.parts, campaigns: WA_C.part }}
        testId="channels-parts"
      />
    )}
    <div id={`part-panel-${part}`} role="tabpanel" aria-labelledby={`part-tab-${part}`}>
      {isCareTeam(props.home) ? (
        <Reach {...props} />
      ) : part === "templates" ? (
        <TemplatesPart
          botId={props.bot.id}
          canEdit={props.canEdit}
          safetyPack={(props.bot as { safetyPack?: string | null }).safetyPack}
        />
      ) : part === "contacts" ? (
        <ContactsPart botId={props.bot.id} canEdit={props.canEdit} />
      ) : part === "campaigns" ? (
        <CampaignsPart botId={props.bot.id} canEdit={props.canEdit} />
      ) : (
        <Reach {...props} />
      )}
    </div>
  </>
);

/** Where people reach the assistant: the stack Channels was before WA-B's parts. */
const Reach: React.FC<SectionProps> = props => {
  const { data: page } = useGetBotPageQuery(props.bot.id);
  const careTeam = isCareTeam(props.home);
  return (
    <div className="ally-home__stack" data-testid="channels">
      <div>
        <SectionHead
          title={STRUCTURE.sections.channels}
          subtitle={STRUCTURE.subtitles.channels}
          help={HOME.help.share}
        />
        <LinkQr page={page} botId={props.bot.id} canEdit={props.canEdit} />
      </div>
      {/* MD1: a care-team assistant has no web address, bubble or WhatsApp: it says so instead. */}
      {careTeam && (
        <Group title={MD1.internalOnly.title} testId="care-team-internal-only">
          <p className="ally-body">{MD1.internalOnly.body}</p>
        </Group>
      )}
      {/* Stage 7: the page's own web address, and where the website widget has loaded. */}
      {!careTeam && <CustomDomain botId={props.bot.id} canEdit={props.canEdit} />}
      <PageSection {...props} />
      {!careTeam && <ShareGroups {...props} />}
      {!careTeam && (
        <WidgetSites
          botId={props.bot.id}
          canEdit={props.canEdit}
          pageAccess={props.home?.fields?.pageAccess?.value}
        />
      )}
      <WhoMayChat {...props} />
      <BuiltInPanel
        tool="@pages"
        bot={props.bot}
        home={props.home}
        canEdit={props.canEdit}
        canManage={props.canManage}
        go={props.go}
        standalone
      />
    </div>
  );
};
