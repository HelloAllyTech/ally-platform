import React, { useState } from "react";

import { Button, Checkbox, Dropdown, Field, Input, RadioGroup } from "@ally-ui-mono/design-system";
import {
  useGetAiCostsQuery,
  useGetOwnKeyQuery,
  useSetAiSettingsMutation,
  useSetBotLimitsMutation,
} from "@api";
import type { AiCosts, AiCostsFull, AiCostsStatus, PrivacyLevel, UsageGroup } from "@api";
import { useConfirm } from "@components/confirm-dialog";

import { saveAskingBelowSpend } from "../../Credits/belowSpend";
import { BUDGET_COPY } from "../../Credits/copy";
import { fromMicros, moneyMicros, parseDollars } from "../../Credits/format";
import {
  AI_COSTS_COPY as C,
  OWN_KEY_CARD_COPY,
  USAGE_GROUP_LABELS,
} from "../../Credits/walletCopy";
import { fill } from "../copy";
import { Group } from "../fields";

import type { SectionProps } from "./props";

type Note = { ok: boolean; text: string } | null;

const PRIVACY: PrivacyLevel[] = ["strict", "standard", "open"];

/** The server's own words for a refusal (W16–W23), else the generic one. */
const serverMessage = (error: unknown): string => {
  const message = (error as { data?: { message?: unknown } } | undefined)?.data?.message;
  return typeof message === "string" && message ? message : BUDGET_COPY.failed;
};

const noteView = (n: Note, testId: string) =>
  n && (
    <p
      className={n.ok ? "ally-field__hint" : "ally-error-gap ds-type-caption text-ds-danger"}
      role={n.ok ? "status" : "alert"}
      data-testid={testId}
    >
      {n.text}
    </p>
  );

const amountText = (micros: number | null) => {
  const usd = fromMicros(micros);
  return usd === null ? "" : String(usd);
};

/**
 * MESH2: Settings → AI and costs, under Budget and sharing. The bot's own monthly limit and
 * per-conversation limit, its privacy level and its models. The creator sees amounts and edits;
 * other owners see statuses only. Draws nothing while the wallet is off (the server says 404) or
 * for people who don't see money (403).
 */
export const AiAndCosts: React.FC<SectionProps> = ({ bot }) => {
  const { data, isError } = useGetAiCostsQuery(bot.id);
  // Anything but this card's own shape (an old server, a proxy page) draws nothing.
  if (isError || typeof data?.readOnly !== "boolean" || !data.modelChoice) return null;
  if (!isFull(data)) return <AiCostsStatusCard data={data as AiCostsStatus} />;
  return <AiCostsForm key={JSON.stringify(data.limits)} botId={bot.id} data={data} />;
};

const isFull = (data: AiCosts): data is AiCostsFull => data.readOnly === false;

const AiCostsStatusCard: React.FC<{ data: AiCostsStatus }> = ({ data }) => (
  <Group title={C.title} hint={C.intro} testId="settings-ai-costs">
    {data.monthLimit && (
      <p data-testid="ai-costs-month-status" data-status={data.monthLimit}>
        <strong>{BUDGET_COPY.status[data.monthLimit]}</strong>
        {data.monthLimit === "used_up" ? ` · ${C.pausedAtLimit}` : ""}
      </p>
    )}
    <p className="ds-type-body text-ds-ink-2">
      {C.privacyLabel}: {C.privacy[data.privacy]}
    </p>
    <p className="ds-type-body text-ds-ink-2">
      {C.modelsLabel}: {data.modelChoice.mode === "own" ? C.modelsOwn : C.modelsStandard}
    </p>
    <p className="ally-field__hint ds-type-body-compact" data-testid="ai-costs-creator-only">
      {C.creatorOnly} {data.askCreator}
    </p>
  </Group>
);

