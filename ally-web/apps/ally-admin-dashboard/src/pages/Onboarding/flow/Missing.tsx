import React, { useEffect, useRef, useState } from "react";

import { useApplyDraftTemplateMutation, useGetUseCaseAnswersMutation } from "@api";
import type { FoundSetupAnswer } from "@api";
import type { TemplateAnswers, TemplateCard } from "@types";

import { FLOW_COPY } from "./copy";
import { Actions, fill } from "./parts";
import { ReadingLine } from "./ReadingLine";
import { SetupQuestion } from "../../Templates/TemplateSetup";
import { isCreditsRequired } from "../create/logic";

import type { Flow } from "./useFlow";

const C = FLOW_COPY.missing;

const shown = (value: unknown): string =>
  Array.isArray(value)
    ? value.join(", ")
    : value === true
      ? "Yes"
      : value === false
        ? "No"
        : String(value ?? "");

/** "Mon–Sat 10–6." in "We found: {value}. Right?" read "..": one full stop (FX1 N22). */
const withoutEndStop = (value: string) => value.replace(/[.\s]+$/, "");

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? "") === JSON.stringify(b ?? "");

/** A setup question that asks them to give their documents ("Upload your policies…"). */
export const asksForDocuments = (ask: string) =>
  /^\s*(upload|add|share)\b.*\b(document|policies|guides?|handbook|files?|pdf)/i.test(ask);

const empty = (value: unknown) =>
  value === undefined || value === "" || (Array.isArray(value) && value.length === 0);

/**
 * UX3 Part 2, screen 3: only what's missing, one question at a time, while it reads. Once reading
 * has settled (or a minute has passed), the example's own setup questions are answered from what
 * was read; a found answer is shown pre-filled with where it came from ("We found: … Right?"), the
 * rest are asked, every one skippable. The answers are kept on the draft as they're given, and
 * the example is installed with them when the last one is done.
 */
