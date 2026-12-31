import React, { useState } from "react";

import { useNavigate } from "react-router-dom";

import { Button } from "@ally-ui-mono/design-system";
import { useGetGoLiveChecklistQuery } from "@api";
import { ChatbotStatus } from "@types";

import { manageBotsPath } from "../../BuilderHome/paths";
import { HOME } from "../copy";
import { AiAndCostParts } from "./AiAndCostParts";
import { SAFETY_PRIVACY_COPY } from "../copy/safetyPrivacy";
import { Group, SectionHead, TextField } from "../fields";
import { AiAndCosts } from "./AiAndCosts";
import { BudgetLimits } from "./BudgetLimits";
import { HowItWorksSection } from "./HowItWorks";
import { QuickReplies } from "./QuickReplies";
import { HelplineConfirm, SafetySection } from "./Safety";
import { TeamGroups } from "./Share";
import { StaffAccess } from "./StaffAccess";
import { YourAnswers } from "./YourAnswers";
import { BUILD_COPY } from "../../Onboarding/create/copy";
import { SafetyTermsAgree, SessionConsentConfirm } from "../../Onboarding/create/GoLive";
import { AgentTab } from "../../WhatsAppBot/AgentTab";
import { ChatbotSettingsTab } from "../../WhatsAppBot/ChatbotSettingsTab";
import { isCareTeam } from "../careTeam";
import { STRUCTURE } from "../copy/structure";
import { PlanCard } from "../plan/PlanCard";
import { DuplicateChatbot } from "../safety/DuplicateChatbot";
import { SafetyPrivacy } from "../safety/SafetyPrivacy";
import { RemoveDialog } from "../ui/RemoveDialog";
import { useHomeField } from "../useHomeField";
import { BuiltInPanel } from "../userLists/ListsSection";

import type { SectionProps } from "./props";

const s = STRUCTURE.settings;

/** What an archived chatbot says to anyone who messages it; saves itself (`PATCH :id/home`). */
export const ArchivedMessage: React.FC<Pick<SectionProps, "bot" | "home" | "canEdit">> = ({
  bot,
  home,
  canEdit,
}) => {
  const field = useHomeField(
    bot.id,
    "archivedMessage",
    home.fields.archivedMessage ?? { value: "", version: "" },
    SAFETY_PRIVACY_COPY.archived.failed,
  );
  return (
    <Group title={s.archivedTitle} hint={s.archivedHint} testId="settings-archived-message">
      <TextField
        label={s.archivedTitle}
        field={field}
        disabled={!canEdit}
        multiline
        rows={3}
        maxLength={600}
        placeholder={s.archivedPlaceholder}
      />
    </Group>
  );
};

/**
 * UX3 (U8): the safety settings item completes only once the terms are agreed, so they're here
 * too, beside the other safety settings (before, only on Edit's go-live block).
 */
const SettingsTerms: React.FC<{ botId: string; canEdit: boolean }> = ({ botId, canEdit }) => {
  const { data } = useGetGoLiveChecklistQuery(botId);
  // Nothing until the go-live check answers in full (it can be missing or partial while it rolls out).
  if (!data?.items) return null;
  const agreed = data.items.some(i => i.item === "safety_terms" && i.done);
  const T = SAFETY_PRIVACY_COPY.terms;
  return (
    <Group
      title={T.title}
      hint={agreed ? undefined : T.hint}
      testId="settings-terms"
      block="safety-terms"
    >
      {agreed ? (
        <p className="ds-type-body-compact text-ds-muted">{T.agreed}</p>
      ) : canEdit ? (
        <SafetyTermsAgree chatbotId={botId} agreed={agreed} />
      ) : null}
    </Group>
  );
};

/**
 * SS1 S7: a guided session for people who may be under 18 needs an owner's confirm of the consent
 * arrangements, a safety settings item like the terms, so it's here too. Nothing for any other
 * assistant (the checklist has no such item).
 */
const SettingsSessionConsent: React.FC<{ botId: string; canEdit: boolean }> = ({
  botId,
  canEdit,
}) => {
  const { data } = useGetGoLiveChecklistQuery(botId);
  const item = data?.items?.find(i => i.item === "session_consent");
  if (!item) return null;
  const C = BUILD_COPY.goLive.consent;
  return (
    <Group
      title={C.title}
      hint={item.done ? undefined : item.message}
      testId="settings-session-consent"
      block="session-consent"
    >
      {item.done ? (
        <p className="ds-type-body-compact text-ds-muted">{C.confirmed}</p>
      ) : canEdit ? (
        <SessionConsentConfirm chatbotId={botId} confirmed={item.done} />
      ) : null}
    </Group>
  );
};

