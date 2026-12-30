import React, { useState } from "react";

import { toast } from "sonner";

import { Button, Dialog, Field, Tag, Textarea, type TagTone } from "@ally-ui-mono/design-system";
import {
  useCommentStrategySectionMutation,
  useEditStrategySectionMutation,
  useRemoveStrategyStatementMutation,
} from "@api";
import type { StrategyChangeNote, StrategyElement, StrategySection } from "@types";
import { getErrorMessage } from "@utils";

import { InfoTip } from "../../../../components/ally-guide/InfoTip";
import { MAX_FREE_TEXT } from "../answer";
import { copy } from "../copy";
import { percentOf } from "../format";
import { EvidenceChip } from "./EvidenceChip";

const d = copy.document;

const STATUS_TAG: Record<StrategyElement["status"], TagTone> = {
  decided: "success",
  hypothesis: "accent",
  unknown: "neutral",
};

type Composer =
  | { kind: "edit"; elementId: string; text: string }
  | { kind: "add"; text: string }
  | { kind: "comment"; text: string };

/** Validation for an owner's edit or comment; returns a message or null. */
export const validateOwnerText = (text: string): string | null => {
  const trimmed = text.trim();
  if (!trimmed) return d.emptyText;
  if (trimmed.length > MAX_FREE_TEXT) return d.tooLong(MAX_FREE_TEXT);
  return null;
};

const statusOf = (error: unknown): unknown =>
  error && typeof error === "object" && "status" in error
    ? (error as { status?: unknown }).status
    : undefined;

const ComposerForm: React.FC<{
  id: string;
  label: string;
  text: string;
  submitText: string;
  busy: boolean;
  error: string | null;
  onChange: (text: string) => void;
  onSubmit: () => void;
  onCancel: () => void;
}> = ({ id, label, text, submitText, busy, error, onChange, onSubmit, onCancel }) => (
  <form
    className="flex flex-col gap-2"
    onSubmit={e => {
      e.preventDefault();
      onSubmit();
    }}
  >
    <Field id={id} label={label} error={error || undefined}>
      <Textarea
        rows={3}
        value={text}
        disabled={busy}
        onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => onChange(e.target.value)}
        autoFocus
      />
    </Field>
    <div className="flex gap-2">
      <Button type="submit" size="sm" disabled={busy}>
        {submitText}
      </Button>
      <Button variant="ghost" size="sm" disabled={busy} onClick={onCancel}>
        {d.cancel}
      </Button>
    </div>
  </form>
);

/**
 * One section of the strategy: each statement with its status (decided, hypothesis or open
 * question), confidence and sources. The owner can edit a statement, add one or comment; an edit
 * counts as a decision, a comment becomes a question or a fix (spec §7.6). Readers see it as is.
 */
