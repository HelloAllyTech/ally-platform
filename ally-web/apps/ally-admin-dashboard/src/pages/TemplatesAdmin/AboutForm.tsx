import React from "react";

import { Button } from "@ally-ui-mono/design-system";
import { Dropdown as CarbonDropdown } from "@components/design-system-v2/adapters/Controls";
import { TEMPLATE_EVIDENCE, type TemplateEvidence, type TemplateSource } from "@types";

import { TEMPLATES_ADMIN_COPY as C } from "./copy";
import {
  Card,
  Field,
  Hint,
  issuesAt,
  issuesOn,
  Problems,
  removeAt,
  replaceAt,
  TextArea,
  TextInput,
} from "./fields";
import { TEMPLATE_COPY } from "../Templates/copy";

import type { FormProps } from "./BasicsForm";
import type { TemplateAboutDraft } from "./templatesAdminApi";

const A = C.about;
const MAX_SOURCES = 8;

type TextKey = "what" | "who" | "how" | "science" | "limits" | "before_live";

/** The six written parts, in the order builders read them, with their label and help. */
const PARTS: { key: TextKey; label: string; hint: string; rows: number }[] = [
  { key: "what", label: A.what, hint: A.whatHint, rows: 3 },
  { key: "who", label: A.who, hint: A.whoHint, rows: 2 },
  { key: "how", label: A.how, hint: A.howHint, rows: 4 },
  { key: "science", label: A.science, hint: A.scienceHint, rows: 5 },
  { key: "limits", label: A.limits, hint: A.limitsHint, rows: 3 },
  { key: "before_live", label: A.beforeLive, hint: A.beforeLiveHint, rows: 3 },
];

const EMPTY: TemplateAboutDraft = {
  what: "",
  who: "",
  how: "",
  science: "",
  evidence: "",
  sources: [],
  limits: "",
  before_live: "",
};

interface EvidenceChoice {
  id: TemplateEvidence;
  label: string;
}

const EVIDENCE: EvidenceChoice[] = TEMPLATE_EVIDENCE.map(id => ({
  id,
  label: TEMPLATE_COPY.about.evidence[id],
}));

/** A field's label with its "Needed" marker, so nothing required is a surprise [FP-3278]. */
const needed = (label: string) => `${label} · ${A.required}`;

/**
 * "About this template": what builders read in a side panel before they choose it. Empty until
 * staff start the note; from then on every part is needed except sources, and the server's
 * problems show under each field by path (`about.science`, `about.sources.1.url`).
 */
export const AboutForm: React.FC<FormProps> = ({ value: t, onChange, issues, meta }) => {
  const about = t.about;
  const setAbout = (next: TemplateAboutDraft | undefined) => onChange({ ...t, about: next });
  const on = (path: string) => issuesOn(issues, path);
  const max = (key: string): number | undefined => meta.limits[`about_${key}`]?.[1];

  if (!about) {
    return (
      <div className="space-y-3 max-w-3xl" data-testid="template-about">
        <p className="text-sm text-typography-600">{A.intro}</p>
        <Problems issues={on("about")} />
        <p className="text-sm">{A.none}</p>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => setAbout({ ...EMPTY })}
          data-testid="about-write"
        >
          {A.write}
        </Button>
      </div>
    );
  }

  const set = <K extends keyof TemplateAboutDraft>(key: K, next: TemplateAboutDraft[K]) =>
    setAbout({ ...about, [key]: next });
  const sources = about.sources ?? [];
  const setSources = (next: TemplateSource[]) => set("sources", next);
  const evidence = EVIDENCE.find(e => e.id === about.evidence) ?? null;

  const part = ({ key, label, hint, rows }: (typeof PARTS)[number]) => {
    const limit = max(key);
    const n = about[key]?.length ?? 0;
    return (
      <Field
        key={key}
        label={needed(label)}
        hint={limit ? `${hint} ${A.count(n, limit)}` : hint}
        issues={on(`about.${key}`)}
      >
        <TextArea
          value={about[key] ?? ""}
          onChange={v => set(key, v)}
          rows={rows}
          testId={`about-${key}`}
        />
      </Field>
    );
  };

  return (
    <div className="space-y-4 max-w-3xl" data-testid="template-about">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="text-sm text-typography-600">{A.intro}</p>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => window.confirm(A.removeConfirm) && setAbout(undefined)}
          data-testid="about-remove"
        >
          {A.remove}
        </Button>
      </div>
      <Problems issues={on("about")} />

      {PARTS.slice(0, 4).map(part)}

      <div className="space-y-1 text-sm" data-testid="about-evidence">
        <CarbonDropdown
          id="template-about-evidence"
          titleText={
            <span className="inline-flex items-center gap-1 font-medium">
              {needed(A.evidence)}
              <Hint label={A.evidenceTip} />
            </span>
          }
          label={A.evidenceHint}
          items={EVIDENCE}
          selectedItem={evidence}
          itemToString={(item: EvidenceChoice | null) => item?.label ?? ""}
          onChange={({ selectedItem }: { selectedItem: EvidenceChoice | null }) => {
            if (selectedItem) set("evidence", selectedItem.id);
          }}
        />
        <Problems issues={on("about.evidence")} />
      </div>

      <Card
        title={A.sources}
        testId="about-sources"
        problems={issuesAt(issues, "about.sources").filter(i => i.severity === "error").length}
      >
        <p className="text-xs text-typography-600">{A.sourcesHint}</p>
        <Problems issues={on("about.sources")} />
        {sources.map((source, i) => {
          const at = `about.sources.${i}`;
          const update = (patch: Partial<TemplateSource>) =>
            setSources(replaceAt(sources, i, { ...source, ...patch }));
          return (
            <div
              key={i}
              className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] items-start"
              data-testid={`about-source-${i}`}
            >
              <Field label={A.sourceTitle} issues={on(`${at}.title`)}>
                <TextInput value={source.title} onChange={v => update({ title: v })} />
              </Field>
              <Field label={A.sourceUrl} issues={[...on(at), ...on(`${at}.url`)]}>
                <TextInput
                  type="url"
                  inputMode="url"
                  value={source.url}
                  onChange={v => update({ url: v.trim() })}
                />
              </Field>
              <div className="sm:mt-6">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setSources(removeAt(sources, i))}
                >
                  {A.removeSource}
                </Button>
              </div>
            </div>
          );
        })}
        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={() => setSources([...sources, { title: "", url: "" }])}
          disabled={sources.length >= MAX_SOURCES}
          data-testid="about-add-source"
        >
          {A.addSource}
        </Button>
      </Card>

      {PARTS.slice(4).map(part)}
    </div>
  );
};
