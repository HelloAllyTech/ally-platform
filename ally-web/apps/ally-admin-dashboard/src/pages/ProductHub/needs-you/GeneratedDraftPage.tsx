import React, { useState } from "react";

import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";

import { Button, Dialog, RadioGroup, Select, Textarea } from "@ally-ui-mono/design-system";
import { hubErrorMessage } from "@api/productHub";
import {
  type HubGeneratedDraft,
  useAnswerHubDraftQuestionMutation,
  useGetHubDraftPassOptionsQuery,
  useGetHubGeneratedDraftQuery,
  usePassHubDraftQuestionMutation,
  useUnsureHubDraftQuestionMutation,
} from "@api/productHubGenerator";
import {
  useAcceptHubOwnerDecisionMutation,
  useGetHubOwnerDecisionQuery,
  useRejectHubOwnerDecisionMutation,
} from "@api/productHubOwnerDecisions";

import { hubAgentCopy, shortDate } from "../copy";
import { HubQueryState } from "../hubLive";
import { hubPath } from "../hubRoutes";
import { draftQuestionWhy } from "./decisionRows";
import { SourcesButton, webLink } from "./DraftSources";
import { useAcceptPerson } from "./useAcceptPerson";
import {
  isUnproposed,
  isWaiting,
  UnfinishedMark,
  UnsureMark,
  WhenAnswered,
  WrittenOrUnderstood,
} from "./WaitingIdea";

const c = hubAgentCopy;
/** Radix Select cannot hold an empty value: "nobody picked yet" is this stand-in. */
const NONE = "__none";

/** The section order the Hub agent writes (ally-be GENERATOR_PRD_SECTIONS). */
export const SECTIONS = [
  "summary",
  "problem",
  "users",
  "goal",
  "scope",
  "success",
  "evidence",
  "openQuestions",
];

const AgentTag: React.FC = () => (
  <span
    data-testid="hub-agent-written"
    className="self-start bg-primary-50 px-2 py-0.5 text-xs font-medium text-primary-600"
  >
    {c.written}
  </span>
);

/**
 * Chunk 13g (canvas "Answer a question on a generated draft" and "Product owner decides a generated
 * draft"): a draft PRD the Hub agent wrote. The draft on the left, each section with how many
 * sources back it; on the right the question waiting on me (pick a proposed answer or write one,
 * or pass it on), what else it asked, and, while it waits on the product
 * owners, Accept (a person leads it) and Reject (a reason is required).
 */
export const GeneratedDraftPage: React.FC = () => {
  const { id = "" } = useParams();
  const query = useGetHubGeneratedDraftQuery(id, { skip: !id });
  const draft = query.data;
  const mine = draft?.questions.filter(q => q.mine) ?? [];
  return (
    <main
      className="flex h-full min-h-0 w-full flex-col overflow-y-auto md:flex-row md:overflow-hidden"
      data-testid="hub-generated-draft"
    >
      <HubQueryState
        query={query}
        failed={c.draft.notFound}
        notFound={<p className="p-6">{c.draft.notFound}</p>}
      >
        {draft && (
          <>
            <DraftDocument draft={draft} />
            <aside className="contents md:flex md:min-h-0 md:flex-col border-0 border-solid border-border-light bg-white md:w-[min(480px,44%)] md:flex-none md:border-l">
              {/* 12-24: Accept and Reject stay put; an open question never holds it up. */}
              <div className="contents shrink-0 flex-col gap-3 border-0 border-b border-solid border-border-light px-4 py-4 md:flex">
                <div className="order-1 flex flex-col gap-1 px-4 pb-1 pt-4 md:order-none md:p-0">
                  <AgentTag />
                  <UnfinishedMark draft={draft} />
                  {/* The heading is the PRD's; a phone has it here, with the PRD under it. */}
                  <h2 className="m-0 font-serif text-xl font-normal text-typography-900 md:hidden">
                    {draft.title}
                  </h2>
                  <span className="text-xs text-typography-700" data-testid="hub-generated-state">
                    {c.draft.states[draft.state] ?? draft.state}
                    {draft.exploration ? ` · ${c.draft.trying}` : ""}
                  </span>
                  {draft.code && (
                    <Link to={hubPath.opportunity(draft.code)} className="text-sm text-primary-500">
                      {c.draft.openCode(draft.code)}
                    </Link>
                  )}
                </div>
                {draft.waitingDecisionId && <Decide decisionId={draft.waitingDecisionId} />}
              </div>
              {/* On a phone: the questions first while it asks them, the PRD first once it can be decided. */}
              <div
                className={`flex flex-col gap-4 px-4 py-4 md:order-none md:min-h-0 md:flex-1 md:overflow-y-auto ${
                  draft.waitingDecisionId ? "order-4" : "order-2"
                }`}
              >
                <Doubts draft={draft} />
                {mine.map(q => (
                  <QuestionCard key={q.id} draft={draft} question={q} />
                ))}
                {mine.length > 0 && <WhenAnswered draft={draft} />}
                <Answers draft={draft} />
              </div>
            </aside>
          </>
        )}
      </HubQueryState>
    </main>
  );
};

