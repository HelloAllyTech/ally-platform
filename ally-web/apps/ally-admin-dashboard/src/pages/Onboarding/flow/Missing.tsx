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
  const questions = template.setup;
  const [getAnswers] = useGetUseCaseAnswersMutation();
  const [install, { isLoading: installing }] = useApplyDraftTemplateMutation();
  // Questions show at once ("while it reads"); answers found in what was read fill them in as
  // they arrive.
  const [found, setFound] = useState<Map<string, FoundSetupAnswer>>(new Map());
  const [problem, setProblem] = useState<string | null>(null);
  const looked = useRef(false);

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
      .catch(() => undefined);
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
  const lookingUp = flow.facts === 0 ? flow.reading : !looked.current || !ready;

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
    if (index > 0) void flow.update({ question: index - 1 });
    else onBack();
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

  const isFound = Boolean(source) && !(q.key in kept);
  return (
    <section className="ally-flow__screen" data-testid="flow-missing">
      {reading}
      <p className="ally-flow__eyebrow">{C.eyebrow}</p>
      <p className="ally-flow__counter">
        {fill(C.counter, { n: index + 1, total: questions.length })}
      </p>
      {source ? (
        <div className="ally-flow__found" data-testid="flow-found">
          <strong>{fill(C.found, { value: shown(source.value) })}</strong>
          {source.sources[0] && (
            <span className="ally-small">{fill(C.from, { source: source.sources[0].title })}</span>
          )}
        </div>
      ) : (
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
          onChange={setValue}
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
