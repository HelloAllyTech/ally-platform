import React, { useEffect, useRef, useState } from "react";

import { Link } from "react-router-dom";
import { toast } from "sonner";

import { InlineMessage } from "@ally-ui-mono/design-system";
import type { HubGeneratedDraft } from "@api/productHubGenerator";
import { type HubMiniPrd, type HubOnePage, useEditHubPrdMutation } from "@api/productHubShelf";

import { hubAgentCopy, shortDate } from "../copy";
import { hubPath } from "../hubRoutes";
import { checkLabel, editCopy, effortLabel, prdCopy as c } from "./copy";
import { PrdActions } from "./PrdActions";
import { PrdEdit } from "./PrdEdit";
import { PrdTalk } from "./PrdTalk";
import { betSentence, dayLabel, goalOf, withUnit } from "./prdWords";
import { type DraftSignal, sourceView } from "../needs-you/DraftSources";
import { SettingsBlock } from "../settings/SettingsParts";

const labels: Record<string, string> = hubAgentCopy.draft.sections;
const s = c.sections;
/** Where a PRD says its problem: `problem`, or the two checks that ask for it. */
const PROBLEM = ["problem", "pain_or_gain", "clear_why"];
/** Read under Evidence and under Guesses, so not again under the full requirements. */
const ELSEWHERE = [...PROBLEM, "evidence", "openQuestions"];
/** Quotes shown with the problem; Sources has them all. */
const PROOF_MAX = 3;

const text = "m-0 whitespace-pre-wrap break-words text-base leading-relaxed text-typography-900";
const quiet = "m-0 text-sm text-typography-700";

const Part: React.FC<{ id: string; title: string; children: React.ReactNode }> = ({
  id,
  title,
  children,
}) => (
  <section
    aria-label={title}
    data-testid={`hub-prd-${id}`}
    className="flex flex-col gap-3 border-0 border-t border-solid border-border-light py-5"
  >
    <h2 className="m-0 text-lg font-semibold text-typography-900">{title}</h2>
    {children}
  </section>
);

const Sub: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <div className="flex flex-col gap-1">
    <h3 className="m-0 text-sm font-semibold text-typography-900">{title}</h3>
    {children}
  </div>
);

const Lines: React.FC<{ lines: string[]; none: string }> = ({ lines, none }) =>
  lines.length ? (
    <ul className="m-0 flex list-disc flex-col gap-1 pl-5 text-base leading-relaxed text-typography-900">
      {lines.map((x, i) => (
        <li key={i} className="break-words">
          {x}
        </li>
      ))}
    </ul>
  ) : (
    <p className={quiet}>{none}</p>
  );

const Source: React.FC<{ signal: DraftSignal }> = ({ signal }) => {
  const v = sourceView(signal);
  return (
    <li
      data-testid="hub-prd-source"
      className="flex flex-col gap-0.5 border-0 border-l-2 border-solid border-border-medium pl-3"
    >
      {v.words && <span className="break-words text-sm text-typography-900">{v.words}</span>}
      <span className="text-xs text-typography-700">
        {[v.kind, v.by].filter(Boolean).join(" · ")}
        {v.link && (
          <>
            {" · "}
            <a
              href={v.link.href}
              target="_blank"
              rel="noreferrer noopener"
              className="text-primary-500"
            >
              {v.link.host}
            </a>
          </>
        )}
      </span>
    </li>
  );
};

const Sources: React.FC<{ signals: DraftSignal[]; none: string }> = ({ signals, none }) =>
  signals.length ? (
    <ul className="m-0 flex list-none flex-col gap-3 p-0">
      {signals.map(x => (
        <Source key={x.ref} signal={x} />
      ))}
    </ul>
  ) : (
    <p className={quiet}>{none}</p>
  );

const metricToday = (metric: HubOnePage["metric"]) =>
  metric.value === null
    ? c.metric.noValue
    : [withUnit(metric.value, metric.unit), dayLabel(metric.measuredOn)].filter(Boolean).join(", ");

