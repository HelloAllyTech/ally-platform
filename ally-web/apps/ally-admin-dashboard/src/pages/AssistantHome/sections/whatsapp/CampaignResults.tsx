import React, { useState } from "react";

import { Button } from "@ally-ui-mono/design-system";
import {
  useCancelCampaignMutation,
  useGetCampaignRecipientsQuery,
  useGetCampaignResultsQuery,
  usePauseCampaignMutation,
  useResendCampaignMutation,
  useResumeCampaignMutation,
  type Campaign,
} from "@api";

import { CAMPAIGN_TONE } from "./campaignTone";
import { shortDate } from "./shared";
import { fill } from "../../copy";
import { WA_B } from "../../copy/waB";
import { WA_C } from "../../copy/waC";
import { StatusTag } from "../../ui/StatusTag";

const t = WA_C.results;

/**
 * WA-C §2: a sent campaign. Its status (a paused one says why, with Resume), the counts from the
 * send engine and WhatsApp's ticks (sent, delivered, read, replied, opted out, failed with
 * reasons), each person on request, and a new draft for the people who didn't read it.
 */
export const CampaignResults: React.FC<{
  botId: string;
  campaign: Campaign;
  canEdit: boolean;
  onResent: (campaign: Campaign) => void;
}> = ({ botId, campaign, canEdit, onResent }) => {
  const ref = { id: botId, campaignId: campaign.id };
  const live = campaign.status === "sending" || campaign.status === "scheduled";
  const { data: results, isError } = useGetCampaignResultsQuery(ref, {
    pollingInterval: live ? 15_000 : 0,
  });
  const [showPeople, setShowPeople] = useState(false);
  const { data: people } = useGetCampaignRecipientsQuery(ref, { skip: !showPeople });
  const [pause, pausing] = usePauseCampaignMutation();
  const [resume, resuming] = useResumeCampaignMutation();
  const [cancel, cancelling] = useCancelCampaignMutation();
  const [resend, resending] = useResendCampaignMutation();
  const [confirmStop, setConfirmStop] = useState(false);

  const notRead = results ? Math.max(0, results.sent - results.read - results.failed) : 0;
  const running = ["scheduled", "sending", "paused"].includes(campaign.status);

  return (
    <div className="ally-home__stack" data-testid="wa-campaign-results">
      <div className="ally-home__row">
        <StatusTag label={WA_C.status[campaign.status]} tone={CAMPAIGN_TONE[campaign.status]} />
        {campaign.status === "scheduled" && campaign.scheduledAt && (
          <span className="ds-type-body-compact text-ds-muted">
            {fill(t.scheduledFor, { when: shortDate(campaign.scheduledAt) })}
          </span>
        )}
      </div>
      {campaign.status === "paused" && (
        <div className="ally-note" role="status" data-testid="wa-campaign-paused">
          <p>{WA_C.paused[campaign.pausedReason ?? "owner"]}</p>
          {canEdit && (
            <Button
              variant="primary"
              onClick={() => void resume(ref)}
              disabled={resuming.isLoading}
              data-testid="wa-campaign-resume"
            >
              {t.resume}
            </Button>
          )}
        </div>
      )}

      {isError ? (
        <p className="ally-error-gap ds-type-caption text-ds-danger" role="alert">
          {t.loadFailed}
        </p>
      ) : results ? (
        <>
          <dl className="ally-stats" data-testid="wa-campaign-counts">
            {(
              [
                ["sent", results.sent],
                ["delivered", results.delivered],
                ["read", results.read],
                ["replied", results.replied],
                ["optedOut", results.optedOut],
                ["failed", results.failed],
                ["waiting", results.waiting],
              ] as const
            ).map(([key, value]) => (
              <div key={key}>
                <dt>{t[key]}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          {Object.keys(results.skipped).length > 0 && (
            <p className="ds-type-body-compact text-ds-muted">
              {t.skipped}:{" "}
              {Object.entries(results.skipped)
                .map(([reason, n]) => `${WA_C.preview.skipped[reason] ?? reason} ${n}`)
                .join(" · ")}
            </p>
          )}
          {results.failedReasons.length > 0 && (
            <div>
              <p className="ally-home__strong">{t.failedTitle}</p>
              <ul className="ally-list">
                {results.failedReasons.map(r => (
                  <li key={r.reason}>
                    {WA_B.sends.reasons[r.reason] ?? r.reason} ({r.count})
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      ) : null}

      {canEdit && (
        <div className="ally-home__row">
          {campaign.status === "sending" && (
            <Button
              variant="secondary"
              onClick={() => void pause(ref)}
              disabled={pausing.isLoading}
            >
              {t.pause}
            </Button>
          )}
          {running &&
            (confirmStop ? (
              <span className="ally-home__row" role="group">
                <span className="ds-type-body-compact text-ds-muted">{t.cancelConfirm}</span>
                <Button
                  variant="secondary"
                  onClick={() => void cancel(ref).then(() => setConfirmStop(false))}
                  disabled={cancelling.isLoading}
                >
                  {t.cancel}
                </Button>
              </span>
            ) : (
              <Button variant="ghost" onClick={() => setConfirmStop(true)}>
                {t.cancel}
              </Button>
            ))}
          {["sending", "paused", "done"].includes(campaign.status) && notRead > 0 && (
            <span className="ally-home__stack">
              <Button
                variant="secondary"
                onClick={() => void resend(ref).unwrap().then(onResent)}
                disabled={resending.isLoading}
                data-testid="wa-campaign-resend"
              >
                {t.resend}
              </Button>
              <span className="ally-field__hint ds-type-body-compact">
                {fill(t.resendNote, { n: notRead })}
              </span>
            </span>
          )}
        </div>
      )}

      <Button variant="ghost" onClick={() => setShowPeople(s => !s)}>
        {t.peopleTitle}
      </Button>
      {showPeople && people && (
        <table className="ally-table" data-testid="wa-campaign-people">
          <tbody>
            {people.map(p => (
              <tr key={p.contactId}>
                <td>{p.name ?? (p.last4 ? fill(t.number, { last4: p.last4 }) : "")}</td>
                <td>{p.last4 ? fill(t.number, { last4: p.last4 }) : ""}</td>
                <td>
                  {t.state[p.state] ?? p.state}
                  {p.repliedAt ? ` · ${t.replied}` : ""}
                  {p.optedOutAt ? ` · ${t.optedOut}` : ""}
                </td>
                <td className="ds-type-body-compact text-ds-muted">
                  {p.failedReason ??
                    (p.skipReason ? (WA_C.preview.skipped[p.skipReason] ?? p.skipReason) : "")}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
};
