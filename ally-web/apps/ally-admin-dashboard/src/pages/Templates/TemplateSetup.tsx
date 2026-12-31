import React, { useEffect, useMemo, useRef, useState } from "react";

import {
  Button as DsButton,
  Card as DsCard,
  Input,
  PrimaryAction,
  Question,
  RowButton,
  Textarea,
} from "@ally-ui-mono/design-system";
import type {
  TemplateAnswers,
  TemplateCard,
  TemplateCatalogue,
  TemplateInstallResult,
} from "@types";

import { TEMPLATE_COPY as C, fillIn } from "./copy";
import { AboutTemplateButton } from "./TemplateAbout";
import { TemplateLeverOffers } from "./TemplateLeverOffers";
import { Motif, TONES, hasMotif } from "../Login/Motifs";
import { useReportStage } from "../Onboarding/create/CreateProgress";

import "./templates.css";

/**
 * Start from a template (T1): the cards in two groups, For organisations then For businesses,
 * the suggested one first; then the template's setup questions, each skippable. Used in setup
 * (before or after reading a website) and in Tools → Add from a template. What choosing does is
 * the caller's `onSubmit`.
 */
export const TemplateSetup: React.FC<{
  catalogue: TemplateCatalogue | undefined;
  loading?: boolean;
  failed?: boolean;
  onRetry?: () => void;
  /** Setup from nothing asks the business's name too. */
  askName?: boolean;
  busy?: boolean;
  error?: string | null;
  /** Tools: the line saying nothing the owner has is changed. */
  note?: string;
  onSubmit: (template: TemplateCard, answers: TemplateAnswers, name: string) => void;
  onBack?: () => void;
  /**
   * UX2: the caller takes over once a card is chosen (setup reads the website or documents
   * first, then asks only what's missing). Without it, the questions follow here as before.
   */
  /** A template already picked (on the landing page, before signing in): its questions open. */
  initialId?: string;
  onChoose?: (template: TemplateCard) => void;
}> = ({
  catalogue,
  loading,
  failed,
  onRetry,
  askName,
  busy,
  error,
  note,
  onSubmit,
  onBack,
  onChoose,
  initialId,
}) => {
  const [chosen, setChosen] = useState<TemplateCard | null>(null);
  // A template picked before signing in is chosen once, as if its card had been tapped.
  const handed = useRef(false);
  useEffect(() => {
    if (handed.current || !initialId || !catalogue) return;
    const card = catalogue.groups.flatMap(g => g.templates).find(c => c.id === initialId);
    handed.current = true;
    if (!card) return;
    if (onChoose) onChoose(card);
    else setChosen(card);
  }, [catalogue, initialId, onChoose]);
  const [answers, setAnswers] = useState<TemplateAnswers>({});
  const [name, setName] = useState("");
  // In Create, the questions are the "Make it yours" step; elsewhere nothing listens.
  useReportStage(chosen ? "yours" : "start");

  if (chosen) {
    return (
      <Question title={C.questionsTitle} subtitle={chosen.name} as="h2">
        <form
          className="ally-templates__form"
          onSubmit={event => {
            event.preventDefault();
            onSubmit(chosen, answers, name.trim());
          }}
        >
          <AboutTemplateButton
            name={chosen.name}
            about={chosen.about}
            documents={chosen.documents}
            testId="template-about-chosen"
          />
          {askName && (
            <label className="ally-templates__question">
              <span className="ally-templates__ask">{C.name}</span>
              <Input
                value={name}
                maxLength={120}
                onChange={event => setName(event.target.value)}
                autoFocus
              />
            </label>
          )}
          {chosen.setup.map(q => (
            <SetupQuestion
              key={q.key}
              ask={q.ask}
              hint={q.hint}
              kind={q.kind}
              choices={q.choices}
              value={answers[q.key]}
              onChange={value => {
                const next = { ...answers };
                if (value === undefined) delete next[q.key];
                else next[q.key] = value;
                setAnswers(next);
              }}
            />
          ))}
          {note && <p className="ds-type-caption text-ds-muted ally-templates__note">{note}</p>}
          {error && (
            <p className="ally-error-gap ds-type-caption text-ds-danger" role="alert">
              {error}
            </p>
          )}
          <div className="ally-templates__actions">
            <DsButton variant="ghost" onClick={() => setChosen(null)} disabled={busy}>
              {C.back}
            </DsButton>
            <PrimaryAction type="submit" disabled={busy} data-testid="template-set-up">
              {C.setUp}
            </PrimaryAction>
          </div>
        </form>
      </Question>
    );
  }

  return (
    <Question title={C.title} as="h2">
      {loading && <p className="ds-type-caption text-ds-muted">{C.loading}</p>}
      {failed && (
        <div role="alert" className="ally-templates__failed">
          <p>{C.failed}</p>
          {onRetry && (
            <DsButton variant="ghost" onClick={onRetry}>
              {C.tryAgain}
            </DsButton>
          )}
        </div>
      )}
      {catalogue?.groups.map(group => (
        <section key={group.id} className="ally-templates__group" aria-label={group.name}>
          <h3 className="ally-templates__group-title ds-type-caption">{group.name}</h3>
          <ul className="ally-templates__cards" data-testid={`template-group-${group.id}`}>
            {group.templates.map(card => (
              <li key={card.id}>
                <Card card={card} onChoose={() => (onChoose ? onChoose(card) : setChosen(card))} />
                <AboutTemplateButton
                  name={card.name}
                  about={card.about}
                  documents={card.documents}
                  testId={`template-about-${card.id}`}
                />
              </li>
            ))}
          </ul>
        </section>
      ))}
      {onBack && (
        <DsButton variant="ghost" onClick={onBack}>
          {C.back}
        </DsButton>
      )}
    </Question>
  );
};