const Bet: React.FC<{ page: HubOnePage }> = ({ page: { bet, metric } }) => {
  const m = c.metric;
  const g = goalOf(bet, metric);
  const facts = [
    {
      label: m.today,
      value: !g.own ? metricToday(metric) : g.from === null ? m.noValue : withUnit(g.from, g.unit),
    },
    ...(g.to === null ? [] : [{ label: m.goal, value: withUnit(g.to, g.unit) }]),
    { label: m.by, value: dayLabel(bet.by) },
  ];
  return (
    <Part id="bet" title={s.bet}>
      <p className="m-0 break-words font-serif text-xl leading-relaxed text-typography-900">
        {betSentence(bet, metric)}
      </p>
      <div className="flex flex-col gap-3 bg-background-secondary p-4">
        <h3 className="m-0 text-sm font-semibold text-typography-900 first-letter:uppercase">
          {g.name}
        </h3>
        <dl className="m-0 flex flex-wrap gap-x-8 gap-y-3">
          {facts.map(f => (
            <div key={f.label} className="flex flex-col gap-0.5">
              <dt className="text-xs text-typography-700">{f.label}</dt>
              <dd className="m-0 text-base font-semibold text-typography-900">{f.value}</dd>
            </div>
          ))}
        </dl>
        {!g.own && metric.how && <p className={quiet}>{`${m.how}: ${metric.how}`}</p>}
      </div>
      {g.collect && g.from === null && (
        <Sub title={m.collect}>
          <p className={text}>{g.collect}</p>
        </Sub>
      )}
      {g.own && (
        <Sub title={m.helps}>
          <p className={text}>{`${metric.name} (${metricToday(metric)})`}</p>
          {metric.how && <p className={quiet}>{`${m.how}: ${metric.how}`}</p>}
        </Sub>
      )}
    </Part>
  );
};

/** What the draft says, sorted into the parts of the page. */
const partsOf = (draft: HubGeneratedDraft, page: HubOnePage) => {
  const byRef = new Map(draft.signals.map(x => [x.ref, x]));
  const cited = (refs: string[]) =>
    [...new Set(refs)].map(r => byRef.get(r)).filter((x): x is DraftSignal => !!x);
  const label = (key: string) =>
    draft.case?.criteria.find(x => x.key === key)?.label ?? labels[key] ?? key;
  const written = Object.keys(draft.prd).filter(k => draft.prd[k]?.trim());
  const claims = draft.claims.map(x => ({ ...x, sources: cited(x.signalRefs) }));
  // The people and numbers the bet itself rests on first, then the ones behind the problem.
  const proof = cited([
    ...(page.bet.result?.sourceRef ? [page.bet.result.sourceRef] : []),
    ...page.bet.becauseRefs,
    ...draft.claims.filter(x => PROBLEM.includes(x.section)).flatMap(x => x.signalRefs),
  ]);
  const requirements = written
    .filter(k => !ELSEWHERE.includes(k))
    .map(key => ({ key, label: label(key), body: draft.prd[key] }));
  const guesses = [
    ...(draft.doubts?.map(x => x.text) ?? []),
    ...(draft.notMet?.map(x => (x.why ? `${label(x.key)}: ${x.why}` : label(x.key))) ?? []),
    ...(draft.prd.openQuestions?.trim() ? [draft.prd.openQuestions] : []),
    ...written
      .filter(k => k !== "openQuestions" && k !== "summary")
      .filter(k => !claims.some(x => x.section === k && x.sources.length))
      .map(k => c.noSource(label(k))),
  ];
  return {
    problem: PROBLEM.filter(k => draft.prd[k]?.trim()).map(k => draft.prd[k]),
    proof: (proof.length ? proof : draft.signals).slice(0, PROOF_MAX),
    requirements,
    claims: claims.filter(x => x.sources.length),
    guesses: [...new Set(guesses)],
  };
};