export const MissingScreen: React.FC<{
  flow: Flow;
  draftId: string;
  template: TemplateCard;
  onBack: () => void;
  onDone: () => void;
}> = ({ flow, draftId, template, onBack, onDone }) => {
  // FX1 N23 (TF2, Shiksha Setu): "Upload your policies and guides" isn't asked right after they
  // gave a document.
  const gaveDocuments = flow.items.some(i => !i.key.startsWith("site:") && i.state !== "failed");
  const questions = template.setup.filter(q => !(gaveDocuments && asksForDocuments(q.ask)));
  const [getAnswers] = useGetUseCaseAnswersMutation();
  const [install, { isLoading: installing }] = useApplyDraftTemplateMutation();
  // Questions show at once ("while it reads"); answers found in what was read fill them in as
  // they arrive.
  const [found, setFound] = useState<Map<string, FoundSetupAnswer>>(new Map());
  const [problem, setProblem] = useState<string | null>(null);
  const looked = useRef(false);
  // FX1 N13: the answers call has come back (or failed). Until then a question with no answer
  // says "Still looking…", never "We couldn't find this" (it said so ~25 s before they arrived).
  const [answered, setAnswered] = useState(false);

  // Facts come in before a document finishes indexing: once they've stopped arriving for a few
  // seconds, what was read is enough to look the answers up (once).
  const [factsStable, setFactsStable] = useState(false);
  useEffect(() => {
    setFactsStable(false);
    if (flow.facts === 0) return undefined;
    const timer = window.setTimeout(() => setFactsStable(true), 8000);
    return () => window.clearTimeout(timer);
  }, [flow.facts]);
  const ready = flow.facts > 0 && (factsStable || !flow.reading);
  useEffect(() => {
    if (!ready || looked.current) return;
    looked.current = true;
    getAnswers({ draftId, template: template.id })
      .unwrap()
      .then(out => setFound(new Map(out.answers.map(a => [a.key, a]))))
      // Nothing found reads as "ask everything": never a dead end.
      .catch(() => undefined)
      .finally(() => setAnswered(true));
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps

  const kept = (flow.state.answers ?? {}) as TemplateAnswers;
  const index = Math.min(flow.state.question ?? 0, Math.max(0, questions.length - 1));
  const q = questions[index];
  const source = q ? found.get(q.key) : undefined;
  const [value, setValue] = useState<TemplateAnswers[string] | undefined>(undefined);
  // A new question: what they answered before, or what was found.
  useEffect(() => {
    if (!q) return;
    setValue(kept[q.key] ?? (found.get(q.key)?.value as TemplateAnswers[string] | undefined));
  }, [q?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  // An answer found while they're on the question fills it only if they haven't typed.
  useEffect(() => {
    if (source && empty(value)) setValue(source.value as TemplateAnswers[string]);
  }, [source]); // eslint-disable-line react-hooks/exhaustive-deps
  // Nothing was learned and nothing is being read: no lookup will come, so it's not found.
  const noLookup = flow.facts === 0 && !flow.reading;
  const lookingUp = !answered && !noLookup;

  // FX1 N14: what they type is kept as they type it, so Back and a reload never lose it (it was
  // saved on Continue only). An answer found and left as it is stays found.
  const saveTimer = useRef<number | undefined>(undefined);
  const keep = (answer: TemplateAnswers[string] | undefined) => {
    if (!q) return;
    const next = { ...((flow.state.answers ?? {}) as TemplateAnswers) };
    if (empty(answer)) delete next[q.key];
    else next[q.key] = answer as TemplateAnswers[string];
    void flow.update({ answers: next });
  };
  const typed = (answer: TemplateAnswers[string] | undefined) => {
    setValue(answer);
    window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => keep(answer), 600);
  };
  useEffect(() => () => window.clearTimeout(saveTimer.current), []);

  const finish = async (answers: TemplateAnswers) => {
    setProblem(null);
    // Back to this screen after the example was installed: answers are kept, never installed twice
    // (they can be changed on the home's Your answers).
    if (flow.state.installed) {
      void flow.update({ answers });
      onDone();
      return;
    }
    const clean: TemplateAnswers = {};
    for (const [k, v] of Object.entries(answers)) if (!empty(v)) clean[k] = v;
    try {
      await install({ draftId, template: template.id, answers: clean }).unwrap();
      await flow.update({ installed: true, answers: clean });
      onDone();
    } catch (error) {
      setProblem(isCreditsRequired(error) ? FLOW_COPY.credits : FLOW_COPY.failed);
    }
  };

  const go = (answer: TemplateAnswers[string] | undefined) => {
    const next = { ...kept };
    if (q) {
      if (empty(answer)) delete next[q.key];
      else next[q.key] = answer as TemplateAnswers[string];
    }
    if (index + 1 >= questions.length) {
      void flow.update({ answers: next });
      void finish(next);
    } else {
      void flow.update({ answers: next, question: index + 1 });
    }
  };

  const back = () => {
    window.clearTimeout(saveTimer.current);
    // Anything typed and not yet saved goes with them (FX1 N14).
    const edited = q && !empty(value) && !same(value, kept[q.key]) && !same(value, source?.value);
    const answers = edited ? { ...kept, [q.key]: value as TemplateAnswers[string] } : kept;
    if (index > 0) void flow.update({ answers, question: index - 1 });
    else {
      if (edited) void flow.update({ answers });
      onBack();
    }
  };

  const reading = (
    <ReadingLine what={flow.what} items={flow.items} facts={flow.facts} pages={flow.pages} />
  );

  // No questions in this example: install as soon as the screen opens.
  useEffect(() => {
    if (!questions.length && !flow.state.installed && !installing) void finish({});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  if (!q) {
    return (
      <section className="ally-flow__screen" aria-busy="true" data-testid="flow-missing-looking">
        {reading}
        <p className="ally-flow__eyebrow">{C.eyebrow}</p>
        <h1 className="ally-flow__title" tabIndex={-1}>
          {FLOW_COPY.steps[2]}
        </h1>
        <p className="ally-flow__lede">{installing ? C.settingUp : C.looking}</p>
        {problem && (
          <p className="ally-error" role="alert">
            {problem}
          </p>
        )}
        <Actions onBack={onBack} />
      </section>
    );
  }

  // FX1 N22: once they change a found answer, it's theirs: no "We found… Right?" over it.
  const changed = Boolean(source) && !same(value, source?.value);
  const isFound = Boolean(source) && !(q.key in kept) && !changed;
  return (
    <section className="ally-flow__screen" data-testid="flow-missing">
      {reading}
      <p className="ally-flow__eyebrow">{C.eyebrow}</p>
      <p className="ally-flow__counter">
        {fill(C.counter, { n: index + 1, total: questions.length })}
      </p>
      {source && !changed ? (
        <div className="ally-flow__found" data-testid="flow-found">
          <strong>{fill(C.found, { value: withoutEndStop(shown(source.value)) })}</strong>
          {source.sources[0] && (
            <span className="ally-small">{fill(C.from, { source: source.sources[0].title })}</span>
          )}
        </div>
      ) : source ? null : (
        <p className="ally-small ally-flow__notfound">{lookingUp ? C.reading : C.notFound}</p>
      )}
      <div className="ally-flow__question" key={q.key}>
        <SetupQuestion
          ask={q.ask}
          hint={source ? undefined : q.hint}
          kind={q.kind}
          choices={q.choices}
          value={value}
          hideSkipNote
          onChange={typed}
        />
      </div>
      {problem && (
        <p className="ally-error" role="alert">
          {problem}
        </p>
      )}
      <Actions
        onBack={back}
        skip={C.skip}
        onSkip={() => go(undefined)}
        primary={installing ? C.settingUp : isFound ? C.right : C.next}
        busy={installing}
        onPrimary={() => go(value)}
      />
    </section>
  );
};
