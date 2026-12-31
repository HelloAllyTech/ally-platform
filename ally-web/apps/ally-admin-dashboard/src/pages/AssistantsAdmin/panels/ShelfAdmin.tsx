import React, { useCallback, useState } from "react";

import { Button, InlineMessage, Input, PrimaryAction } from "@ally-ui-mono/design-system";
import {
  useDecideShelfSuggestionMutation,
  useGetStaffShelfPartsQuery,
  useGetStaffShelfSuggestionsQuery,
  useRetireShelfPartMutation,
  useSeedStaffShelfMutation,
  useSignOffShelfPartMutation,
} from "@api";
import type { StaffShelfPart } from "@api";

import { ASSISTANTS_ADMIN_COPY as COPY } from "../copy";

const T = COPY.shelf;

const statusText = (p: StaffShelfPart) =>
  p.status === "awaiting_review"
    ? T.awaiting
    : p.status === "published"
      ? p.clinicianSignedName
        ? `${T.published} · ${T.reviewedBy} ${p.clinicianSignedName}`
        : T.published
      : p.status === "retired"
        ? T.retired
        : T.draft;

/**
 * MESH5: the official shelf for Ally staff. Seed adds the template parts it doesn't hold yet; a
 * part that needs a clinician stays "Awaiting review" until someone with the clinical sign-off
 * permission signs it (the server refuses anyone else).
 */
export const ShelfPartsPanel: React.FC = () => {
  const { data: parts = [], error } = useGetStaffShelfPartsQuery();
  const [seed, seeding] = useSeedStaffShelfMutation();
  const [signOff] = useSignOffShelfPartMutation();
  const [retire] = useRetireShelfPartMutation();
  // FX21 TA-30: failures stay in an error notice; a finished seed is a confirmation (the ink toast),
  // never the pink error box.
  const [message, setMessage] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const clearDone = useCallback(() => setDone(null), []);

  const run = async (fn: () => Promise<unknown>) => {
    setMessage(null);
    setDone(null);
    try {
      await fn();
    } catch (e) {
      const data = (e as { data?: { message?: string } }).data;
      setMessage(data?.message ?? T.failed);
    }
  };

  return (
    <section data-testid="shelf-parts-panel">
      <p className="aa__lede">{T.lede}</p>
      {error && <InlineMessage tone="warning">{T.off}</InlineMessage>}
      {message && (
        <InlineMessage tone="danger" onClose={() => setMessage(null)}>
          {message}
        </InlineMessage>
      )}
      <PrimaryAction
        disabled={seeding.isLoading}
        onClick={() =>
          run(async () => {
            const r = await seed().unwrap();
            setDone(`${T.seeded} ${r.added}`);
          })
        }
      >
        {T.seed}
      </PrimaryAction>
      <table className="aa-onboarding__table">
        <thead>
          <tr>
            <th>{T.part}</th>
            <th>{T.kind}</th>
            <th>{T.status}</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {parts.map(p => (
            <tr key={p.id} data-testid={`shelf-staff-${p.key}`}>
              <td>
                {p.title}
                {p.needsClinician && (
                  <span className="ds-type-caption text-ds-muted"> · {T.needsClinician}</span>
                )}
              </td>
              <td>{p.kind}</td>
              <td>{statusText(p)}</td>
              <td>
                {p.status === "awaiting_review" && (
                  <Button variant="secondary" onClick={() => run(() => signOff(p.id).unwrap())}>
                    {T.signOff}
                  </Button>
                )}
                {p.status !== "retired" && (
                  <Button variant="ghost" onClick={() => run(() => retire(p.id).unwrap())}>
                    {T.retire}
                  </Button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {done && (
        <InlineMessage tone="success" onClose={clearDone}>
          {done}
        </InlineMessage>
      )}
    </section>
  );
};

/** MESH5 §2d: builders' "Suggest to Ally". Accept adds it to the official shelf; decline needs a note. */
export const ShelfSuggestionsPanel: React.FC = () => {
  const { data: rows = [] } = useGetStaffShelfSuggestionsQuery();
  const [decide] = useDecideShelfSuggestionMutation();
  const [notes, setNotes] = useState<Record<string, string>>({});
  const waiting = rows.filter(r => r.status === "waiting");

  return (
    <section data-testid="shelf-suggestions-panel">
      <p className="aa__lede">{T.suggestionsLede}</p>
      {waiting.length === 0 && <p className="ds-type-caption text-ds-muted">{T.noSuggestions}</p>}
      {waiting.map(s => (
        <article key={s.id} className="ally-field">
          <h3>{s.body.title}</h3>
          <p className="ds-type-caption text-ds-muted">{s.body.description}</p>
          <Input
            aria-label={T.note}
            placeholder={T.note}
            value={notes[s.id] ?? ""}
            onChange={e => setNotes(n => ({ ...n, [s.id]: e.target.value }))}
          />
          <PrimaryAction onClick={() => decide({ id: s.id, accept: true, needsClinician: true })}>
            {T.acceptClinician}
          </PrimaryAction>
          <Button
            variant="secondary"
            onClick={() => decide({ id: s.id, accept: true, needsClinician: false })}
          >
            {T.accept}
          </Button>
          <Button
            variant="ghost"
            disabled={!(notes[s.id] ?? "").trim()}
            onClick={() => decide({ id: s.id, accept: false, note: notes[s.id] })}
          >
            {T.decline}
          </Button>
        </article>
      ))}
    </section>
  );
};