const Closed: React.FC<{ draft: HubGeneratedDraft; page: HubOnePage }> = ({ draft, page }) => {
  const { requirements, claims, guesses } = partsOf(draft, page);
  const critic = page.critic;
  return (
    <div className="flex flex-col gap-3 border-0 border-t border-solid border-border-light py-5">
      <SettingsBlock
        testId="hub-prd-requirements"
        title={s.requirements}
        summary={c.count.requirements(requirements.length)}
      >
        {requirements.length ? (
          requirements.map(r => (
            <Sub key={r.key} title={r.label}>
              <p className={text}>{r.body}</p>
            </Sub>
          ))
        ) : (
          <p className={quiet}>{c.none.requirements}</p>
        )}
      </SettingsBlock>
      <SettingsBlock
        testId="hub-prd-evidence"
        title={s.evidence}
        summary={c.count.evidence(claims.length)}
      >
        {draft.prd.evidence?.trim() && <p className={text}>{draft.prd.evidence}</p>}
        {claims.length ? (
          claims.map((x, i) => (
            <div key={i} className="flex flex-col gap-2">
              <p className={text}>{x.text}</p>
              <Sources signals={x.sources} none="" />
            </div>
          ))
        ) : (
          <p className={quiet}>{c.none.evidence}</p>
        )}
      </SettingsBlock>
      <SettingsBlock
        testId="hub-prd-guesses"
        title={s.guesses}
        summary={c.count.guesses(guesses.length)}
      >
        <Lines lines={guesses} none={c.none.guesses} />
      </SettingsBlock>
      <SettingsBlock
        testId="hub-prd-sources"
        title={s.sources}
        summary={c.count.sources(draft.signals.length)}
      >
        <Sources signals={draft.signals} none={c.none.sources} />
      </SettingsBlock>
      <SettingsBlock
        testId="hub-prd-critic"
        title={s.critic}
        summary={critic ? c.count.critic(critic.open?.length ?? 0) : c.none.critic}
      >
        {critic ? (
          <>
            {(["believable", "objectionAnswered", "notBuilt", "checkable"] as const).map(k => (
              <Sub key={k} title={c.critic[k]}>
                <p className={text}>{critic[k]}</p>
              </Sub>
            ))}
            <p className={quiet}>{c.critic.model(critic.model)}</p>
          </>
        ) : (
          <p className={quiet}>{c.none.critic}</p>
        )}
      </SettingsBlock>
    </div>
  );
};

/** The one page itself, for the agent's PRDs and people's own. */
export const OnePageRead: React.FC<{
  page: HubOnePage;
  mini: HubMiniPrd | null | undefined;
  /** Between the effort and what is in it: only the agent's has one with its proof. */
  problem?: React.ReactNode;
  none?: { existing: string };
}> = ({ page, mini, problem, none = c.none }) => {
  const open = page.critic?.open ?? [];
  return (
    <>
      <Bet page={page} />
      <Part id="objection" title={s.objection}>
        <p className={text}>{page.objection.text}</p>
        <Sub title={s.answer}>
          <p className={text}>{page.objection.answer}</p>
        </Sub>
      </Part>
      {open.length > 0 && (
        <Part id="open" title={s.open}>
          <p className={quiet}>{c.open}</p>
          <Lines lines={open} none="" />
        </Part>
      )}
      <Part id="effort" title={s.effort}>
        <p className={text}>
          <strong className="font-semibold">{effortLabel[page.effort.size]}.</strong>{" "}
          {page.effort.why}
        </p>
        <Sub title={s.sees}>
          <Lines lines={page.sees} none="" />
        </Sub>
      </Part>
      {problem}
      <Part id="scope" title={s.scope}>
        <Sub title={s.parts}>
          <Lines lines={mini?.userStories ?? []} none={c.none.parts} />
        </Sub>
        <Sub title={s.notIncluded}>
          <Lines lines={mini?.notIncluded ?? []} none={c.none.notIncluded} />
        </Sub>
        <Sub title={s.existing}>
          <Lines lines={mini?.existing ?? []} none={none.existing} />
        </Sub>
      </Part>
      <Part id="check" title={s.check}>
        <p className={text}>
          <strong className="font-semibold">{checkLabel[page.check.kind]}.</strong> {page.check.why}
        </p>
        <p className={text}>{page.check.how}</p>
      </Part>
    </>
  );
};

const Read: React.FC<{ draft: HubGeneratedDraft; page: HubOnePage }> = ({ draft, page }) => {
  const { problem, proof } = partsOf(draft, page);
  return (
    <>
      <OnePageRead
        page={page}
        mini={draft.miniPrd}
        problem={
          <Part id="problem" title={s.problem}>
            {problem.length ? (
              problem.map((p, i) => (
                <p key={i} className={text}>
                  {p}
                </p>
              ))
            ) : (
              <p className={quiet}>{c.none.problem}</p>
            )}
            <Sources signals={proof} none={c.none.quotes} />
          </Part>
        }
      />
      <Closed draft={draft} page={page} />
    </>
  );
};

const AgentEdit: React.FC<{
  draft: HubGeneratedDraft;
  page: HubOnePage;
  onClose: () => void;
}> = ({ draft, page, onClose }) => {
  const [save, saving] = useEditHubPrdMutation();
  return (
    <PrdEdit
      title={draft.title}
      page={page}
      mini={draft.miniPrd}
      saving={saving.isLoading}
      onSave={async edit => {
        const { changed } = await save({ id: draft.id, edit }).unwrap();
        toast.success(changed.length ? editCopy.saved : editCopy.nothing);
      }}
      onClose={onClose}
    />
  );
};

