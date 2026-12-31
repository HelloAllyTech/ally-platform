import React, { useMemo, useState } from "react";

import {
  Button,
  Checkbox,
  Input,
  InlineMessage,
  PrimaryAction,
  RowButton,
} from "@ally-ui-mono/design-system";
import {
  useAddShelfPartMutation,
  useGetShelfPartQuery,
  useGetShelfQuery,
  useTakeBackShelfPartMutation,
} from "@api";
import type { ShelfClash, ShelfClashChoice, ShelfCard, ShelfPartKind, ShelfPreview } from "@api";

import { SaveYourParts } from "./SaveYourParts";
import { Sheet } from "./Sheet";
import { MESH5_COPY as C } from "../copy/mesh5";
import "./shelf.css";

const fill = (text: string, values: Record<string, string | number>) =>
  text.replace(/\{(\w+)\}/g, (_m, k: string) => String(values[k] ?? ""));

// Helpers are added from their own card (MESH5 §2b), not from here.
const KINDS: ShelfPartKind[] = ["list", "steps", "rule", "exact_answers"];

const day = (iso: string) =>
  new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

/** The labels on a card: Ally official, Clinician reviewed (name, date), Your part, last tested. */
const Labels: React.FC<{ card: ShelfCard }> = ({ card }) => {
  const l = card.labels;
  return (
    <p className="ds-type-body-compact ally-shelf__labels">
      {l.official && <span>{C.panel.official}</span>}
      {l.clinicianReviewed && (
        <span>
          {fill(C.panel.clinicianBy, {
            name: l.clinicianReviewed.name,
            date: day(l.clinicianReviewed.at),
          })}
        </span>
      )}
      {l.yours && <span>{C.panel.yours}</span>}
      {l.testedAt && <span>{fill(C.panel.tested, { date: day(l.testedAt) })}</span>}
    </p>
  );
};

/** What a part adds, in a line or a few: list names, the session, rule and answer counts. */
const Adds: React.FC<{ preview: ShelfPreview }> = ({ preview }) => {
  const body = preview.body.body;
  const lines =
    body.kind === "list"
      ? body.lists.map(l => `${l.name} (${l.fields.map(f => f.label).join(", ")})`)
      : body.kind === "steps"
        ? [preview.part.title]
        : body.kind === "rule"
          ? [preview.body.description]
          : body.kind === "exact_answers"
            ? body.answers.map(a => a.question)
            : [preview.body.description];
  return (
    <ul className="ally-shelf__adds">
      {lines.map(line => (
        <li key={line}>{line}</li>
      ))}
    </ul>
  );
};

const clashText = (c: ShelfClash) =>
  c.kind === "list"
    ? fill(C.card.listClash, { name: c.name })
    : c.kind === "rule"
      ? fill(C.card.ruleClash, { key: c.key })
      : c.kind === "session"
        ? C.card.sessionClash
        : fill(C.card.answerClash, { question: c.question });

/**
 * MESH5 §2a: the change card. Shows what the part adds and every clash with the bot, each with a
 * choice (add under another name, replace the session, skip an answer): nothing is merged quietly.
 * On a live bot the part waits for Publish; Try it shows it first.
 */
