import React, { useState } from "react";

import { Button, Dropdown } from "@ally-ui-mono/design-system";
import {
  useGetShelfSavableQuery,
  useSaveShelfPartMutation,
  useSuggestShelfPartMutation,
} from "@api";
import type { ShelfCard, ShelfSavable } from "@api";

import { MESH5_COPY } from "../copy/mesh5";

const C = MESH5_COPY;

type Choice = { kind: "list" | "steps" | "rule" | "exact_answers"; key?: string; label: string };

/** Every part of this bot that can be saved, as one picker's options. */
export const choicesOf = (savable: ShelfSavable | undefined): Choice[] => [
  ...(savable?.lists ?? []).map(l => ({ kind: "list" as const, key: l.key, label: l.name })),
  ...(savable?.session ? [{ kind: "steps" as const, label: savable.session }] : []),
  ...(savable?.rules ?? []).map(key => ({
    kind: "rule" as const,
    key,
    label: key.replace(/_/g, " "),
  })),
  ...(savable?.exactAnswers
    ? [{ kind: "exact_answers" as const, label: C.panel.kinds.exact_answers }]
    : []),
];

const valueOf = (c: Choice) => `${c.kind}:${c.key ?? ""}`;

/**
 * MESH5 §2a: "Save this part" (a stripped copy into Your parts) and "Suggest to Ally" on each of
 * your own parts. Saving never changes the bot; suggesting sends a stripped copy to Ally's team.
 */
export const SaveYourParts: React.FC<{ chatbotId: string; yours: ShelfCard[] }> = ({
  chatbotId,
  yours,
}) => {
  const { data: savable } = useGetShelfSavableQuery(chatbotId);
  const [save, saving] = useSaveShelfPartMutation();
  const [suggest, suggesting] = useSuggestShelfPartMutation();
  const choices = choicesOf(savable);
  const [chosen, setPicked] = useState<string>("");
  // The first part is picked until the builder picks another.
  const picked = chosen || (choices[0] ? valueOf(choices[0]) : "");
  const [note, setNote] = useState<{ ok: boolean; lines: string[] } | null>(null);
  const [sent, setSent] = useState<Set<string>>(new Set());

  const onSave = async () => {
    const choice = choices.find(c => valueOf(c) === picked);
    if (!choice) return;
    setNote(null);
    try {
      const result = await save({ chatbotId, kind: choice.kind, key: choice.key }).unwrap();
      setNote(
        result.part
          ? { ok: true, lines: [C.save.done] }
          : { ok: false, lines: [C.save.problem, ...result.problems.map(p => p.message)] },
      );
    } catch {
      setNote({ ok: false, lines: [C.save.failed] });
    }
  };

  const onSuggest = async (partId: string) => {
    setNote(null);
    try {
      await suggest({ chatbotId, partId }).unwrap();
      setSent(prev => new Set(prev).add(partId));
      setNote({ ok: true, lines: [C.save.suggested] });
    } catch {
      setNote({ ok: false, lines: [C.save.failed] });
    }
  };

  if (!choices.length && !yours.length) return null;
  return (
    <section data-testid="shelf-save">
      <h3 className="ally-label">{C.save.title}</h3>
      {choices.length > 0 && (
        <div className="ally-shelf__row">
          <div data-testid="shelf-save-which">
            <Dropdown
              aria-label={C.save.which}
              value={picked}
              onValueChange={value => setPicked(value)}
              options={choices.map(c => ({
                value: valueOf(c),
                label: `${C.panel.kinds[c.kind]}: ${c.label}`,
              }))}
            />
          </div>
          <Button
            variant="secondary"
            type="button"
            disabled={!picked || saving.isLoading}
            onClick={() => void onSave()}
          >
            {C.save.action}
          </Button>
        </div>
      )}
      {yours.length > 0 && (
        <ul className="ally-shelf__rows">
          {yours.map(p => (
            <li key={p.id} className="ally-shelf__row" data-testid={`shelf-yours-${p.id}`}>
              <span>{p.title}</span>
              <Button
                variant="ghost"
                type="button"
                disabled={sent.has(p.id) || suggesting.isLoading}
                onClick={() => void onSuggest(p.id)}
              >
                {C.save.suggest}
              </Button>
            </li>
          ))}
        </ul>
      )}
      {note && (
        <div
          role={note.ok ? "status" : "alert"}
          className={
            note.ok
              ? "ds-type-body-compact text-ds-muted"
              : "ally-error-gap ds-type-caption text-ds-danger"
          }
        >
          {note.lines.map(line => (
            <p key={line}>{line}</p>
          ))}
        </div>
      )}
    </section>
  );
};