/** What the product owner should weigh, one line each; the review's remark only if it adds to them. */
const Doubts: React.FC<{ draft: HubGeneratedDraft }> = ({ draft }) => {
  const remark = draft.reviewer?.remark?.trim() ?? "";
  const doubts = [...new Set(draft.doubts?.map(d => d.text) ?? [])];
  const added = doubts.reduce((rest, text) => rest.replace(text, ""), remark).trim();
  const lines =
    added && !doubts.some(text => text.includes(remark))
      ? [remark, ...doubts.filter(text => !remark.includes(text))]
      : doubts;
  if (!lines.length) return null;
  return (
    <div
      className="flex flex-col gap-2 border border-l-4 border-solid border-border-light border-l-warning-600 px-4 py-3 text-sm"
      data-testid="hub-draft-remark"
    >
      {lines.map(text => (
        <p key={text} className="m-0">
          {text}
        </p>
      ))}
    </div>
  );
};

const DraftDocument: React.FC<{ draft: HubGeneratedDraft }> = ({ draft }) =>
  draft.case ? <CaseDocument draft={draft} /> : <SectionDocument draft={draft} />;

type Signal = HubGeneratedDraft["signals"][number];

/** One source as a chip: what kind it is, and its words or its link. */
const SourceChip: React.FC<{ signal: Signal }> = ({ signal: s }) => {
  const kind = c.draft.sourceKinds[s.source] ?? s.source;
  const words = (s.note?.body ?? s.quote ?? "").replace(/\s+/g, " ").trim();
  const who = s.note?.authorName;
  const link = s.source === "web" ? webLink(s.sourceRef) : null;
  const label = `${kind}${who ? ` · ${who}` : ""}${link ? ` · ${link.host}` : ""}`;
  const chip =
    "inline-flex max-w-full items-center gap-1 bg-background-secondary px-2 py-0.5 text-xs text-typography-700";
  return link ? (
    <a
      href={link.href}
      target="_blank"
      rel="noreferrer noopener"
      title={words || undefined}
      className={`${chip} text-primary-500`}
      data-testid="hub-case-source"
    >
      <span className="truncate">{label}</span>
    </a>
  ) : (
    <span title={words || undefined} className={chip} data-testid="hub-case-source">
      <span className="truncate">{label}</span>
    </span>
  );
};

/**
 * Piece 12 (12-18): a draft that answers the Opportunity case reads like a manual idea's case:
 * each criterion by its Settings label, the answer, and each claim with its sources beside it,
 * or "No source yet". One line says who proposed it.
 */
