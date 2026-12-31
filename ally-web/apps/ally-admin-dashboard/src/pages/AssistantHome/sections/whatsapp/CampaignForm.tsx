import React, { useMemo, useState } from "react";

import { Button, DateField, Dropdown, Field, Input } from "@ally-ui-mono/design-system";
import {
  useCreateCampaignMutation,
  useDeleteCampaignMutation,
  useGetContactTagsQuery,
  useGetMessageTemplatesQuery,
  useGetUserListsQuery,
  useUpdateCampaignMutation,
  type Campaign,
  type CampaignAudience,
  type CampaignVariable,
} from "@api";

import { refusalOf } from "./shared";
import { WA_C } from "../../copy/waC";

const t = WA_C.form;

/** How many `{{n}}` a template body has. */
export const detailCount = (body: string): number => {
  const numbers = [...body.matchAll(/\{\{\s*(\d+)\s*\}\}/g)].map(m => Number(m[1]));
  return numbers.length ? Math.max(...numbers) : 0;
};

type Source = "text" | "person_name" | "assistant_name" | "organisation_name";
const SOURCES: Source[] = ["text", "person_name", "assistant_name", "organisation_name"];

const sourceOf = (v: CampaignVariable | undefined): Source =>
  v && "source" in v ? v.source : "text";

/**
 * WA-C §1: a campaign's draft. Who gets it (tags, a list's entries, a recent chat; always only
 * people who agreed to campaigns), which approved Marketing template, and what fills each detail.
 * "Check who gets it" saves and moves on to the preview, the one step before Send.
 */