/**
 * How the assistant answers (answer mode, model) and its own engine settings (replies, typing,
 * helpline lines, crisis check, consent, limits, retrieval). They used to open in a side panel from
 * the header's More menu; they live here with the rest of the settings now. Owners only, as the
 * menu was, and closed until asked for: they are the longest forms on the page.
 */
const EngineSettings: React.FC<Pick<SectionProps, "bot" | "tryIt">> = ({ bot, tryIt }) => {
  const [open, setOpen] = useState(false);
  return (
    <Group title={s.engineTitle} hint={s.engineHint} testId="settings-engine">
      <div>
        <Button
          type="button"
          variant="link"
          size="sm"
          aria-expanded={open}
          onClick={() => setOpen(o => !o)}
        >
          {open ? s.engineHide : s.engineShow}
        </Button>
      </div>
      {open && (
        <div className="ally-home__classic">
          <AgentTab bot={bot} canEdit onTest={() => tryIt?.()} />
          {/* Owners change Show typing too: it moved from platform admins to owners in A1. */}
          <ChatbotSettingsTab chatbotId={bot.id} chatbotName={bot.name} canEdit isPlatformAdmin />
        </div>
      )}
    </Group>
  );
};

/**
 * Settings (stage 2): everything about how the assistant behaves and who runs it, by pure
 * relocation — Safety, Quick replies (carved out of Personality), How it works, Hand over and
 * Memory (the old tools), people (from Share), what an archived chatbot says, and
 * removing it (from Overview).
 */
export const SettingsSection: React.FC<SectionProps> = props => {
  const { bot, canEdit, canManage } = props;
  const navigate = useNavigate();
  const [removing, setRemoving] = useState(false);
  return (
    <div className="ally-home__stack" data-testid="settings">
      <SectionHead title={STRUCTURE.sections.settings} subtitle={STRUCTURE.subtitles.settings} />
      {/* FIX-14DEC 11: once it's live, "Here's what I'll do" is here, not on Home. */}
      {bot.status === ChatbotStatus.LIVE && (
        <PlanCard botId={bot.id} draft={false} createdAt={bot.createdAt} canEdit={canEdit} live />
      )}
      <SafetySection {...props} />
      {/* TF1 S4: the helpline number a template wrote, waiting for the owner's confirm. */}
      <HelplineConfirm botId={props.bot.id} canEdit={props.canEdit} />
      {/* The setup answers that became safety: the helpline and extra rules. The rest are in What it knows. */}
      <YourAnswers botId={bot.id} canEdit={canEdit} where="settings" go={props.go} />
      <SafetyPrivacy botId={bot.id} canEdit={canEdit} careTeam={isCareTeam(props.home)} />
      <SettingsTerms botId={bot.id} canEdit={canEdit} />
      <SettingsSessionConsent botId={bot.id} canEdit={canEdit} />
      {bot.connectors.length > 0 && (
        <Group title={s.repliesTitle} hint={s.repliesHint} testId="settings-quick-replies">
          <QuickReplies botId={bot.id} canEdit={canEdit} />
        </Group>
      )}
      <HowItWorksSection {...props} />
      <BuiltInPanel
        tool="@memory"
        bot={bot}
        home={props.home}
        canEdit={canEdit}
        canManage={canManage}
        go={props.go}
        standalone
      />
      <BuiltInPanel
        tool="@handover"
        bot={bot}
        home={props.home}
        canEdit={canEdit}
        canManage={canManage}
        go={props.go}
        standalone
      />
      <TeamGroups {...props} />
      <BudgetLimits {...props} />
      <AiAndCosts {...props} />
      <AiAndCostParts {...props} />
      <StaffAccess {...props} />
      {canManage && <EngineSettings bot={bot} tryIt={props.tryIt} />}
      <ArchivedMessage bot={bot} home={props.home} canEdit={canEdit} />
      <DuplicateChatbot botId={bot.id} canEdit={canEdit} />
      {canManage && (
        <Group title={s.archiveTitle} testId="settings-remove">
          <div>
            <Button type="button" variant="danger" size="sm" onClick={() => setRemoving(true)}>
              {HOME.overview.remove}
            </Button>
            {removing && (
              <RemoveDialog
                bot={bot}
                onClose={() => setRemoving(false)}
                onRemoved={() => navigate(manageBotsPath())}
              />
            )}
          </div>
        </Group>
      )}
    </div>
  );
};