export const SectionBlock: React.FC<{
  section: StrategySection;
  isOwner: boolean;
  /** This visit's "changed since you last looked" notes for the section (owner only). */
  changes: StrategyChangeNote[];
  onOpenEvidence: (id: string) => void;
}> = ({ section, isOwner, changes, onOpenEvidence }) => {
  const [composer, setComposer] = useState<Composer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [edit, { isLoading: editing }] = useEditStrategySectionMutation();
  const [comment, { isLoading: commenting }] = useCommentStrategySectionMutation();
  const [remove, { isLoading: removing }] = useRemoveStrategyStatementMutation();
  const [leaving, setLeaving] = useState<StrategyElement | null>(null);
  const busy = editing || commenting || removing;
  const changed = changes.length > 0;
  const headingId = `strategy-section-${section.key}`;

  const open = (next: Composer) => {
    setComposer(next);
    setError(null);
  };
  const close = () => {
    setComposer(null);
    setError(null);
  };

  const save = async () => {
    if (!composer) return;
    const message = validateOwnerText(composer.text);
    setError(message);
    if (message) return;
    const text = composer.text.trim();
    try {
      if (composer.kind === "comment") {
        await comment({ sectionKey: section.key, text }).unwrap();
        toast.success(d.commentSaved);
      } else {
        await edit({
          sectionKey: section.key,
          text,
          ...(composer.kind === "edit" ? { elementId: composer.elementId } : {}),
        }).unwrap();
        toast.success(d.editSaved);
      }
      close();
    } catch (err) {
      const status = statusOf(err);
      if (status === 400) setError(getErrorMessage(err, d.saveFailed));
      else if (status !== 403) setError(d.saveFailed);
    }
  };

  const takeOut = async () => {
    if (!leaving) return;
    try {
      await remove({ elementId: leaving.id }).unwrap();
      toast.success(d.removeSaved);
      setLeaving(null);
    } catch (err) {
      toast.error(getErrorMessage(err, d.saveFailed));
    }
  };

  const composerFor = (label: string, submitText: string) =>
    composer && (
      <ComposerForm
        id={`${headingId}-${composer.kind}`}
        label={label}
        text={composer.text}
        submitText={submitText}
        busy={busy}
        error={error}
        onChange={text => {
          setComposer({ ...composer, text });
          if (error) setError(null);
        }}
        onSubmit={() => void save()}
        onCancel={close}
      />
    );

  const elements = section.elements ?? [];

  return (
    <section
      aria-labelledby={headingId}
      className={`flex flex-col gap-3 rounded-md border p-4 ${
        changed ? "border-primary-500 border-l-4 bg-primary-50" : "border-border-light bg-white"
      }`}
    >
      <header className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <h3 id={headingId} className="m-0 text-base font-semibold text-typography-900">
            {section.title}
          </h3>
          {changed && <Tag tone="accent">{d.changedTag}</Tag>}
        </div>
        {section.purpose && <p className="m-0 text-sm text-typography-600">{section.purpose}</p>}
        {changed && (
          <ul className="m-0 list-disc pl-5 text-sm text-typography-800">
            {changes.map((note, i) => (
              <li key={`${note.sectionKey}-${i}`}>{note.summary}</li>
            ))}
          </ul>
        )}
      </header>

      {elements.length === 0 ? (
        <p className="m-0 text-sm text-typography-600">{d.noElements}</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {elements.map(element => {
            const sources = element.sources ?? { answerIds: [], editIds: [], evidenceIds: [] };
            const isEditing = composer?.kind === "edit" && composer.elementId === element.id;
            return (
              <li
                key={element.id}
                className="flex flex-col gap-2 rounded border border-neutral-200 bg-white p-3"
              >
                {isEditing ? (
                  composerFor(d.editLabel(section.title), d.save)
                ) : (
                  <p className="m-0 whitespace-pre-wrap text-sm leading-relaxed text-typography-900">
                    {element.statement}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-2 text-xs text-typography-700">
                  <Tag tone={STATUS_TAG[element.status] ?? "neutral"}>
                    {d.status[element.status] ?? element.status}
                  </Tag>
                  {element.status !== "unknown" && (
                    <span>{d.confidence(percentOf(element.confidence))}</span>
                  )}
                  {sources.answerIds.length > 0 && (
                    <span>{d.answers(sources.answerIds.length)}</span>
                  )}
                  {sources.editIds.length > 0 && <span>{d.edits(sources.editIds.length)}</span>}
                  {sources.evidenceIds.map((id, i) => (
                    <EvidenceChip
                      key={id}
                      id={id}
                      label={d.source(i + 1)}
                      onOpen={onOpenEvidence}
                    />
                  ))}
                  {isOwner && !isEditing && (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={busy}
                      aria-label={`${d.edit}: ${element.statement.slice(0, 60)}`}
                      onClick={() =>
                        open({ kind: "edit", elementId: element.id, text: element.statement })
                      }
                    >
                      {d.edit}
                    </Button>
                  )}
                  {isOwner && !isEditing && (
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={busy}
                      aria-label={`${d.remove}: ${element.statement.slice(0, 60)}`}
                      onClick={() => setLeaving(element)}
                    >
                      {d.remove}
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {isOwner && composer?.kind === "add" && composerFor(d.addLabel(section.title), d.save)}
      {isOwner &&
        composer?.kind === "comment" &&
        composerFor(d.commentLabel(section.title), d.send)}
      {isOwner && (composer === null || composer.kind === "edit") && (
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            disabled={busy || composer !== null}
            onClick={() => open({ kind: "add", text: "" })}
          >
            {d.addStatement}
          </Button>
          <InfoTip label={d.editTip} ariaLabel={`About ${d.addStatement.toLowerCase()}`} />
          <Button
            variant="ghost"
            size="sm"
            disabled={busy || composer !== null}
            onClick={() => open({ kind: "comment", text: "" })}
          >
            {d.comment}
          </Button>
          <InfoTip label={d.commentTip} ariaLabel={`About ${d.comment.toLowerCase()}s`} />
        </div>
      )}
      {leaving && (
        <Dialog
          open
          size="sm"
          title={d.removeTitle}
          onOpenChange={o => {
            if (!o) setLeaving(null);
          }}
          footer={
            <>
              <Button variant="secondary" disabled={removing} onClick={() => setLeaving(null)}>
                {d.cancel}
              </Button>
              <Button variant="danger" loading={removing} onClick={() => void takeOut()}>
                {d.remove}
              </Button>
            </>
          }
        >
          <div className="flex flex-col gap-3 text-sm">
            <p className="m-0 whitespace-pre-wrap font-semibold">{leaving.statement}</p>
            <p className="m-0 text-typography-700">{d.removeNote}</p>
          </div>
        </Dialog>
      )}
    </section>
  );
};