const CaseDocument: React.FC<{ draft: HubGeneratedDraft }> = ({ draft }) => {
  const byRef = new Map(draft.signals.map(s => [s.ref, s]));
  const criteria = draft.case?.criteria ?? [];
  return (
    <div className="order-3 flex min-w-0 flex-col bg-background-secondary px-3 py-3 md:order-none md:min-h-0 md:flex-1 md:overflow-y-auto md:px-6 md:py-4">
      <article className="flex flex-col border border-solid border-border-light bg-white px-4 py-3 md:px-6 md:py-4">
        <h1 className="m-0 hidden break-words md:block font-serif text-xl font-normal leading-[1.3] text-typography-900">
          {draft.title}
        </h1>
        <p className="m-0 py-2 text-xs text-typography-700" data-testid="hub-case-proposed">
          {isUnproposed(draft)
            ? c.waiting.started(shortDate(draft.createdAt) ?? "")
            : c.draft.proposedBy(shortDate(draft.createdAt) ?? "", draft.case?.typeName ?? null)}
        </p>
        {draft.summary && <p className="m-0 pb-2 text-sm leading-relaxed">{draft.summary}</p>}
        <WrittenOrUnderstood draft={draft}>
          <UserStories draft={draft} />
          {criteria.map(cr => {
            const answer = draft.prd[cr.key];
            const claims = draft.claims.filter(x => x.section === cr.key);
            const cited = claims.filter(x => x.signalRefs.some(r => byRef.has(r)));
            const notMet = draft.notMet?.find(x => x.key === cr.key);
            return (
              <section
                key={cr.key}
                data-testid="hub-case-criterion"
                className="flex flex-col gap-1.5 border-0 border-t border-solid border-border-light py-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <h3 className="m-0 min-w-0 text-sm font-semibold">{cr.label}</h3>
                  <UnsureMark draft={draft} section={cr.key} />
                </div>
                {answer ? (
                  <p className="m-0 whitespace-pre-wrap text-sm leading-relaxed text-typography-900">
                    {answer}
                  </p>
                ) : (
                  <p className="m-0 text-sm text-typography-700">{c.draft.notAnswered}</p>
                )}
                {answer && notMet && (
                  <p className="m-0 text-xs text-warning-600" data-testid="hub-case-not-met">
                    {c.draft.notMet(notMet.why)}
                  </p>
                )}
                {cited.map((x, i) => (
                  <div
                    key={i}
                    className="flex flex-col gap-1 border-0 border-l-2 border-solid border-border-light pl-2"
                  >
                    <span className="text-xs text-typography-900">{x.text}</span>
                    <span className="flex flex-wrap gap-1">
                      {[...new Set(x.signalRefs)]
                        .map(r => byRef.get(r))
                        .filter((s): s is Signal => !!s)
                        .map(s => (
                          <SourceChip key={s.ref} signal={s} />
                        ))}
                    </span>
                  </div>
                ))}
                {answer && !cited.length && (
                  <span className="text-xs text-warning-600" data-testid="hub-case-no-source">
                    {c.draft.noSource}
                  </span>
                )}
              </section>
            );
          })}
          <ExistingAndLeftOut draft={draft} />
        </WrittenOrUnderstood>
      </article>
    </div>
  );
};

const MiniSection: React.FC<{ id: string; title: string; children: React.ReactNode }> = ({
  id,
  title,
  children,
}) => (
  <section
    data-testid={`hub-mini-prd-${id}`}
    className="flex flex-col gap-1.5 border-0 border-t border-solid border-border-light py-3"
  >
    <h3 className="m-0 text-sm font-semibold">{title}</h3>
    {children}
  </section>
);

const Lines: React.FC<{ lines: string[]; none: string }> = ({ lines, none }) =>
  lines.length ? (
    <ul className="m-0 flex list-disc flex-col gap-1 pl-5 text-sm leading-relaxed text-typography-900">
      {lines.map(x => (
        <li key={x}>{x}</li>
      ))}
    </ul>
  ) : (
    <p className="m-0 text-sm text-typography-700">{none}</p>
  );

