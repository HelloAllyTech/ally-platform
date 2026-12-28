import React, { useState } from "react";

import { Link } from "react-router-dom";

import { Button } from "@ally-ui-mono/design-system";
import { type HubGeneratedDraft, useGetHubGeneratedDraftQuery } from "@api/productHubGenerator";

import { hubAgentCopy, needsHeadCopy as c } from "../copy";
import { HubQueryState } from "../hubLive";
import { hubPath } from "../hubRoutes";
import { QuestionCard, SECTIONS } from "./GeneratedDraftPage";
import { UnfinishedMark, UnsureMark, WhenAnswered, WrittenOrUnderstood } from "./WaitingIdea";

const sectionLabel = (draft: HubGeneratedDraft, key: string): string =>
  draft.case?.criteria.find(x => x.key === key)?.label ?? hubAgentCopy.draft.sections[key] ?? key;

const sectionKeys = (draft: HubGeneratedDraft): string[] =>
  draft.case
    ? draft.case.criteria.map(x => x.key)
    : [
        ...SECTIONS.filter(k => draft.prd[k]),
        ...Object.keys(draft.prd).filter(k => !SECTIONS.includes(k)),
      ];

/**
 * 12-22 (Decisions redesign, canvas screen 2): a draft the Hub agent wrote and the questions on it
 * that wait on me, as one card. The draft on the left, so a question reads with what it is about;
 * the questions on the right, mine to answer and the others' greyed, and the section each of mine
 * fills is marked in the draft. On a phone the questions come first under the draft's summary,
 * and the rest of the draft opens on a tap.
 */
export const DraftWithQuestions: React.FC<{ draftId: string; tag?: React.ReactNode }> = ({
  draftId,
  tag,
}) => {
  const query = useGetHubGeneratedDraftQuery(draftId);
  const draft = query.data;
  return (
    <HubQueryState query={query} loading={c.draftLoading} failed={c.draftFailed}>
      {draft && <Body draft={draft} tag={tag} />}
    </HubQueryState>
  );
};

const Body: React.FC<{ draft: HubGeneratedDraft; tag?: React.ReactNode }> = ({ draft, tag }) => {
  const [reading, setReading] = useState(false);
  const asked = draft.questions.filter(q => q.status === "asked");
  const mine = asked.filter(q => q.mine);
  const others = asked.filter(q => !q.mine);
  const filling = new Set(mine.map(q => q.criterionKey).filter((k): k is string => !!k));
  const keys = sectionKeys(draft);

  return (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-start" data-testid="hub-draft-card">
      <article
        aria-label={draft.title}
        className="flex min-w-0 flex-col gap-3 border border-solid border-border-light bg-white p-4 sm:p-6 lg:flex-[1.35]"
      >
        {tag}
        <UnfinishedMark draft={draft} />
        <h2 className="m-0 text-xl font-semibold text-typography-900">{draft.title}</h2>
        {draft.summary && (
          <p className="m-0 text-base text-typography-900" data-testid="hub-decision-context">
            {draft.summary}
          </p>
        )}
        <WrittenOrUnderstood draft={draft}>
          {keys.length > 0 && (
            <div className="lg:hidden">
              <Button variant="ghost" size="sm" onClick={() => setReading(v => !v)}>
                {reading ? c.hideDraft : c.readDraft(keys.length)}
              </Button>
            </div>
          )}
          <div className={`${reading ? "flex" : "hidden"} flex-col gap-3 lg:flex`}>
            {keys.map(k => {
              const lit = filling.has(k);
              return (
                <section
                  key={k}
                  data-testid="hub-draft-card-section"
                  data-filling={lit || undefined}
                  className={`flex flex-col gap-1 border border-solid p-3 ${
                    lit ? "border-primary-500 bg-primary-50" : "border-transparent"
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="m-0 text-sm font-semibold text-typography-700">
                      {sectionLabel(draft, k)}
                    </h3>
                    <UnsureMark draft={draft} section={k} />
                    {lit && (
                      <span className="bg-white px-1.5 text-xs text-primary-600">
                        {c.yourQuestionFills}
                      </span>
                    )}
                  </div>
                  <p className="m-0 whitespace-pre-wrap text-sm text-typography-900">
                    {draft.prd[k] || hubAgentCopy.draft.notAnswered}
                  </p>
                </section>
              );
            })}
          </div>
        </WrittenOrUnderstood>
        <Link to={hubPath.generatedDraft(draft.id)} className="self-start text-sm text-primary-500">
          {c.openDraft}
        </Link>
      </article>

      <aside
        aria-label={c.draftQuestions}
        className="flex min-w-0 flex-col gap-3 lg:flex-1"
        data-testid="hub-draft-card-questions"
      >
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="m-0 text-base font-semibold text-typography-900">{c.draftQuestions}</h2>
          <span className="text-xs text-typography-700">{c.forYou(mine.length)}</span>
        </div>
        {mine.map(q => (
          <div key={q.id} className="flex flex-col gap-1">
            {q.criterionKey && (
              <span className="text-xs text-typography-700">
                {c.fills(sectionLabel(draft, q.criterionKey))}
              </span>
            )}
            <QuestionCard draft={draft} question={q} />
          </div>
        ))}
        {others.map(q => (
          <div
            key={q.id}
            data-testid="hub-draft-card-other"
            className="flex flex-col gap-1 border border-solid border-border-light bg-gray-50 px-4 py-3"
          >
            <span className="text-xs text-typography-700">
              {c.withOthers(
                q.waitingOn
                  .map(w => w.name)
                  .filter(Boolean)
                  .join(", ") || c.someoneElse,
              )}
            </span>
            <p className="m-0 text-sm text-typography-700">{q.text}</p>
          </div>
        ))}
        <WhenAnswered draft={draft} />
      </aside>
    </div>
  );
};