/**
 * 12-29 (owner): a PRD on one page, in the order it is decided: the bet, the strongest objection,
 * the effort and what people would see, the problem with its proof, what is in and out, and how the
 * result is checked. Everything behind it is there too, closed. Everyone in the Hub reads it; only
 * a product owner gets the actions, and only while it waits.
 */
export const PrdPage: React.FC<{ draft: HubGeneratedDraft; page: HubOnePage }> = ({
  draft,
  page,
}) => {
  const [editing, setEditing] = useState(false);
  const article = useRef<HTMLElement>(null);
  const read = () => {
    setEditing(false);
    article.current?.focus({ preventScroll: true });
    article.current?.scrollIntoView?.({ block: "start" });
  };
  // Here and not with the actions: they go when it turns out to be decided already.
  const [stale, setStale] = useState<string | null>(null);
  useEffect(() => {
    if (stale) article.current?.scrollIntoView?.({ block: "start" });
  }, [stale]);
  const waiting = !!draft.waitingDecisionId;
  const canDecide = waiting && !!draft.canDecide;
  const state = waiting ? c.waiting : (c.states[draft.state] ?? c.notWaiting);
  const parts = draft.miniPrd?.userStories ?? [];
  return (
    <>
      <div className="order-3 flex min-w-0 flex-col bg-background-secondary px-3 py-3 md:order-none md:min-h-0 md:flex-1 md:overflow-y-auto md:px-6 md:py-4">
        <article
          ref={article}
          tabIndex={-1}
          data-testid="hub-prd-page"
          className="mx-auto flex w-full max-w-[860px] flex-col border border-solid border-border-light bg-white px-4 pt-4 outline-none max-md:scroll-mt-40 md:px-8 md:pt-6"
        >
          <h1 className="m-0 hidden break-words font-serif text-2xl font-normal leading-tight text-typography-900 md:block">
            {draft.title}
          </h1>
          <p className="m-0 pb-4 text-sm text-typography-700 md:pt-2">
            {c.written(shortDate(draft.createdAt) ?? "")}
          </p>
          {stale && (
            <div className="pb-5" role="alert" data-testid="hub-prd-stale">
              <InlineMessage tone="warning">{stale}</InlineMessage>
            </div>
          )}
          {draft.sentBackWith && (
            <div className="pb-5" data-testid="hub-prd-sent-back">
              <InlineMessage tone="info" title={waiting ? c.sentBack : c.sentBackNow}>
                {draft.sentBackWith}
              </InlineMessage>
            </div>
          )}
          {/* An open form stays if it is decided meanwhile, so what was typed isn't lost. */}
          {editing ? (
            <AgentEdit draft={draft} page={page} onClose={read} />
          ) : (
            <Read draft={draft} page={page} />
          )}
        </article>
      </div>
      <aside className="contents border-0 border-solid border-border-light bg-white md:flex md:min-h-0 md:w-[min(400px,38%)] md:flex-none md:flex-col md:border-l">
        <div className="contents shrink-0 flex-col gap-4 border-0 border-b border-solid border-border-light px-4 py-4 md:flex">
          <div className="order-1 flex flex-col items-start gap-1 bg-white px-4 pb-1 pt-4 md:order-none md:p-0">
            <Link to={hubPath.prds()} className="text-sm text-primary-500">
              {c.backToShelf}
            </Link>
            <h1 className="m-0 break-words font-serif text-xl font-normal text-typography-900 md:hidden">
              {draft.title}
            </h1>
            <span className="text-sm text-typography-700" data-testid="hub-generated-state">
              {state}
            </span>
            {draft.code && (
              <Link to={hubPath.opportunity(draft.code)} className="text-sm text-primary-500">
                {c.openCode(draft.code)}
              </Link>
            )}
          </div>
          {canDecide && !editing && (
            <div className="sticky top-0 z-10 order-1 border-0 border-b border-solid border-border-light bg-white px-4 py-3 md:static md:order-none md:border-b-0 md:p-0">
              <PrdActions
                decisionId={draft.waitingDecisionId!}
                version={draft.version}
                parts={parts}
                onStale={setStale}
                onEdit={() => {
                  setStale(null);
                  setEditing(true);
                }}
              />
            </div>
          )}
        </div>
        <div className="order-4 bg-white px-4 py-4 md:order-none md:min-h-0 md:flex-1 md:overflow-y-auto">
          <PrdTalk draftId={draft.id} canAsk={canDecide} />
        </div>
      </aside>
    </>
  );
};
