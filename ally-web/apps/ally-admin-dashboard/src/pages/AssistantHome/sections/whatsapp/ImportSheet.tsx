import React, { useState } from "react";

import {
  OUTBOUND_PURPOSES,
  useImportContactsMutation,
  usePreviewContactImportMutation,
  type ColumnMapping,
  type ImportPreview,
  type ImportResult,
  type OutboundPurpose,
} from "@api";
import { Button } from "@components/button";
import { Input } from "@components/input";
import { ButtonVariant } from "@components/types";
import { Select, Switch } from "@components/v2";

import { refusalOf } from "./shared";
import { fill } from "../../copy";
import { WA_B } from "../../copy/waB";

const t = WA_B.import;

/** The statement must say something: the server refuses fewer than 10 characters. */
export const MIN_STATEMENT = 10;

/** The column whose header reads like a phone number's, else the first. */
export const guessPhoneColumn = (header: string[] | null): number => {
  const i = (header ?? []).findIndex(h => /phone|mobile|number|whatsapp/i.test(h));
  return i >= 0 ? i : 0;
};

/**
 * WA-B §2: import contacts from a CSV. Choose or paste the file; Ally reads it and shows the
 * columns; the owner says which column is the phone, the name and the tags, then sees what will be
 * imported and each bad row. Import needs what they agreed to receive and the owner's own words
 * for how they agreed (the opt-in policy is the owner's decision). Opted-out numbers stay opted out.
 */
