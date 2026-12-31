import React, { useEffect, useState } from "react";

import { Button, DateField, Field } from "@ally-ui-mono/design-system";
import {
  useGetCampaignTestTargetQuery,
  usePreviewCampaignMutation,
  useSendCampaignMutation,
  useTestCampaignMutation,
  type Campaign,
  type CampaignPreview as Preview,
} from "@api";
import { SegmentedToggle } from "@components/toggle-switch/SegmentedToggle";

import { refusalOf, shortDate } from "./shared";
import { HOME, fill } from "../../copy";
import { WA_B } from "../../copy/waB";
import { WA_C } from "../../copy/waC";
import { todayIn } from "../../userLists/format";

const t = WA_C.preview;

/** The cost line: rupees at the set rate, dollars only when no rate is set. Money appears only here. */
export const costLine = (preview: Preview): string => {
  if (preview.costInr !== null) {
    return fill(t.cost, { inr: preview.costInr.toLocaleString("en-IN") });
  }
  return fill(t.costUsd, { usd: (preview.costUsdMicros / 1_000_000).toFixed(2) });
};

/** Whether the credits cover the estimate. Never an amount: only the cost line shows money. */
export const creditsCover = (preview: Preview): boolean =>
  preview.credits.available &&
  (preview.credits.remainingUsd === null ||
    preview.credits.remainingUsd >= preview.costUsdMicros / 1_000_000);

/**
 * WA-C §1: the one step before Send. How many will get it and who won't (and why), the cost,
 * whether the credits cover it, a test to the owner's own number, and now or at a time on the
 * assistant's clock. Send is the one primary action, and only here.
 */