const AiCostsForm: React.FC<{ botId: string; data: AiCostsFull }> = ({ botId, data }) => {
  const [saveLimits, { isLoading: savingLimits }] = useSetBotLimitsMutation();
  const [saveAi, { isLoading: savingAi }] = useSetAiSettingsMutation();
  // The creator usually pays; anyone else gets 403 and the line is simply not shown.
  const { data: ownKey } = useGetOwnKeyQuery();
  const [month, setMonth] = useState(amountText(data.limits.month.capMicros));
  const [conversation, setConversation] = useState(amountText(data.limits.conversation.capMicros));
  const [privacy, setPrivacy] = useState<PrivacyLevel>(data.privacy);
  const [accepted, setAccepted] = useState(false);
  const [mode, setMode] = useState(data.modelChoice.mode);
  const byParts = data.modelChoice.setBy === "parts";
  const [picked, setPicked] = useState<Partial<Record<UsageGroup, string>>>(
    data.modelChoice.groups,
  );
  const [limitsNote, setLimitsNote] = useState<Note>(null);
  const [aiNote, setAiNote] = useState<Note>(null);
  const { confirm, dialog } = useConfirm();

  const monthCap = data.limits.month.capMicros;
  const atLimit =
    data.limits.month.atLimit ?? (monthCap !== null && data.limits.month.usedMicros >= monthCap);
  const keyFailing = ownKey?.fundingMode === "own_key" && Boolean(ownKey.key?.failingSince);
  // MESH3-FX E (M12-14): "about $x a reply" for the model that answers: the one picked here, else
  // the server's estimate on the model really answering. Never the list's first (cheapest) model.
  const perReply =
    mode === "own" && picked.answering && !byParts
      ? data.pricePerReplyMicros[picked.answering]
      : (data.replyEstimate?.micros ?? null);

  const submitLimits = async (event: React.FormEvent) => {
    event.preventDefault();
    const monthUsd = parseDollars(month);
    const conversationUsd = parseDollars(conversation);
    if (Number.isNaN(monthUsd) || Number.isNaN(conversationUsd))
      return setLimitsNote({ ok: false, text: BUDGET_COPY.failed });
    setLimitsNote(null);
    try {
      // FX17 A4: below this month's spend, the server's sentence is shown and the builder asked.
      const saved = await saveAskingBelowSpend(
        acceptBelowSpend =>
          saveLimits({ id: botId, monthUsd, conversationUsd, acceptBelowSpend }).unwrap(),
        confirm,
      );
      if (saved) setLimitsNote({ ok: true, text: BUDGET_COPY.saved });
    } catch (error) {
      setLimitsNote({ ok: false, text: serverMessage(error) });
    }
  };

  const submitAi = async (event: React.FormEvent) => {
    event.preventDefault();
    try {
      await saveAi({
        id: botId,
        privacyLevel: privacy,
        acceptOpenWarning: privacy === "open" ? accepted : undefined,
        // MESH3-FX C: while the parts set models, this card never writes them.
        ...(byParts
          ? {}
          : { modelChoice: mode === "own" ? { mode, groups: picked } : { mode: "standard" } }),
      }).unwrap();
      setAiNote({ ok: true, text: BUDGET_COPY.saved });
    } catch (error) {
      setAiNote({ ok: false, text: serverMessage(error) });
    }
  };

  const modelOptions = [
    { value: "", label: C.modelsStandard },
    ...data.models.map(model => {
      const price = data.pricePerReplyMicros[model];
      return {
        value: model,
        label:
          price === null || price === undefined
            ? model
            : `${model}${fill(C.perReply, { perReply: moneyMicros(price) })}`,
      };
    }),
  ];

  return (
    <Group title={C.title} hint={C.intro} testId="settings-ai-costs">
      {atLimit && (
        <p className="ds-type-body text-ds-ink-2" role="status" data-testid="ai-costs-at-limit">
          <strong>{C.pausedAtLimit}</strong>
        </p>
      )}
      {keyFailing && (
        <p className="ds-type-body text-ds-ink-2" role="status" data-testid="ai-costs-key-failing">
          <strong>{C.pausedKeyFailing}</strong>
        </p>
      )}
      <p className="ds-type-body text-ds-ink-2" data-testid="ai-costs-this-month">
        {fill(C.thisMonth, { amount: moneyMicros(data.usage.totalMicros) })}
        {perReply !== null && perReply !== undefined
          ? fill(C.perReply, { perReply: moneyMicros(perReply) })
          : ""}
      </p>
      {/* FX20 G3 (T20-17): the figure the limit counts, beside the month's whole spend. */}
      {monthCap !== null && (
        <p className="ds-type-body-compact text-ds-muted" data-testid="ai-costs-limit-counts">
          {fill(C.limitCounts, { amount: moneyMicros(data.limits.month.usedMicros) })}
        </p>
      )}

      <form onSubmit={submitLimits} noValidate data-testid="ai-costs-limits">
        {dialog}
        <Field label={C.monthLabel} id={`ai-month-${botId}`} hint={C.monthHelp}>
          <Input
            inputMode="decimal"
            placeholder="$"
            value={month}
            onChange={e => setMonth(e.target.value)}
            data-testid="ai-costs-month"
          />
        </Field>
        <Field label={C.conversationLabel} id={`ai-conv-${botId}`}>
          <Input
            inputMode="decimal"
            placeholder="$"
            value={conversation}
            onChange={e => setConversation(e.target.value)}
            data-testid="ai-costs-conversation"
          />
        </Field>
        <p
          className="ally-field__hint ds-type-body-compact"
          data-testid="ai-costs-conversation-hint"
        >
          {fill(C.conversationHelp, {
            hint: moneyMicros(data.limits.conversation.hintMicros),
          })}
        </p>
        <Button variant="secondary" type="submit" disabled={savingLimits}>
          {OWN_KEY_CARD_COPY.save}
        </Button>
        {noteView(limitsNote, "ai-costs-limits-note")}
      </form>

      <form onSubmit={submitAi} noValidate data-testid="ai-costs-settings">
        <fieldset>
          <legend className="ally-field__label ds-type-label">{C.privacyLabel}</legend>
          <RadioGroup
            label={C.privacyLabel}
            options={PRIVACY.map(level => ({ value: level, label: C.privacy[level] }))}
            value={privacy}
            onValueChange={value => setPrivacy(value as PrivacyLevel)}
          />
          {data.packDefault === "strict" && (
            <p
              className="ally-field__hint ds-type-body-compact"
              data-testid="ai-costs-pack-default"
            >
              {C.packDefault}
            </p>
          )}
          {privacy === "open" && data.privacy !== "open" && (
            <Checkbox
              label={C.openWarning}
              checked={accepted}
              onCheckedChange={setAccepted}
              data-testid="ai-costs-open-warning"
            />
          )}
        </fieldset>

        {byParts ? (
          <fieldset data-testid="ai-costs-models-by-parts">
            <legend className="ally-field__label ds-type-label">{C.modelsLabel}</legend>
            <p className="ds-type-body text-ds-ink-2">
              {data.modelChoice.mode === "own" ? C.modelsOwn : C.modelsStandard}
            </p>
            {data.groups
              .filter(({ group }) => data.modelChoice.groups[group])
              .map(({ group }) => (
                <p
                  key={group}
                  className="ds-type-body text-ds-ink-2"
                  data-testid={`ai-costs-model-${group}`}
                >
                  {USAGE_GROUP_LABELS[group]}: {data.modelChoice.groups[group]}
                </p>
              ))}
            <p className="ally-field__hint ds-type-body-compact">{C.modelsPerPart}</p>
          </fieldset>
        ) : (
          <fieldset>
            <legend className="ally-field__label ds-type-label">{C.modelsLabel}</legend>
            <RadioGroup
              label={C.modelsLabel}
              options={[
                { value: "standard", label: C.modelsStandard },
                { value: "own", label: C.modelsOwn },
              ]}
              value={mode}
              onValueChange={value => setMode(value as typeof mode)}
            />
            {mode === "own" && (
              <>
                <p className="ally-field__hint ds-type-body-compact">{C.modelsOwnHelp}</p>
                {data.groups.map(({ group }) => (
                  <div key={group} data-testid={`ai-costs-model-${group}`}>
                    <Field label={USAGE_GROUP_LABELS[group]}>
                      <Dropdown
                        value={picked[group] ?? ""}
                        options={modelOptions}
                        onValueChange={value =>
                          setPicked(current => ({ ...current, [group]: value || undefined }))
                        }
                      />
                    </Field>
                  </div>
                ))}
              </>
            )}
          </fieldset>
        )}
        <Button variant="secondary" type="submit" disabled={savingAi}>
          {OWN_KEY_CARD_COPY.save}
        </Button>
        {noteView(aiNote, "ai-costs-settings-note")}
      </form>
    </Group>
  );
};