const Card: React.FC<{ card: TemplateCard; onChoose: () => void }> = ({ card, onChoose }) => {
  // A template names its motif in `icon` (MD1: the care-team assistant too); one that carries an
  // emoji there, as a staff-made template may, shows the emoji.
  const artKey = card.icon;
  const drawn = hasMotif(artKey);
  const tone = TONES[artKey];
  const lists = card.lists.map(l => l.name).join(", ");
  return (
    <div className="ally-templates__card ally-press">
      <RowButton data-testid={`template-card-${card.id}`} onClick={onChoose}>
        <span className="ally-templates__inner">
          <span
            className="ally-templates__art"
            aria-hidden="true"
            style={tone ? { background: tone.bg } : undefined}
          >
            {drawn ? (
              <Motif id={artKey} className="ally-templates__motif" />
            ) : (
              <span className="ally-templates__emoji ds-type-h1">{card.icon}</span>
            )}
          </span>
          <span className="ally-templates__body">
            {card.suggested && (
              <span className="ally-templates__badge ds-type-caption">{C.suggested}</span>
            )}
            <span className="ally-templates__name ds-type-body">{card.name}</span>
            <span className="ally-templates__line">{card.one_liner}</span>
            {lists && (
              <span className="ds-type-caption text-ds-muted">{fillIn(C.setsUp, { lists })}</span>
            )}
            {card.pack && (
              <span className="ds-type-caption text-ds-muted">
                {fillIn(C.safety, { pack: card.pack })}
              </span>
            )}
            <span className="ds-type-caption text-ds-muted">
              {fillIn(C.asks, { n: card.setup.length })}
            </span>
            <span className="ally-templates__use">{C.use} →</span>
          </span>
        </span>
      </RowButton>
    </div>
  );
};

