import React, { useState } from "react";

import {
  useDescribeCampaignMutation,
  useGetCampaignTestTargetQuery,
  useGetCampaignsQuery,
  type Campaign,
} from "@api";
import { Button } from "@components/button";
import { ButtonVariant } from "@components/types";
import { StatusPill } from "@components/v2";

import { CampaignForm } from "./CampaignForm";
import { CampaignPreview } from "./CampaignPreview";
import { CampaignResults } from "./CampaignResults";
import { CAMPAIGN_TONE } from "./campaignTone";
import { refusalOf, shortDate } from "./shared";
import { fill } from "../../copy";
import { WA_C } from "../../copy/waC";
import { Group } from "../../fields";
import { Sheet } from "../../ui/Sheet";

const t = WA_C.list;

type Open =
  | { kind: "new" }
  | { kind: "describe" }
  | { kind: "edit"; campaign: Campaign }
  | { kind: "preview"; campaign: Campaign }
  | { kind: "results"; campaign: Campaign };

/**
 * WA-C: Share → Campaigns. The assistant's campaigns with one status set (Draft · Scheduled ·
 * Sending · Paused · Done · Cancelled). A draft opens to edit, then the preview (the one step
 * before Send); anything sent opens to its results. "Describe it" drafts one from a sentence.
 */
export const CampaignsPart: React.FC<{ botId: string; canEdit: boolean }> = ({
  botId,
  canEdit,
}) => {
  const { data, isLoading, isError } = useGetCampaignsQuery(botId);
  const { data: target } = useGetCampaignTestTargetQuery(botId);
  const [open, setOpen] = useState<Open | null>(null);
  const campaigns = data ?? [];
  // The sheet follows the list, so a status change (sent, paused) shows at once.
  const current =
    open && "campaign" in open
      ? (campaigns.find(c => c.id === open.campaign.id) ?? open.campaign)
      : null;

  const openCampaign = (campaign: Campaign) =>
    setOpen(
      campaign.status === "draft"
        ? { kind: canEdit ? "edit" : "results", campaign }
        : { kind: "results", campaign },
    );

  return (
    <div className="ally-home__stack" data-testid="wa-campaigns">
      <Group title={t.title} hint={t.hint}>
        {target && !target.hasNumber && (
          <p className="ally-note" data-testid="wa-campaign-no-number">
            {WA_C.noNumber}
          </p>
        )}
        {canEdit && (
          <div className="ally-home__row">
            <Button
              variant={ButtonVariant.PRIMARY}
              onClick={() => setOpen({ kind: "new" })}
              data-testid="wa-campaign-new"
            >
              {t.add}
            </Button>
            <Button
              variant={ButtonVariant.TERTIARY}
              onClick={() => setOpen({ kind: "describe" })}
              data-testid="wa-campaign-describe"
            >
              {t.describe}
            </Button>
          </div>
        )}
        {isError ? (
          <p className="ally-error" role="alert">
            {t.loadFailed}
          </p>
        ) : isLoading ? null : campaigns.length === 0 ? (
          <p className="ally-field__hint">{t.empty}</p>
        ) : (
          <table className="ally-table" data-testid="wa-campaign-table">
            <thead>
              <tr>
                <th scope="col">{t.columns.name}</th>
                <th scope="col">{t.columns.status}</th>
                <th scope="col">{t.columns.when}</th>
              </tr>
            </thead>
            <tbody>
              {campaigns.map(campaign => (
                <tr key={campaign.id} data-testid="wa-campaign-row">
                  <td>
                    <Button variant={ButtonVariant.TEXT} onClick={() => openCampaign(campaign)}>
                      {campaign.name}
                    </Button>
                  </td>
                  <td>
                    <StatusPill
                      label={WA_C.status[campaign.status]}
                      tone={CAMPAIGN_TONE[campaign.status]}
                    />
                  </td>
                  <td>
                    {shortDate(campaign.startedAt ?? campaign.scheduledAt ?? campaign.createdAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Group>

      {open && (
        <Sheet
          label={
            open.kind === "new"
              ? WA_C.form.newTitle
              : open.kind === "describe"
                ? WA_C.describe.title
                : (current?.name ?? "")
          }
          onClose={() => setOpen(null)}
          testId="wa-campaign-sheet"
        >
          {open.kind === "describe" ? (
            <Describe botId={botId} onDrafted={campaign => setOpen({ kind: "edit", campaign })} />
          ) : open.kind === "new" || open.kind === "edit" ? (
            <CampaignForm
              botId={botId}
              campaign={open.kind === "edit" ? (current ?? undefined) : undefined}
              onSaved={(campaign, next) =>
                setOpen(next ? { kind: "preview", campaign } : { kind: "edit", campaign })
              }
              onDeleted={() => setOpen(null)}
            />
          ) : open.kind === "preview" && current ? (
            <CampaignPreview
              botId={botId}
              campaign={current}
              onBack={() => setOpen({ kind: "edit", campaign: current })}
              onSent={campaign => setOpen({ kind: "results", campaign })}
            />
          ) : current ? (
            <CampaignResults
              botId={botId}
              campaign={current}
              canEdit={canEdit}
              onResent={campaign => setOpen({ kind: "edit", campaign })}
            />
          ) : null}
        </Sheet>
      )}
    </div>
  );
};

/** "Describe it": a sentence becomes a draft to check. Nothing is sent. */
const Describe: React.FC<{ botId: string; onDrafted: (campaign: Campaign) => void }> = ({
  botId,
  onDrafted,
}) => {
  const d = WA_C.describe;
  const [text, setText] = useState("");
  const [describe, describing] = useDescribeCampaignMutation();
  const [error, setError] = useState<string | null>(null);
  const [suggested, setSuggested] = useState<{ body: string; campaign: Campaign } | null>(null);

  const go = async () => {
    setError(null);
    try {
      const result = await describe({ id: botId, description: text.trim() }).unwrap();
      if (result.suggestedBody) {
        setSuggested({ body: result.suggestedBody, campaign: result.campaign });
      } else {
        onDrafted(result.campaign);
      }
    } catch (e) {
      setError(refusalOf(e).message ?? d.failed);
    }
  };

  return (
    <form
      className="ally-home__stack"
      data-testid="wa-campaign-describe-form"
      onSubmit={event => {
        event.preventDefault();
        void go();
      }}
    >
      <label className="ally-field">
        <span>{d.label}</span>
        <textarea
          className="ally-input !w-full"
          rows={3}
          maxLength={1000}
          placeholder={d.placeholder}
          value={text}
          onChange={e => setText(e.target.value)}
          data-testid="wa-campaign-describe-text"
        />
        <span className="ally-field__hint">{d.hint}</span>
      </label>
      {error && (
        <p className="ally-error" role="alert">
          {error}
        </p>
      )}
      {suggested ? (
        <div className="ally-note" data-testid="wa-campaign-suggested">
          <p>{d.suggested}</p>
          <blockquote>{suggested.body}</blockquote>
          <Button variant={ButtonVariant.PRIMARY} onClick={() => onDrafted(suggested.campaign)}>
            {fill(WA_C.form.editTitle, { name: suggested.campaign.name })}
          </Button>
        </div>
      ) : (
        <Button
          type="submit"
          variant={ButtonVariant.PRIMARY}
          disabled={describing.isLoading || text.trim().length < 5}
        >
          {describing.isLoading ? d.going : d.go}
        </Button>
      )}
    </form>
  );
};