export const ImportSheet: React.FC<{ botId: string; onDone: () => void }> = ({ botId, onDone }) => {
  const [csv, setCsv] = useState("");
  const [mapping, setMapping] = useState<ColumnMapping>({ phone: 0 });
  const [countryCode, setCountryCode] = useState("91");
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [purposes, setPurposes] = useState<OutboundPurpose[]>([]);
  const [statement, setStatement] = useState("");
  const [extraTags, setExtraTags] = useState("");
  const [result, setResult] = useState<ImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [check, checking] = usePreviewContactImportMutation();
  const [runImport, importing] = useImportContactsMutation();

  const read = async (text: string, next: ColumnMapping = mapping) => {
    setError(null);
    setResult(null);
    try {
      const out = await check({
        id: botId,
        csv: text,
        mapping: next,
        defaultCountryCode: countryCode,
      }).unwrap();
      // First look: guess the phone column from the header.
      if (!preview && out.header) {
        const phone = guessPhoneColumn(out.header);
        if (phone !== next.phone) return read(text, { ...next, phone });
      }
      setPreview(out);
      setMapping(next);
    } catch (e) {
      setError(refusalOf(e).errorCode === "file_too_large" ? t.tooLarge : t.failed);
    }
  };

  const columns =
    preview?.header ?? preview?.sample[0]?.map((_, i) => fill(t.column, { n: i + 1 })) ?? [];
  const columnOptions = (withNone: boolean) => [
    ...(withNone ? [{ value: "", label: t.noColumn }] : []),
    ...columns.map((label, i) => ({ value: String(i), label })),
  ];
  const setColumn = (key: "phone" | "name" | "tags", value: string) => {
    const next = { ...mapping };
    if (value === "") delete next[key as "name" | "tags"];
    else next[key] = Number(value);
    void read(csv, next);
  };

  const canImport =
    !!preview?.rows.length && purposes.length > 0 && statement.trim().length >= MIN_STATEMENT;

  const doImport = async () => {
    setError(null);
    try {
      const out = await runImport({
        id: botId,
        csv,
        mapping,
        defaultCountryCode: countryCode,
        statement: statement.trim(),
        purposes,
        tags: extraTags
          .split(",")
          .map(x => x.trim())
          .filter(Boolean),
      }).unwrap();
      setResult(out);
      onDone();
    } catch {
      setError(t.failed);
    }
  };

  return (
    <div className="ally-home__stack" data-testid="wa-import">
      <p>{t.step1}</p>
      <label className="ally-btn ally-btn--secondary">
        {t.choose}
        <Input
          type="file"
          accept=".csv,.txt,text/csv,text/plain"
          className="ally-sr-only"
          data-testid="wa-import-file"
          onChange={async e => {
            const file = e.target.files?.[0];
            if (!file) return;
            const text = await file.text();
            setCsv(text);
            setPreview(null);
            void read(text);
          }}
        />
      </label>
      <label className="ally-field">
        <span>{t.paste}</span>
        <textarea
          className="ally-input !w-full"
          rows={4}
          value={csv}
          onChange={e => setCsv(e.target.value)}
          data-testid="wa-import-paste"
        />
      </label>
      <label className="ally-field">
        <span>{t.countryCode}</span>
        <Input
          className="ally-input !w-full"
          inputMode="numeric"
          value={countryCode}
          onChange={e => setCountryCode(e.target.value.replace(/\D/g, "").slice(0, 3))}
        />
      </label>
      <Button
        variant={ButtonVariant.TERTIARY}
        onClick={() => void read(csv)}
        disabled={!csv.trim() || checking.isLoading}
        data-testid="wa-import-check"
      >
        {t.preview}
      </Button>

      {preview && (
        <>
          <div className="ally-home__row" data-testid="wa-import-mapping">
            <Select
              label={t.phoneColumn}
              value={String(mapping.phone)}
              options={columnOptions(false)}
              onChange={v => setColumn("phone", v)}
            />
            <Select
              label={t.nameColumn}
              value={mapping.name === undefined ? "" : String(mapping.name)}
              options={columnOptions(true)}
              onChange={v => setColumn("name", v)}
            />
            <Select
              label={t.tagsColumn}
              value={mapping.tags === undefined ? "" : String(mapping.tags)}
              options={columnOptions(true)}
              onChange={v => setColumn("tags", v)}
            />
          </div>
          <div role="status" data-testid="wa-import-summary">
            <p>{fill(t.willImport, { n: preview.rows.length })}</p>
            {preview.existing > 0 && (
              <p className="ally-small">{fill(t.existing, { n: preview.existing })}</p>
            )}
            {preview.optedOut > 0 && (
              <p className="ally-small">{fill(t.optedOut, { n: preview.optedOut })}</p>
            )}
          </div>
          {preview.problems.length > 0 && (
            <div data-testid="wa-import-problems">
              <p className="ally-home__strong">
                {fill(t.problemsTitle, { n: preview.problems.length })}
              </p>
              <ul className="ally-small">
                {preview.problems.slice(0, 20).map(p => (
                  <li key={`${p.line}-${p.problem}`}>
                    {fill(t.problems[p.problem] ?? p.problem, { line: p.line, value: p.value })}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <fieldset className="ally-field">
            <legend>{t.purposesTitle}</legend>
            {OUTBOUND_PURPOSES.map(p => (
              <Switch
                key={p}
                label={WA_B.purposes[p]}
                checked={purposes.includes(p)}
                onChange={on =>
                  setPurposes(list => (on ? [...list, p] : list.filter(x => x !== p)))
                }
              />
            ))}
          </fieldset>
          <label className="ally-field">
            <span>{t.statement}</span>
            <span className="ally-field__hint">{t.statementHint}</span>
            <textarea
              className="ally-input !w-full"
              rows={3}
              value={statement}
              onChange={e => setStatement(e.target.value)}
              data-testid="wa-import-statement"
            />
          </label>
          <label className="ally-field">
            <span>{t.extraTags}</span>
            <Input
              className="ally-input !w-full"
              value={extraTags}
              onChange={e => setExtraTags(e.target.value)}
            />
          </label>
          <Button
            variant={ButtonVariant.PRIMARY}
            disabled={!canImport || importing.isLoading}
            onClick={() => void doImport()}
            data-testid="wa-import-run"
          >
            {importing.isLoading ? t.importing : fill(t.importButton, { n: preview.rows.length })}
          </Button>
        </>
      )}
      {result && (
        <p role="status" data-testid="wa-import-done">
          {fill(t.done, { created: result.created, updated: result.updated })}
        </p>
      )}
      {error && (
        <p className="ally-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
};