/** 12-23: who will be able to do what, before anything else: the product owner decides on it. */
const UserStories: React.FC<{ draft: HubGeneratedDraft }> = ({ draft }) =>
  draft.miniPrd ? (
    <MiniSection id="stories" title={c.draft.stories}>
      <Lines lines={draft.miniPrd.userStories} none={c.draft.noStories} />
    </MiniSection>
  ) : null;

/** What Ally already has (kept only when the agent read it in the code or docs), and what is left out. */
const ExistingAndLeftOut: React.FC<{ draft: HubGeneratedDraft }> = ({ draft }) =>
  draft.miniPrd ? (
    <>
      <MiniSection id="existing" title={c.draft.existing}>
        <Lines lines={draft.miniPrd.existing} none={c.draft.noExisting} />
        {!!draft.miniPrd.existing.length && (
          <span className="text-xs text-typography-700">{c.draft.existingFrom}</span>
        )}
      </MiniSection>
      <MiniSection id="not-included" title={c.draft.notIncluded}>
        <Lines lines={draft.miniPrd.notIncluded} none={c.draft.noNotIncluded} />
      </MiniSection>
    </>
  ) : null;

const SectionDocument: React.FC<{ draft: HubGeneratedDraft }> = ({ draft }) => {
  const byRef = new Map(draft.signals.map(s => [s.ref, s]));
  // A reference with nothing behind it is not a source.
  const backing = (key: string) =>
    [...new Set(draft.claims.filter(x => x.section === key).flatMap(x => x.signalRefs))]
      .map(r => byRef.get(r))
      .filter((s): s is Signal => !!s);
  const keys = [
    ...SECTIONS.filter(k => draft.prd[k]),
    ...Object.keys(draft.prd).filter(k => !SECTIONS.includes(k)),
  ];
  return (
    <div className="order-3 flex min-w-0 flex-col bg-background-secondary px-3 py-3 md:order-none md:min-h-0 md:flex-1 md:overflow-y-auto md:px-6 md:py-4">
      <article className="flex flex-col border border-solid border-border-light bg-white px-4 py-3 md:px-6 md:py-4">
        <h1 className="m-0 hidden break-words md:block font-serif text-xl font-normal leading-[1.3] text-typography-900">
          {draft.title}
        </h1>
        <p className="m-0 py-2 text-xs text-typography-700">
          {(isUnproposed(draft) ? c.waiting.started : c.draft.proposed)(
            shortDate(draft.createdAt) ?? "",
          )}
        </p>
        <WrittenOrUnderstood draft={draft}>
          <UserStories draft={draft} />
          {keys.map(k => {
            const sources = backing(k);
            const title = c.draft.sections[k] ?? k;
            return (
              <section
                key={k}
                data-testid="hub-generated-section"
                className="flex flex-col gap-1.5 border-0 border-b border-solid border-border-light py-3 last:border-b-0"
              >
                <div className="flex items-center gap-2">
                  <h3 className="m-0 flex-1 text-sm font-semibold">{title}</h3>
                  <UnsureMark draft={draft} section={k} />
                  {sources.length ? (
                    <SourcesButton section={title} signals={sources} />
                  ) : (
                    <span className="text-xs text-warning-600">{c.draft.noSource}</span>
                  )}
                </div>
                <p className="m-0 whitespace-pre-wrap text-sm leading-relaxed text-typography-900">
                  {draft.prd[k]}
                </p>
              </section>
            );
          })}
          <ExistingAndLeftOut draft={draft} />
        </WrittenOrUnderstood>
      </article>
    </div>
  );
};

