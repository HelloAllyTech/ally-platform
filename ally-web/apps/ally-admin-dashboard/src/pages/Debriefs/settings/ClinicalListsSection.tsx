import React, { useEffect, useState } from "react";

import { toast } from "sonner";

import { Button as DsButton, Tabs } from "@ally-ui-mono/design-system";
import { useGetDebriefClinicalListsQuery, useUpdateDebriefClinicalListMutation } from "@api";
import { Button } from "@components/design-system-v2/adapters/Button";
import { TextInput } from "@components/design-system-v2/adapters/Controls";
import { en } from "@constants";
import { DebriefClinicalListKind } from "@types";
import { getErrorMessage } from "@utils";

/**
 * Settings › Clinical lists: the words the score, diagnosis and jargon checks look for, per
 * language. Master–detail: the lists on the left, one list's words for one language on the right.
 * Everyone with the console reads them; the clinical advisor and the owner change them (ally-be
 * enforces the same). Entries are plain words or phrases; ally-be never treats them as patterns.
 */
export const ClinicalListsSection: React.FC<{ canEdit: boolean }> = ({ canEdit }) => {
  const s = en.debriefs.settingsPage.clinical;
  const q = useGetDebriefClinicalListsQuery();
  const [save, saving] = useUpdateDebriefClinicalListMutation();
  const [kind, setKind] = useState<DebriefClinicalListKind>("jargon");
  const [language, setLanguage] = useState("en");
  const [draft, setDraft] = useState<string[] | null>(null);
  const [adding, setAdding] = useState("");
  const saved = q.data?.lists[kind]?.[language] ?? [];

  // A new list or language starts from what is saved.
  useEffect(() => {
    setDraft(null);
    setAdding("");
  }, [kind, language]);

  if (q.isLoading) return <p className="text-sm text-neutral-600">{s.loading}</p>;
  if (!q.data) return <p className="text-sm text-neutral-600">{s.loadFailed}</p>;
  const words = draft ?? saved;
  const changed = draft !== null && draft.join("\n") !== saved.join("\n");

  const add = () => {
    const w = adding.trim().replace(/\s+/g, " ");
    if (!w || words.some(x => x.toLowerCase() === w.toLowerCase())) return setAdding("");
    setDraft([...words, w]);
    setAdding("");
  };
  const submit = async (entries: string[] | null) => {
    try {
      await save({ kind, language, entries }).unwrap();
      setDraft(null);
      toast.success(s.saved);
    } catch (e) {
      toast.error(getErrorMessage(e, s.saveFailed));
    }
  };

  const panel = (
    <div className="flex flex-col gap-3">
      {words.length === 0 ? (
        <p className="text-sm text-neutral-600">{s.empty}</p>
      ) : (
        <ul className="flex flex-col" data-testid="clinical-words">
          {words.map(w => (
            <li
              key={w}
              className="flex flex-nowrap items-center justify-between gap-2 border-b border-neutral-100 py-1.5 text-sm"
            >
              <span className="truncate" title={w}>
                {w}
              </span>
              {canEdit && (
                <DsButton
                  variant="ghost"
                  size="sm"
                  iconOnly
                  aria-label={s.remove(w)}
                  title={s.remove(w)}
                  icon="×"
                  onClick={() => setDraft(words.filter(x => x !== w))}
                />
              )}
            </li>
          ))}
        </ul>
      )}
      {canEdit && (
        <div className="flex flex-nowrap items-end gap-2">
          <div className="min-w-0 flex-1">
            <TextInput
              id="clinical-add"
              labelText={s.addLabel}
              value={adding}
              maxLength={80}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => setAdding(e.target.value)}
              onKeyDown={(e: React.KeyboardEvent) => {
                if (e.key === "Enter") add();
              }}
            />
          </div>
          <Button kind="tertiary" size="md" onClick={add} disabled={!adding.trim()}>
            {s.add}
          </Button>
          <Button
            kind="primary"
            size="md"
            onClick={() => void submit(words)}
            disabled={!changed || saving.isLoading}
          >
            {s.save}
          </Button>
          <Button
            kind="ghost"
            size="md"
            onClick={() => void submit(null)}
            disabled={saving.isLoading}
          >
            {s.restore}
          </Button>
        </div>
      )}
    </div>
  );

  return (
    <div className="flex flex-col gap-2">
      {!canEdit && <p className="text-ds-caption text-neutral-600">{s.viewOnly}</p>}
      <div
        className="grid grid-cols-[minmax(180px,240px)_minmax(0,1fr)] gap-4"
        data-testid="clinical-lists"
      >
        <nav aria-label={s.lists} className="flex flex-col rounded-sm bg-ds-sunken">
          {q.data.kinds.map(k => (
            <div key={k.kind} className="grid border-b border-ds-line">
              <DsButton
                variant={k.kind === kind ? "secondary" : "ghost"}
                aria-current={k.kind === kind ? "true" : undefined}
                onClick={() => setKind(k.kind)}
                data-testid={`clinical-kind-${k.kind}`}
              >
                <span className="flex w-full flex-nowrap items-center justify-between gap-2">
                  <span className="truncate" title={k.label}>
                    {k.label}
                  </span>
                  <span className="shrink-0 text-ds-caption text-ds-muted">
                    {s.count((q.data?.lists[k.kind]?.[language] ?? []).length)}
                  </span>
                </span>
              </DsButton>
            </div>
          ))}
        </nav>
        <div className="flex min-w-0 flex-col gap-3">
          <Tabs
            label={s.language}
            value={language}
            onValueChange={setLanguage}
            items={q.data.languages.map(l => ({
              value: l,
              label: s.languages[l] ?? l,
              content: panel,
            }))}
          />
        </div>
      </div>
    </div>
  );
};
