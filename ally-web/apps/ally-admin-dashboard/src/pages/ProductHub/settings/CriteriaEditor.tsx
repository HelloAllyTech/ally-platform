import React, { useEffect, useState } from "react";

import { SelectItem } from "@ally-ui-mono/ui-shared";
import {
  HUB_ANSWERERS,
  HUB_EVIDENCE_RULES,
  HubCriterionInput,
  HubExpertiseTag,
  HubPiece,
  hubErrorMessage,
  isHubConflict,
  useSaveHubCriteriaMutation,
} from "@api/productHub";

import { Button } from "../HubButton";
import { Checkbox, TextArea, TextInput, Select, Modal } from "../HubControls";
import { SaveNotice, SaveNoticeState } from "./SaveNotice";
import { answererLabel, evidenceLabel, hubCopy } from "../copy";

const c = hubCopy.criteria;

/** The editor's copy of a check. `key` is kept so the check carries over to the new version. */
export type DraftCriterion = HubCriterionInput;

export const toDraft = (piece: HubPiece): DraftCriterion[] =>
  piece.criteria.items.map(item => ({
    key: item.key,
    label: item.label,
    check: item.check,
    answeredBy: item.answeredBy,
    expertiseTagId: item.expertiseTagId,
    evidenceRule: item.evidenceRule,
    required: item.required,
  }));

const same = (a: DraftCriterion[], b: DraftCriterion[]) => JSON.stringify(a) === JSON.stringify(b);

/** Who can answer, in words: an expertise check names its tag. */
export const answererText = (item: DraftCriterion, tags: HubExpertiseTag[]): string =>
  item.answeredBy === "expertise"
    ? (tags.find(t => t.id === item.expertiseTagId)?.name ?? answererLabel.expertise)
    : answererLabel[item.answeredBy];

const blankCheck = (): DraftCriterion => ({
  key: null,
  label: "",
  check: "",
  answeredBy: "idea_owner",
  expertiseTagId: null,
  evidenceRule: "answer",
  required: true,
});

/** Add or edit one check. Required fields are marked [FP-3278]. */
export const CheckDialog: React.FC<{
  initial: DraftCriterion | null;
  tags: HubExpertiseTag[];
  heading: string;
  onSave: (item: DraftCriterion) => void;
  onClose: () => void;
}> = ({ initial, tags, heading, onSave, onClose }) => {
  const [item, setItem] = useState<DraftCriterion>(initial ?? blankCheck());
  const activeTags = tags.filter(t => !t.archived || t.id === item.expertiseTagId);
  const valid =
    item.label.trim() &&
    item.check.trim() &&
    (item.answeredBy !== "expertise" || !!item.expertiseTagId);
  return (
    <Modal
      open
      modalHeading={heading}
      primaryButtonText={hubCopy.settings.save}
      secondaryButtonText={hubCopy.settings.cancel}
      primaryButtonDisabled={!valid}
      onRequestSubmit={() =>
        onSave({ ...item, label: item.label.trim(), check: item.check.trim() })
      }
      onRequestClose={onClose}
      size="sm"
    >
      <div className="flex flex-col gap-4">
        <TextInput
          id="hub-check-label"
          labelText={`${c.checkLabel} *`}
          value={item.label}
          maxLength={200}
          onChange={(e: React.ChangeEvent<HTMLInputElement>) =>
            setItem({ ...item, label: e.target.value })
          }
        />
        <TextArea
          id="hub-check-what"
          labelText={`${c.checkWhat} *`}
          value={item.check}
          rows={3}
          maxCount={2000}
          onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) =>
            setItem({ ...item, check: e.target.value })
          }
        />
        <Select
          id="hub-check-answerer"
          labelText={c.columns.answeredBy}
          value={item.answeredBy}
          onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
            setItem({
              ...item,
              answeredBy: e.target.value as DraftCriterion["answeredBy"],
              expertiseTagId: e.target.value === "expertise" ? item.expertiseTagId : null,
            })
          }
        >
          {HUB_ANSWERERS.map(a => (
            <SelectItem key={a} value={a} text={answererLabel[a]} />
          ))}
        </Select>
        {item.answeredBy === "expertise" && (
          <Select
            id="hub-check-tag"
            labelText={`${c.tag} *`}
            value={item.expertiseTagId ?? ""}
            onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
              setItem({ ...item, expertiseTagId: e.target.value || null })
            }
          >
            <SelectItem value="" text={c.chooseTag} />
            {activeTags.map(t => (
              <SelectItem key={t.id} value={t.id} text={t.name} />
            ))}
          </Select>
        )}
        <Select
          id="hub-check-evidence"
          labelText={c.columns.metWhen}
          value={item.evidenceRule}
          onChange={(e: React.ChangeEvent<HTMLSelectElement>) =>
            setItem({ ...item, evidenceRule: e.target.value as DraftCriterion["evidenceRule"] })
          }
        >
          {HUB_EVIDENCE_RULES.map(r => (
            <SelectItem key={r} value={r} text={evidenceLabel[r]} />
          ))}
        </Select>
        <Checkbox
          id="hub-check-required"
          labelText={c.columns.required}
          checked={item.required}
          onChange={(_e: unknown, { checked }: { checked: boolean }) =>
            setItem({ ...item, required: checked })
          }
        />
      </div>
    </Modal>
  );
};