export const SetupQuestion: React.FC<{
  ask: string;
  hint?: string;
  kind: TemplateCard["setup"][number]["kind"];
  choices?: string[];
  value: TemplateAnswers[string] | undefined;
  onChange: (value: TemplateAnswers[string] | undefined) => void;
  /** UX2: the skip note is the caller's (the read-first setup says it once). */
  hideSkipNote?: boolean;
}> = ({ ask, hint, kind, choices, value, onChange, hideSkipNote }) => {
  const id = useMemo(() => `t-${Math.random().toString(36).slice(2, 9)}`, []);
  const skipped = value === undefined || value === "" || (Array.isArray(value) && !value.length);
  return (
    <fieldset className="ally-templates__question">
      <legend className="ally-templates__ask" id={id}>
        {ask}
      </legend>
      {hint && <span className="ds-type-caption text-ds-muted">{hint}</span>}
      {kind === "yes_no" ? (
        <div className="ally-templates__choices" role="radiogroup" aria-labelledby={id}>
          {[
            { label: C.yes, v: true },
            { label: C.no, v: false },
          ].map(option => (
            <DsButton
              key={option.label}
              size="sm"
              variant={value === option.v ? "primary" : "secondary"}
              role="radio"
              aria-checked={value === option.v}
              onClick={() => onChange(value === option.v ? undefined : option.v)}
            >
              {option.label}
            </DsButton>
          ))}
        </div>
      ) : kind === "choices" ? (
        <div className="ally-templates__choices" role="group" aria-labelledby={id}>
          {(choices ?? []).map(choice => {
            const picked = Array.isArray(value) ? value : [];
            const on = picked.includes(choice);
            return (
              <DsButton
                key={choice}
                size="sm"
                variant={on ? "primary" : "secondary"}
                aria-pressed={on}
                onClick={() =>
                  onChange(on ? picked.filter(c => c !== choice) : [...picked, choice])
                }
              >
                {choice}
              </DsButton>
            );
          })}
        </div>
      ) : kind === "phone" ? (
        <Input
          aria-labelledby={id}
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          maxLength={40}
          value={typeof value === "string" ? value : ""}
          onChange={event => onChange(event.target.value)}
        />
      ) : kind === "text" ? (
        <Input
          aria-labelledby={id}
          maxLength={2000}
          value={typeof value === "string" ? value : ""}
          onChange={event => onChange(event.target.value)}
        />
      ) : (
        <Textarea
          aria-labelledby={id}
          rows={3}
          maxLength={2000}
          value={typeof value === "string" ? value : ""}
          onChange={event => onChange(event.target.value)}
        />
      )}
      {skipped && !hideSkipNote && (
        <span className="ds-type-caption text-ds-muted ally-templates__skip">{C.skipNote}</span>
      )}
    </fieldset>
  );
};

const names = (list: { label: string }[]) => list.map(l => l.label).join(", ");

/**
 * What a template did, in the author's words: added, kept, the pack, the checkup, the settings it
 * set. On a good bot that exists (`chatbotId`), the settings it only suggests are offered below.
 */
export const TemplateResult: React.FC<{
  result: TemplateInstallResult;
  chatbotId?: string;
  onRunCheckup?: () => void;
  onDone: () => void;
}> = ({ result, chatbotId, onRunCheckup, onDone }) => {
  const lines: string[] = [];
  if (result.added.length) lines.push(fillIn(C.result.added, { lists: result.added.join(", ") }));
  for (const list of result.skipped) lines.push(fillIn(C.result.kept, { list }));
  if (result.pack.outcome === "raised") {
    lines.push(fillIn(C.result.packRaised, { pack: result.pack.pack }));
  } else if (result.pack.outcome === "kept") {
    lines.push(fillIn(C.result.packKept, { "current pack": result.pack.pack }));
  } else if (result.pack.outcome === "cant_combine") {
    lines.push(result.pack.message);
  }
  if (result.checkups) lines.push(fillIn(C.result.checkups, { n: result.checkups }));
  if (result.documents?.length) {
    lines.push(fillIn(C.result.documents, { documents: result.documents.join(", ") }));
  }
  const levers = result.levers;
  if (levers?.applied.length) {
    lines.push(fillIn(C.result.levers.applied, { settings: names(levers.applied) }));
  }
  if (levers?.kept.length) {
    lines.push(fillIn(C.result.levers.kept, { settings: names(levers.kept) }));
  }
  for (const r of levers?.refused ?? []) {
    lines.push(fillIn(C.result.levers.refused, { setting: r.label, reason: r.message }));
  }
  return (
    <DsCard>
      <div className="ally-templates__result" data-testid="template-result" role="status">
        <h3 className="ally-templates__group-title ds-type-caption">{result.template.name}</h3>
        <ul>
          {lines.map(line => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        {chatbotId && levers?.toConfirm.length ? (
          <TemplateLeverOffers chatbotId={chatbotId} offers={levers.toConfirm} />
        ) : null}
        <div className="ally-templates__actions">
          {onRunCheckup && result.checkups > 0 && (
            <DsButton variant="ghost" onClick={onRunCheckup}>
              {C.result.runCheckup}
            </DsButton>
          )}
          <PrimaryAction onClick={onDone}>{C.result.done}</PrimaryAction>
        </div>
      </div>
    </DsCard>
  );
};
