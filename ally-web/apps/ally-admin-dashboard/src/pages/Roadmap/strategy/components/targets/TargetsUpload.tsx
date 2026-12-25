import React, { useState } from "react";

import { toast } from "sonner";

import { FilePicker } from "@ally-ui-mono/design-system";
import { useImportStrategyTargetsMutation } from "@api";
import { Button } from "@components/design-system-v2/adapters/Button";
import { InlineLoading } from "@components/design-system-v2/adapters/Controls";
import type { StrategyTargetsImportResult } from "@types";
import { getErrorMessage } from "@utils";

import { InfoTip } from "../../../../../components/ally-guide/InfoTip";
import { copy } from "../../copy";
import { csvFileProblem } from "../../targets";

const t = copy.targets;

const ColumnLine: React.FC<{ label: string; value: string | null }> = ({ label, value }) => (
  <li>
    <span className="font-medium text-typography-900">{label}:</span> {value || t.notFound}
  </li>
);

/**
 * Upload a CSV to the target list (api.md `POST /targets/import`): the file is first checked with
 * `dryRun`, so the owner sees what it would add, merge and skip, which columns are used and which
 * columns about people are dropped, before anything is saved.
 */
export const TargetsUpload: React.FC<{ primary?: boolean }> = ({ primary = false }) => {
  const [importTargets] = useImportStrategyTargetsMutation();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<StrategyTargetsImportResult | null>(null);
  const [busy, setBusy] = useState<"checking" | "adding" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reset = () => {
    setFile(null);
    setPreview(null);
    setBusy(null);
  };

  const pick = async (picked: File | undefined) => {
    if (!picked) return;
    setPreview(null);
    const problem = csvFileProblem(picked);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    setFile(picked);
    setBusy("checking");
    try {
      setPreview(await importTargets({ file: picked, dryRun: true }).unwrap());
    } catch (err) {
      setError(getErrorMessage(err, t.uploadFailed));
      setFile(null);
    } finally {
      setBusy(null);
    }
  };

  const confirm = async () => {
    if (!file) return;
    setBusy("adding");
    try {
      const result = await importTargets({ file, dryRun: false }).unwrap();
      toast.success(
        result.sortQueued || !result.reason
          ? t.added(result.added)
          : t.addedNotSorting(result.added, result.reason),
      );
      reset();
    } catch (err) {
      setError(getErrorMessage(err, t.uploadFailed));
      setBusy(null);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-1">
        <FilePicker
          label={primary ? t.upload : t.uploadAnother}
          variant={primary ? "primary" : "ghost"}
          accept=".csv,text/csv"
          disabled={busy !== null}
          data-testid="targets-upload-file"
          onFiles={files => void pick(files[0])}
        />
        <InfoTip label={t.uploadTip} ariaLabel="About uploading a list" />
      </div>
      {busy === "checking" && <InlineLoading description={t.checking} />}
      {error && (
        <p role="alert" className="m-0 text-sm text-support-error">
          {error}
        </p>
      )}
      {preview && file && (
        <section
          aria-labelledby="strategy-targets-preview"
          className="flex max-w-2xl flex-col gap-3 rounded border border-neutral-200 p-4"
        >
          <h4
            id="strategy-targets-preview"
            className="m-0 text-sm font-semibold text-typography-900"
          >
            {t.previewTitle(file.name)}
          </h4>
          <p className="m-0 text-sm text-typography-800">
            {t.previewRows(preview.rowCount, preview.added, preview.merged, preview.skipped)}
          </p>
          <ul className="m-0 flex list-none flex-col gap-1 p-0 text-sm text-typography-700">
            <ColumnLine label={t.nameColumn} value={preview.columns.name} />
            <ColumnLine label={t.websiteColumn} value={preview.columns.website} />
            <ColumnLine label={t.countryColumn} value={preview.columns.country} />
            <li>
              <span className="font-medium text-typography-900">{t.keptColumns}:</span>{" "}
              {preview.columns.kept.length ? preview.columns.kept.join(", ") : t.none}
            </li>
          </ul>
          <div className="flex flex-col gap-1 text-sm">
            {preview.columns.dropped.length ? (
              <p className="m-0 text-typography-800">
                <span className="font-medium text-typography-900">{t.droppedColumns}:</span>{" "}
                {preview.columns.dropped.join(", ")}
              </p>
            ) : (
              <p className="m-0 text-typography-700">{t.noDropped}</p>
            )}
            <p className="m-0 text-xs text-typography-600">{t.droppedNote}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              disabled={busy !== null || preview.added + preview.merged === 0}
              onClick={() => void confirm()}
            >
              {busy === "adding" ? t.adding : t.confirm}
            </Button>
            <Button kind="ghost" size="sm" disabled={busy === "adding"} onClick={reset}>
              {t.cancel}
            </Button>
          </div>
        </section>
      )}
    </div>
  );
};