export const QuestionCard: React.FC<{
  draft: HubGeneratedDraft;
  question: HubGeneratedDraft["questions"][number];
}> = ({ draft, question: q }) => {
  const draftId = draft.id;
  const [chosen, setChosen] = useState<number | null>(null);
  const [text, setText] = useState("");
  const [passing, setPassing] = useState(false);
  const [answer, answering] = useAnswerHubDraftQuestionMutation();
  const [unsure, passingOn] = useUnsureHubDraftQuestionMutation();
  const busy = answering.isLoading || passingOn.isLoading;
  const last = !draft.questions.some(x => x.id !== q.id && x.status === "asked");
  const ready = chosen !== null || text.trim().length > 0;
  const send = async () => {
    if (!ready || busy) return;
    try {
      const out = await answer({
        draftId,
        questionId: q.id,
        ...(chosen !== null ? { chosen } : {}),
        ...(text.trim() ? { text: text.trim() } : {}),
      }).unwrap();
      toast.success(
        draft.state === "with_owner"
          ? c.question.sentWithOwner
          : isWaiting(draft)
            ? last
              ? c.question.sentToAgent
              : c.question.sent
            : out.sentToOwners
              ? c.question.sentToOwners
              : c.question.sent,
      );
    } catch (e) {
      toast.error(hubErrorMessage(e, c.question.failed));
    }
  };
  const dontKnow = async () => {
    if (busy) return;
    try {
      const { passedTo } = await unsure({ draftId, questionId: q.id }).unwrap();
      toast.success(
        passedTo
          ? c.question.askedNext(passedTo.name)
          : !isWaiting(draft)
            ? c.question.nobodyLeftDraft
            : last
              ? c.question.nobodyLeft
              : c.question.nobodyLeftForThis,
      );
    } catch (e) {
      toast.error(hubErrorMessage(e, c.question.failed));
    }
  };
  const mine = q.recipients.find(r => q.waitingOn.some(w => w.userId === r.userId));
  return (
    <div
      className="flex flex-col gap-3 border border-solid border-border-medium bg-white p-4"
      data-testid="hub-draft-question"
    >
      <p className="m-0 text-xs text-typography-700">{draftQuestionWhy(mine?.why)}</p>
      <h3 className="m-0 text-base font-semibold text-typography-900">{q.text}</h3>
      {!!q.askedBefore?.length && (
        <p className="m-0 text-xs text-typography-700" data-testid="hub-draft-asked-before">
          {c.question.askedBefore(q.askedBefore.map(p => p.name ?? `#${p.userId}`).join(", "))}
        </p>
      )}
      {q.proposedAnswers.length > 0 && (
        <fieldset className="m-0 flex flex-col gap-1 border-0 p-0">
          <legend className="pb-1 text-xs text-typography-700">{c.question.pick}</legend>
          <RadioGroup
            label={c.question.pick}
            value={chosen === null ? "" : String(chosen)}
            onValueChange={v => setChosen(Number(v))}
            options={q.proposedAnswers.map((a, i) => ({ value: String(i), label: a }))}
          />
        </fieldset>
      )}
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-xs text-typography-700">
          {q.proposedAnswers.length ? c.question.own : c.question.ownOnly}
        </span>
        <Textarea
          data-testid="hub-draft-answer-text"
          value={text}
          maxLength={2000}
          rows={3}
          onChange={e => setText(e.target.value)}
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" size="sm" disabled={!ready || busy} onClick={() => void send()}>
          {answering.isLoading ? c.question.sending : c.question.send}
        </Button>
        <Button variant="secondary" size="sm" onClick={() => setPassing(true)}>
          {c.question.pass}
        </Button>
      </div>
      {/* An ally-be from before 12-25 has no "I don't know", and no `askedBefore`. */}
      {q.askedBefore && (
        <div>
          <Button variant="ghost" size="sm" disabled={busy} onClick={() => void dontKnow()}>
            {c.question.unsure}
          </Button>
        </div>
      )}
      {passing && (
        <PassDialog draftId={draftId} questionId={q.id} onClose={() => setPassing(false)} />
      )}
    </div>
  );
};