/**
 * A piece's checks as a table you can edit: add, edit, move and remove, then save the whole list as
 * a new version (plan.md HP5). Nothing is written until Save; leaving with unsaved edits asks first
 * [FP-0959]. A save always says what happens to ideas already being interviewed.
 */
export const CriteriaEditor: React.FC<{
  piece: HubPiece;
  tags: HubExpertiseTag[];
  readOnly: boolean;
  onDirtyChange?: (dirty: boolean) => void;
  onReloadLatest?: () => void;
}> = ({ piece, tags, readOnly, onDirtyChange, onReloadLatest }) => {
  const base = toDraft(piece);
  const [draft, setDraft] = useState<DraftCriterion[]>(base);
  const [editing, setEditing] = useState<number | "new" | null>(null);
  const [notice, setNotice] = useState<SaveNoticeState | null>(null);
  const [save, state] = useSaveHubCriteriaMutation();
  const dirty = !same(draft, base);
  const version = piece.criteria.version ?? 0;

  // A different piece, or a new version arrived: start from what is saved.
  const baseKey = `${piece.id}:${version}`;
  useEffect(() => {
    setDraft(toDraft(piece));
    setEditing(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baseKey]);

  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const move = (index: number, by: -1 | 1) => {
    const next = [...draft];
    const [item] = next.splice(index, 1);
    next.splice(index + by, 0, item);
    setDraft(next);
  };

  const onSave = async () => {
    setNotice(null);
    try {
      const result = await save({
        pieceId: piece.id,
        baseVersion: version,
        criteria: draft,
      }).unwrap();
      setNotice({
        kind: result.created ? "success" : "info",
        text: result.created ? c.savedVersion(result.version) : c.nothingChanged,
      });
    } catch (error) {
      setNotice(
        isHubConflict(error)
          ? { kind: "error", text: hubCopy.settings.conflict, conflict: true }
          : { kind: "error", text: hubErrorMessage(error, hubCopy.settings.saveFailed) },
      );
    }
  };

  const hasRequired = draft.some(d => d.required);

  return (
    <div className="flex flex-col gap-3" data-testid="hub-criteria-editor">
      <div className="relative overflow-x-auto border border-border-light">
        {/* Below md each check is a card: its name, one line of who answers, when it's met and
            whether it's required, then its buttons. */}
        <table className="w-full border-collapse text-base max-md:block md:min-w-[620px]">
          <thead className="max-md:hidden">
            <tr className="bg-gray-200 text-left">
              <th className="px-3 py-2.5 font-semibold">{c.columns.check}</th>
              <th className="px-3 py-2.5 font-semibold">{c.columns.answeredBy}</th>
              <th className="px-3 py-2.5 font-semibold">{c.columns.metWhen}</th>
              <th className="px-3 py-2.5 font-semibold">{c.columns.required}</th>
              {!readOnly && (
                <th className="px-3 py-2.5">
                  <span className="sr-only">{c.columns.actions}</span>
                </th>
              )}
            </tr>
          </thead>
          <tbody className="max-md:block">
            {draft.map((item, index) => (
              <tr
                key={item.key ?? `new-${index}`}
                className={`border-t border-border-light align-top max-md:flex max-md:flex-wrap max-md:items-center max-md:gap-x-2 max-md:gap-y-1 max-md:p-3 ${item.required ? "" : "text-typography-700"}`}
              >
                <td className="px-3 py-3 max-md:basis-full max-md:p-0">
                  <div>{item.label}</div>
                  <div
                    className="mt-0.5 line-clamp-3 break-words text-xs text-typography-700"
                    title={item.check}
                  >
                    {item.check}
                  </div>
                </td>
                <td className="whitespace-nowrap px-3 py-3 max-md:p-0 max-md:text-xs max-md:after:ml-2 max-md:after:content-['·']">
                  {answererText(item, tags)}
                </td>
                <td className="whitespace-nowrap px-3 py-3 max-md:p-0 max-md:text-xs max-md:after:ml-2 max-md:after:content-['·']">
                  {evidenceLabel[item.evidenceRule]}
                </td>
                <td className="whitespace-nowrap px-3 py-3 max-md:p-0 max-md:text-xs">
                  {item.required ? c.yes : c.optional}
                </td>
                {!readOnly && (
                  <td className="whitespace-nowrap px-1 py-1.5 text-right max-md:-ml-2 max-md:basis-full max-md:p-0 max-md:text-left">
                    <Button kind="ghost" size="sm" onClick={() => setEditing(index)}>
                      {c.editCheck}
                    </Button>
                    <Button
                      kind="ghost"
                      size="sm"
                      disabled={index === 0}
                      onClick={() => move(index, -1)}
                      aria-label={`${c.moveUp}: ${item.label}`}
                    >
                      ↑
                    </Button>
                    <Button
                      kind="ghost"
                      size="sm"
                      disabled={index === draft.length - 1}
                      onClick={() => move(index, 1)}
                      aria-label={`${c.moveDown}: ${item.label}`}
                    >
                      ↓
                    </Button>
                    <Button
                      kind="ghost"
                      size="sm"
                      onClick={() => setDraft(draft.filter((_, i) => i !== index))}
                    >
                      {c.remove}
                    </Button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!readOnly && (
        <Button kind="ghost" size="md" className="self-start" onClick={() => setEditing("new")}>
          {c.addCheck}
        </Button>
      )}
      {!readOnly && dirty && (
        <div
          role="region"
          aria-label={c.unsaved}
          className="flex flex-col gap-3 border border-primary-500 bg-primary-50 p-4"
        >
          <p className="m-0 text-base font-medium">{c.unsaved}</p>
          <p className="m-0 text-base" data-testid="hub-criteria-version-note">
            {c.keepVersionNote}
          </p>
          {!hasRequired && <p className="m-0 text-base text-danger">{c.needsRequired}</p>}
          <div className="flex flex-wrap gap-2">
            <Button
              kind="primary"
              size="md"
              disabled={state.isLoading || !hasRequired || draft.length === 0}
              onClick={() => void onSave()}
            >
              {c.saveVersion}
            </Button>
            <Button kind="secondary" size="md" onClick={() => setDraft(base)}>
              {c.discard}
            </Button>
          </div>
        </div>
      )}
      {notice && (
        <SaveNotice
          notice={notice}
          testId="hub-criteria-notice"
          onClose={() => setNotice(null)}
          onReloadLatest={
            onReloadLatest
              ? () => {
                  setNotice(null);
                  onReloadLatest();
                }
              : undefined
          }
        />
      )}
      {editing !== null && (
        <CheckDialog
          heading={editing === "new" ? c.addCheck : c.editCheck}
          initial={editing === "new" ? null : draft[editing]}
          tags={tags}
          onClose={() => setEditing(null)}
          onSave={item => {
            setDraft(
              editing === "new"
                ? [...draft, item]
                : draft.map((d, i) => (i === editing ? item : d)),
            );
            setEditing(null);
          }}
        />
      )}
    </div>
  );
};