export const CampaignPreview: React.FC<{
  botId: string;
  campaign: Campaign;
  onBack: () => void;
  onSent: (campaign: Campaign) => void;
}> = ({ botId, campaign, onBack, onSent }) => {
  const [preview, previewing] = usePreviewCampaignMutation();
  const [test, testing] = useTestCampaignMutation();
  const [send, sending] = useSendCampaignMutation();
  const { data: target } = useGetCampaignTestTargetQuery(botId);
  const [result, setResult] = useState<Preview | null>(null);
  const [failed, setFailed] = useState(false);
  const [testNote, setTestNote] = useState<string | null>(null);
  const [when, setWhen] = useState<"now" | "later">("now");
  const [at, setAt] = useState("");
  const [atDay, atTime = ""] = at.split("T");
  const zone = target?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setFailed(false);
    preview({ id: botId, campaignId: campaign.id })
      .unwrap()
      .then(setResult)
      .catch(() => setFailed(true));
  }, [botId, campaign.id, preview]);

  const runTest = async () => {
    setTestNote(null);
    try {
      const sent = await test({ id: botId, campaignId: campaign.id }).unwrap();
      setTestNote(
        sent.status === "sent"
          ? t.testSent
          : sent.status === "queued"
            ? t.testWaiting
            : fill(t.testNotSent, {
                reason: WA_B.sends.reasons[sent.reason ?? ""] ?? sent.reason ?? "",
              }),
      );
    } catch (e) {
      const refusal = refusalOf(e);
      setTestNote(refusal.errorCode === "no_account_phone" ? t.noPhone : (refusal.message ?? ""));
    }
  };

  const go = async () => {
    setError(null);
    try {
      const done = await send({
        id: botId,
        campaignId: campaign.id,
        ...(when === "later" && at ? { scheduledLocal: at } : {}),
      }).unwrap();
      onSent(done);
    } catch (e) {
      setError(refusalOf(e).message ?? t.sendFailed);
    }
  };

  if (failed) {
    return (
      <p className="ally-error-gap ds-type-caption text-ds-danger" role="alert">
        {WA_C.results.loadFailed}
      </p>
    );
  }
  if (!result || previewing.isLoading) {
    return (
      <p className="ds-type-body-compact text-ds-muted" role="status">
        {t.checking}
      </p>
    );
  }

  const skipped = Object.entries(result.skipped).filter(([, n]) => n > 0);
  const n = result.willSend;
  const blocked = !!result.templateProblem || n === 0 || !creditsCover(result);
  const sendLabel =
    when === "later" ? fill(t.schedule, { n }) : n === 1 ? t.sendOne : fill(t.send, { n });

  return (
    <div className="ally-home__stack" data-testid="wa-campaign-preview">
      <h3 className="ally-home__strong">{t.title}</h3>
      {result.templateProblem ? (
        <p className="ally-error-gap ds-type-caption text-ds-danger" role="alert">
          {t.templateProblem[result.templateProblem]}
        </p>
      ) : (
        <p className="ally-home__strong" data-testid="wa-campaign-will-send">
          {n === 0 ? t.nobody : n === 1 ? t.willSendOne : fill(t.willSend, { n })}
        </p>
      )}
      {result.waitForQuietHours > 0 && result.quietUntil && (
        <p className="ds-type-body-compact text-ds-muted">
          {fill(t.waiting, { n: result.waitForQuietHours, time: shortDate(result.quietUntil) })}
        </p>
      )}
      {result.overDailyLimit > 0 && (
        <p className="ds-type-body-compact text-ds-muted">
          {fill(t.overLimit, { n: result.overDailyLimit, limit: n - result.overDailyLimit })}
        </p>
      )}
      {skipped.length > 0 && (
        <div>
          <p className="ally-home__strong">{t.skippedTitle}</p>
          <ul className="ally-list" data-testid="wa-campaign-skipped">
            {skipped.map(([reason, count]) => (
              <li key={reason}>
                {t.skipped[reason] ?? reason}: {count}
              </li>
            ))}
          </ul>
        </div>
      )}
      {result.category && <p className="ds-type-body-compact text-ds-muted">{t.category}</p>}
      {n > 0 && (
        <div>
          <p data-testid="wa-campaign-cost">{costLine(result)}</p>
          <p className="ally-field__hint ds-type-body-compact">{t.costNote}</p>
          <p
            className={
              creditsCover(result)
                ? "ds-type-body-compact text-ds-muted"
                : "ally-error-gap ds-type-caption text-ds-danger"
            }
          >
            {creditsCover(result) ? t.creditsOk : t.creditsShort}
          </p>
        </div>
      )}

      <div className="ally-home__stack">
        {target?.last4 ? (
          <Button
            variant="secondary"
            onClick={() => void runTest()}
            disabled={testing.isLoading || !!result.templateProblem}
            data-testid="wa-campaign-test"
          >
            {testing.isLoading
              ? t.testing
              : fill(t.test, { code: target.countryCode ?? "91", last4: target.last4 })}
          </Button>
        ) : (
          <p className="ally-field__hint ds-type-body-compact">{t.noPhone}</p>
        )}
        {testNote && (
          <p className="ds-type-body-compact text-ds-muted" role="status">
            {testNote}
          </p>
        )}
      </div>

      <fieldset className="ally-home__stack">
        <legend className="ally-home__strong">{t.when}</legend>
        <SegmentedToggle<"now" | "later">
          label={t.when}
          value={when}
          options={[
            { value: "now", label: t.now },
            { value: "later", label: t.later },
          ]}
          onChange={setWhen}
        />
        {when === "later" && (
          <fieldset className="ally-field" data-testid="wa-campaign-at">
            <legend className="ally-field__label ds-type-label">{t.at}</legend>
            <Field label={HOME.userLists.picker.date}>
              <DateField
                value={atDay}
                min={todayIn(zone)}
                onValueChange={day => setAt(`${day}T${atTime || "10:00"}`)}
              />
            </Field>
            <Field label={HOME.userLists.picker.time}>
              <DateField
                kind="time"
                value={atTime}
                onChange={e => setAt(`${atDay || todayIn(zone)}T${e.target.value}`)}
              />
            </Field>
            {target?.timeZone && (
              <span className="ally-field__hint ds-type-body-compact">
                {fill(t.zoneNote, { zone: target.timeZone })}
              </span>
            )}
          </fieldset>
        )}
      </fieldset>

      {error && (
        <p className="ally-error-gap ds-type-caption text-ds-danger" role="alert">
          {error}
        </p>
      )}
      <div className="ally-home__row">
        <Button
          variant="primary"
          onClick={() => void go()}
          disabled={blocked || sending.isLoading || (when === "later" && !at)}
          data-testid="wa-campaign-send"
        >
          {sending.isLoading ? t.sending : sendLabel}
        </Button>
        <Button variant="ghost" onClick={onBack}>
          {t.back}
        </Button>
      </div>
    </div>
  );
};