const PassDialog: React.FC<{ draftId: string; questionId: string; onClose: () => void }> = ({
  draftId,
  questionId,
  onClose,
}) => {
  const [to, setTo] = useState("");
  const [note, setNote] = useState("");
  const { data: people } = useGetHubDraftPassOptionsQuery();
  const [pass, passing] = usePassHubDraftQuestionMutation();
  const go = async () => {
    if (!to || passing.isLoading) return;
    try {
      await pass({
        draftId,
        questionId,
        toUserId: Number(to),
        ...(note.trim() ? { note: note.trim() } : {}),
      }).unwrap();
      toast.success(c.question.passed);
      onClose();
    } catch (e) {
      toast.error(hubErrorMessage(e, c.question.failed));
    }
  };
  return (
    <Dialog
      open
      title={c.question.passTitle}
      size="sm"
      onOpenChange={o => {
        if (!o) onClose();
      }}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {c.question.cancel}
          </Button>
          <Button variant="primary" disabled={!to || passing.isLoading} onClick={() => void go()}>
            {c.question.passGo}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3" data-testid="hub-draft-pass-dialog">
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-typography-700">{c.question.passWho}</span>
          <Select
            aria-label={c.question.passWho}
            value={to || NONE}
            onValueChange={v => setTo(v === NONE ? "" : v)}
            options={[
              { value: NONE, label: c.question.passPick },
              ...(people ?? []).map(p => ({
                value: String(p.userId),
                label: p.name ?? `#${p.userId}`,
              })),
            ]}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-typography-700">{c.question.passNote}</span>
          <Textarea value={note} maxLength={500} rows={2} onChange={e => setNote(e.target.value)} />
        </label>
      </div>
    </Dialog>
  );
};

/** 12-24 (drawing 7): what the agent asked and who it waits on, waiting ones first. Mine are above. */
const Answers: React.FC<{ draft: HubGeneratedDraft }> = ({ draft }) => {
  const asked = draft.questions.filter(q => !(q.mine && q.status === "asked"));
  if (!asked.length) return null;
  const waiting = asked.filter(q => q.status === "asked");
  const rows = [...waiting, ...asked.filter(q => q.status !== "asked")];
  return (
    <section className="flex flex-col">
      <h3 className="m-0 text-base font-semibold text-typography-900">{c.draft.answers}</h3>
      {!!draft.waitingDecisionId && waiting.length > 0 && (
        <p className="m-0 pt-1 text-sm text-typography-700">{c.draft.noWait}</p>
      )}
      {rows.map(q => (
        <div
          key={q.id}
          className="mt-3 flex flex-col gap-1.5 border-0 border-t border-solid border-border-light pt-3 text-sm"
          data-testid="hub-draft-answer"
        >
          <span
            className={`self-start px-2 py-0.5 text-xs ${
              q.answer
                ? "bg-success-50 text-success-700"
                : q.status === "expired"
                  ? "bg-gray-100 text-typography-700"
                  : "bg-warning-50 text-warning-700"
            }`}
          >
            {q.answer
              ? c.draft.answered
              : q.status === "expired"
                ? c.draft.expired
                : c.draft.waitingOn(q.waitingOn.map(w => w.name ?? `#${w.userId}`).join(", "))}
          </span>
          <span className="font-semibold text-typography-900">{q.text}</span>
          {q.answer && (
            <span className="text-typography-700">
              {`${q.answer.name ? `${q.answer.name}: ` : ""}${q.answer.text}`}
            </span>
          )}
        </div>
      ))}
    </section>
  );
};

/** The product owners' decision, while the draft waits on them (only an owner can decide). */
const Decide: React.FC<{ decisionId: string }> = ({ decisionId }) => {
  const { data } = useGetHubOwnerDecisionQuery(decisionId);
  const [dialog, setDialog] = useState<"accept" | "reject" | null>(null);
  if (!data?.canDecide) return null;
  return (
    <section className="contents flex-col gap-2 md:flex" data-testid="hub-generated-decide">
      <div className="order-1 sticky top-0 z-10 flex flex-wrap gap-2 border-0 border-b border-solid border-border-light bg-white px-4 py-3 md:static md:order-none md:border-b-0 md:p-0">
        <Button variant="primary" size="sm" onClick={() => setDialog("accept")}>
          {c.decide.accept}
        </Button>
        <Button variant="secondary" size="sm" onClick={() => setDialog("reject")}>
          {c.decide.reject}
        </Button>
      </div>
      {dialog === "accept" && <DraftAcceptDialog id={decisionId} onClose={() => setDialog(null)} />}
      {dialog === "reject" && <DraftRejectDialog id={decisionId} onClose={() => setDialog(null)} />}
    </section>
  );
};