const ChangeCard: React.FC<{
  chatbotId: string;
  partId: string;
  onDone: (message: string) => void;
  onBack: () => void;
}> = ({ chatbotId, partId, onDone, onBack }) => {
  const { data: preview, isLoading } = useGetShelfPartQuery({ chatbotId, partId });
  const [add, { isLoading: adding }] = useAddShelfPartMutation();
  const [names, setNames] = useState<Record<string, string>>({});
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [problems, setProblems] = useState<string[]>([]);

  if (isLoading || !preview) return <p className="ds-type-body-compact text-ds-muted">…</p>;
  const clashes = preview.clashes;
  const toFill =
    preview.needsAnswers && preview.body.body.kind === "exact_answers"
      ? preview.body.body.answers.map(a => a.question)
      : [];

  const choices = (): ShelfClashChoice[] =>
    clashes.flatMap((c): ShelfClashChoice[] => {
      if (c.kind === "list") return [{ kind: "list", key: c.key, as: names[c.key] ?? c.suggested }];
      if (c.kind === "rule") return [{ kind: "rule", key: c.key, as: names[c.key] ?? c.suggested }];
      if (c.kind === "session") return picked.session ? [{ kind: "session", replace: true }] : [];
      return [{ kind: "exact_answer", question: c.question, skip: true }];
    });
  const blocked =
    clashes.some(c => c.kind === "session") && !picked.session
      ? true
      : toFill.some(q => !(answers[q] ?? "").trim());

  const submit = async () => {
    setProblems([]);
    const result = await add({ chatbotId, partId, choices: choices(), answers }).unwrap();
    if (result.status === "problems") setProblems(result.problems.map(p => p.message));
    else if (result.status === "clashes") setProblems(result.clashes.map(clashText));
    else onDone(result.status === "waiting" ? C.card.added : C.card.addedNow);
  };

  return (
    <div className="ally-shelf__card" data-testid="shelf-card">
      <h3 className="ally-heading">{preview.part.title}</h3>
      <p className="ds-type-body-compact text-ds-muted">{preview.body.description}</p>
      <h4 className="ally-label">{C.card.adds}</h4>
      <Adds preview={preview} />
      {(preview.abilities ?? []).map(a => (
        <p
          className="ds-type-body-compact text-ds-muted"
          key={a.list}
          data-testid={`shelf-purpose-${a.list}`}
        >
          {fill(C.card.purpose[a.purpose], { name: a.name })}
        </p>
      ))}
      <p className="ds-type-body-compact text-ds-muted">
        {preview.waitsForPublish ? C.card.waitsForPublish : C.card.addsNow}
      </p>
      {clashes.length > 0 && (
        <fieldset className="ally-shelf__clashes">
          <legend className="ally-label">{C.card.clashes}</legend>
          {clashes.map(c => (
            <div key={`${c.kind}:${"key" in c ? c.key : "question" in c ? c.question : ""}`}>
              <p className="ds-type-body-compact text-ds-muted">{clashText(c)}</p>
              {(c.kind === "list" || c.kind === "rule") && (
                <label className="ds-type-body-compact text-ds-muted">
                  {C.card.renameAs}{" "}
                  <Input
                    value={names[c.key] ?? c.suggested}
                    onChange={e => setNames(n => ({ ...n, [c.key]: e.target.value }))}
                  />
                </label>
              )}
              {c.kind === "session" && (
                <Checkbox
                  label={C.card.replaceSession}
                  checked={Boolean(picked.session)}
                  onCheckedChange={checked => setPicked(p => ({ ...p, session: checked }))}
                />
              )}
              {c.kind === "exact_answer" && (
                <p className="ds-type-body-compact text-ds-muted">{C.card.skipAnswer}</p>
              )}
            </div>
          ))}
        </fieldset>
      )}
      {toFill.map(q => (
        <label key={q} className="ally-shelf__answer">
          <span className="ally-label">{q}</span>
          <span className="ds-type-body-compact text-ds-muted">{C.card.writeAnswerHint}</span>
          <Input
            aria-label={`${C.card.writeAnswer}: ${q}`}
            value={answers[q] ?? ""}
            onChange={e => setAnswers(a => ({ ...a, [q]: e.target.value }))}
          />
        </label>
      ))}
      {problems.length > 0 && (
        <InlineMessage tone="danger" title={C.card.problem}>
          <ul>
            {problems.map(p => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </InlineMessage>
      )}
      <div className="ally-shelf__actions">
        <Button variant="secondary" onClick={onBack}>
          {C.card.back}
        </Button>
        <PrimaryAction disabled={adding || blocked} onClick={submit} data-testid="shelf-add">
          {adding ? C.card.adding : C.card.add}
        </PrimaryAction>
      </div>
    </div>
  );
};

/**
 * MESH5: "+ Add from shelf". The parts this bot can take (official ones signed off where a
 * clinician is needed, and the account's own), the parts waiting for Publish with Take back, and
 * updates to parts it took. Drawn only while the shelf is on.
 */
export const ShelfPanel: React.FC<{ chatbotId: string; onClose: () => void }> = ({
  chatbotId,
  onClose,
}) => {
  const { data } = useGetShelfQuery(chatbotId);
  const [takeBack] = useTakeBackShelfPartMutation();
  const [open, setOpen] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const groups = useMemo(
    () =>
      KINDS.map(kind => ({ kind, parts: (data?.parts ?? []).filter(p => p.kind === kind) })).filter(
        g => g.parts.length,
      ),
    [data],
  );

  return (
    <Sheet label={C.panel.title} onClose={onClose} testId="shelf-panel">
      <div className="ally-shelf">
        <h2 className="ally-heading">{C.panel.title}</h2>
        {open ? (
          <ChangeCard
            chatbotId={chatbotId}
            partId={open}
            onBack={() => setOpen(null)}
            onDone={m => {
              setMessage(m);
              setOpen(null);
            }}
          />
        ) : (
          <>
            <p className="ds-type-body-compact text-ds-muted">{C.panel.intro}</p>
            {message && <InlineMessage onClose={() => setMessage(null)}>{message}</InlineMessage>}
            {(data?.waiting ?? []).length > 0 && (
              <section>
                <h3 className="ally-label">{C.waiting.title}</h3>
                <ul className="ally-shelf__rows">
                  {data!.waiting.map(w => (
                    <li key={`${w.index}:${w.addedAt}`} className="ally-shelf__row">
                      <span>{w.title}</span>
                      <Button
                        variant="ghost"
                        onClick={() => takeBack({ chatbotId, index: w.index })}
                      >
                        {C.waiting.takeBack}
                      </Button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {(data?.updates ?? []).length > 0 && (
              <section>
                <h3 className="ally-label">{C.updates.title}</h3>
                <ul className="ally-shelf__rows">
                  {data!.updates.map(u => (
                    <li key={u.useId} className="ally-shelf__row">
                      <Button variant="link" onClick={() => setOpen(u.partId)}>
                        {u.title} · {fill(C.updates.from, { from: u.from, to: u.to })}
                      </Button>
                      {u.changes && (
                        <span className="ds-type-body-compact text-ds-muted">{u.changes}</span>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {groups.length === 0 && data && (
              <p className="ds-type-body-compact text-ds-muted">{C.panel.empty}</p>
            )}
            {groups.map(g => (
              <section key={g.kind}>
                <h3 className="ally-label">{C.panel.kinds[g.kind]}</h3>
                <ul className="ally-shelf__rows">
                  {g.parts.map(p => (
                    <li key={p.id} className="ally-shelf__part-item">
                      <RowButton onClick={() => setOpen(p.id)} data-testid={`shelf-part-${p.id}`}>
                        <span className="ally-shelf__title">{p.title}</span>
                        <span className="ds-type-body-compact text-ds-muted">{p.description}</span>
                        <Labels card={p} />
                      </RowButton>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
            <SaveYourParts
              chatbotId={chatbotId}
              yours={(data?.parts ?? []).filter(p => p.labels.yours)}
            />
          </>
        )}
        <Button variant="secondary" onClick={onClose}>
          {C.panel.close}
        </Button>
      </div>
    </Sheet>
  );
};