export const CampaignForm: React.FC<{
  botId: string;
  campaign?: Campaign;
  onSaved: (campaign: Campaign, next: boolean) => void;
  onDeleted: () => void;
}> = ({ botId, campaign, onSaved, onDeleted }) => {
  const [name, setName] = useState(campaign?.name ?? "");
  const [audience, setAudience] = useState<CampaignAudience>(campaign?.audience ?? {});
  const [templateKey, setTemplateKey] = useState(
    campaign?.template ? `${campaign.template.name}|${campaign.template.language}` : "",
  );
  const [variables, setVariables] = useState<Record<string, CampaignVariable>>(
    campaign?.variables ?? {},
  );
  const [error, setError] = useState<string | null>(null);
  const { data: templates } = useGetMessageTemplatesQuery(botId);
  const { data: tags } = useGetContactTagsQuery(botId);
  const { data: lists } = useGetUserListsQuery(botId);
  const [create, creating] = useCreateCampaignMutation();
  const [update, updating] = useUpdateCampaignMutation();
  const [remove] = useDeleteCampaignMutation();
  const busy = creating.isLoading || updating.isLoading;

  const marketing = (templates ?? []).filter(
    x => x.status === "approved" && x.category === "MARKETING",
  );
  const chosen = marketing.find(x => `${x.name}|${x.language}` === templateKey);
  const details = chosen ? detailCount(chosen.content.body) : 0;
  const list = (lists ?? []).find(l => l.key === audience.listEntries?.collectionKey);
  const statusValues = useMemo(
    () => list?.fields.find(f => f.key === "status")?.options?.values ?? [],
    [list],
  );

  const save = async (next: boolean) => {
    setError(null);
    const body = {
      name: name.trim(),
      audience,
      template: chosen ? { name: chosen.name, language: chosen.language, id: chosen.id } : null,
      variables,
    };
    try {
      const saved = campaign
        ? await update({ id: botId, campaignId: campaign.id, ...body }).unwrap()
        : await create({ id: botId, ...body }).unwrap();
      onSaved(saved, next);
    } catch (e) {
      setError(refusalOf(e).message ?? t.saveFailed);
    }
  };

  const setVariable = (n: number, value: CampaignVariable) =>
    setVariables(v => ({ ...v, [String(n)]: value }));

  return (
    <form
      className="ally-home__stack"
      data-testid="wa-campaign-form"
      onSubmit={event => {
        event.preventDefault();
        void save(true);
      }}
    >
      <label className="ally-field">
        <span>{t.name}</span>
        <span className="ally-field__hint ds-type-body-compact">{t.nameHint}</span>
        <Input
          value={name}
          maxLength={120}
          onChange={e => setName(e.target.value)}
          data-testid="wa-campaign-name"
        />
      </label>

      <fieldset className="ally-home__stack">
        <legend className="ally-home__strong">{t.audienceTitle}</legend>
        <p className="ally-field__hint ds-type-body-compact">{t.audienceHint}</p>
        <Field label={t.tags}>
          <Dropdown
            value={audience.tags?.[0] ?? ""}
            options={[
              { value: "", label: t.everyone },
              ...(tags ?? []).map(x => ({ value: x.tag, label: `${x.tag} (${x.count})` })),
            ]}
            onValueChange={value =>
              setAudience(a => {
                const next = { ...a };
                if (value) next.tags = [value];
                else delete next.tags;
                return next;
              })
            }
          />
        </Field>
        <Field label={t.list}>
          <Dropdown
            value={audience.listEntries?.collectionKey ?? ""}
            options={[
              { value: "", label: t.anyList },
              ...(lists ?? []).map(l => ({ value: l.key, label: l.name })),
            ]}
            onValueChange={value =>
              setAudience(a => {
                const next = { ...a };
                if (value) next.listEntries = { collectionKey: value };
                else delete next.listEntries;
                return next;
              })
            }
          />
        </Field>
        {audience.listEntries && statusValues.length > 0 && (
          <Field label={t.statuses}>
            <Dropdown
              value={audience.listEntries.statuses?.[0] ?? ""}
              options={[
                { value: "", label: t.anyList },
                ...statusValues.map(s => ({ value: s, label: s })),
              ]}
              onValueChange={value =>
                setAudience(a => ({
                  ...a,
                  listEntries: {
                    ...a.listEntries!,
                    ...(value ? { statuses: [value] } : { statuses: undefined }),
                  },
                }))
              }
            />
          </Field>
        )}
        {audience.listEntries && (
          <Field label={t.startsOn}>
            <DateField
              value={audience.listEntries.startsOn ?? ""}
              onValueChange={value =>
                setAudience(a => ({
                  ...a,
                  listEntries: { ...a.listEntries!, startsOn: value || undefined },
                }))
              }
            />
          </Field>
        )}
        <label className="ally-field">
          <span>{t.lastChat}</span>
          <span className="ally-home__row">
            <Input
              type="number"
              min={1}
              max={365}
              value={audience.lastChatWithinDays ?? ""}
              onChange={e =>
                setAudience(a => {
                  const next = { ...a };
                  const days = Number(e.target.value);
                  if (days > 0) next.lastChatWithinDays = days;
                  else delete next.lastChatWithinDays;
                  return next;
                })
              }
              data-testid="wa-campaign-days"
            />
            <span>{t.days}</span>
          </span>
        </label>
      </fieldset>

      <fieldset className="ally-home__stack">
        <legend className="ally-home__strong">{t.templateTitle}</legend>
        <p className="ally-field__hint ds-type-body-compact">{t.templateHint}</p>
        {marketing.length === 0 ? (
          <p className="ally-note" data-testid="wa-campaign-no-templates">
            {t.noTemplates}
          </p>
        ) : (
          <Field label={t.template}>
            <Dropdown
              value={templateKey}
              placeholder={t.chooseTemplate}
              options={marketing.map(x => ({
                value: `${x.name}|${x.language}`,
                label: `${x.name} (${x.language})`,
              }))}
              onValueChange={setTemplateKey}
            />
          </Field>
        )}
        {chosen && (
          <blockquote className="ds-type-body-compact text-ds-muted" data-testid="wa-campaign-body">
            {chosen.content.body}
          </blockquote>
        )}
        {Array.from({ length: details }, (_, i) => i + 1).map(n => {
          const value = variables[String(n)];
          const source = sourceOf(value);
          return (
            <div key={n} className="ally-home__row">
              <Field label={`${t.fillPrefix} {{${n}}} ${t.fillSuffix}`}>
                <Dropdown
                  value={source}
                  options={SOURCES.map(s => ({ value: s, label: t.sources[s] }))}
                  onValueChange={next =>
                    setVariable(
                      n,
                      next === "text" ? { text: "" } : { source: next as Exclude<Source, "text"> },
                    )
                  }
                />
              </Field>
              {source === "text" && (
                <Input
                  aria-label={`{{${n}}}`}
                  value={value && "text" in value ? value.text : ""}
                  maxLength={200}
                  onChange={e => setVariable(n, { text: e.target.value })}
                  data-testid={`wa-campaign-detail-${n}`}
                />
              )}
            </div>
          );
        })}
      </fieldset>

      {error && (
        <p className="ally-error-gap ds-type-caption text-ds-danger" role="alert">
          {error}
        </p>
      )}
      <div className="ally-home__row">
        <Button
          type="submit"
          variant="primary"
          disabled={busy || !name.trim()}
          data-testid="wa-campaign-next"
        >
          {busy ? t.saving : t.next}
        </Button>
        <Button
          variant="secondary"
          onClick={() => void save(false)}
          disabled={busy || !name.trim()}
        >
          {t.save}
        </Button>
        {campaign && (
          <Button
            variant="ghost"
            onClick={() =>
              void remove({ id: botId, campaignId: campaign.id }).unwrap().then(onDeleted)
            }
          >
            {t.remove}
          </Button>
        )}
      </div>
    </form>
  );
};