/** `stay`: opened from the card in Decisions, which moves on to the next one by itself. */
export const DraftAcceptDialog: React.FC<{ id: string; onClose: () => void; stay?: boolean }> = ({
  id,
  onClose,
  stay,
}) => {
  const { people, person, setPerson, labelOf } = useAcceptPerson();
  const [accept, accepting] = useAcceptHubOwnerDecisionMutation();
  const navigate = useNavigate();
  const go = async () => {
    if (!person || accepting.isLoading) return;
    try {
      const out = await accept({ id, assignee: "person", assigneeUserId: Number(person) }).unwrap();
      toast.success(c.decide.acceptedTo(out.code));
      if (stay) onClose();
      else navigate(hubPath.opportunity(out.code));
    } catch (e) {
      toast.error(hubErrorMessage(e, c.question.failed));
      onClose();
    }
  };
  return (
    <Dialog
      open
      title={c.decide.acceptTitle}
      size="sm"
      onOpenChange={o => {
        if (!o) onClose();
      }}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {c.question.cancel}
          </Button>
          <Button
            variant="primary"
            disabled={!person || accepting.isLoading}
            onClick={() => void go()}
          >
            {accepting.isLoading ? c.decide.accepting : c.decide.acceptGo}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3" data-testid="hub-generated-accept">
        <p className="m-0 text-sm text-typography-900">{c.decide.acceptWho}</p>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-typography-700">{c.decide.personPick}</span>
          <Select
            aria-label={c.decide.personPick}
            value={person || NONE}
            onValueChange={v => setPerson(v === NONE ? "" : v)}
            options={[
              { value: NONE, label: c.decide.personPlaceholder },
              ...people.map(p => ({ value: String(p.userId), label: labelOf(p) })),
            ]}
          />
        </label>
        <p className="m-0 text-xs text-typography-700">{c.decide.firstWins}</p>
      </div>
    </Dialog>
  );
};

export const DraftRejectDialog: React.FC<{ id: string; onClose: () => void }> = ({
  id,
  onClose,
}) => {
  const [feedback, setFeedback] = useState("");
  const [reject, rejecting] = useRejectHubOwnerDecisionMutation();
  const navigate = useNavigate();
  const ready = feedback.trim().length >= 3;
  const go = async () => {
    if (!ready || rejecting.isLoading) return;
    try {
      await reject({ id, feedback: feedback.trim() }).unwrap();
      toast.success(c.decide.rejected);
      navigate(hubPath.needsYou());
    } catch (e) {
      toast.error(hubErrorMessage(e, c.question.failed));
      onClose();
    }
  };
  return (
    <Dialog
      open
      title={c.decide.rejectTitle}
      size="sm"
      onOpenChange={o => {
        if (!o) onClose();
      }}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {c.question.cancel}
          </Button>
          <Button
            variant="danger"
            disabled={!ready || rejecting.isLoading}
            onClick={() => void go()}
          >
            {rejecting.isLoading ? c.decide.rejecting : c.decide.rejectGo}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3" data-testid="hub-generated-reject">
        <p className="m-0 text-sm text-typography-900">{c.decide.rejectBody}</p>
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-semibold">{c.decide.feedback}</span>
          <Textarea
            value={feedback}
            maxLength={2000}
            rows={4}
            onChange={e => setFeedback(e.target.value)}
          />
        </label>
      </div>
    </Dialog>
  );
};
