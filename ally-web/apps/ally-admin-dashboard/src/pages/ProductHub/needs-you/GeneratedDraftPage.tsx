import React, { useId, useState } from "react";

import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";

import { hubErrorMessage, useGetHubPeopleOptionsQuery } from "@api/productHub";
import {
  type HubGeneratedDraft,
  useAnswerHubDraftQuestionMutation,
  useGetHubDraftPassOptionsQuery,
  useGetHubGeneratedDraftQuery,
  usePassHubDraftQuestionMutation,
} from "@api/productHubGenerator";
import {
  useAcceptHubOwnerDecisionMutation,
  useGetHubOwnerDecisionQuery,
  useRejectHubOwnerDecisionMutation,
} from "@api/productHubOwnerDecisions";

import { hubAgentCopy, shortDate } from "../copy";
import { Button } from "../HubButton";
import { Modal } from "../HubControls";
import { HubQueryState } from "../hubLive";
import { hubPath } from "../hubRoutes";
import { draftQuestionWhy } from "./decisionRows";

const c = hubAgentCopy;
const field = "min-h-10 border border-solid border-border-light bg-white px-2 text-sm";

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
 * or pass it on), what the draft cites, the answers so far, and, while it waits on the product
 * owners, Accept (a person leads it) and Reject (a reason is required).
 */
export const GeneratedDraftPage: React.FC = () => {
  const { id = "" } = useParams();
  const query = useGetHubGeneratedDraftQuery(id, { skip: !id });
  const draft = query.data;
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
                {draft.reviewer?.remark && (
                  <p
                    className="m-0 border border-l-4 border-solid border-border-light border-l-warning-600 px-4 py-3 text-sm"
                    data-testid="hub-draft-remark"
                  >
                    {draft.reviewer.remark}
                  </p>
                )}
                {draft.questions
                  .filter(q => q.mine)
                  .map(q => (
                    <QuestionCard key={q.id} draftId={draft.id} question={q} />
                  ))}
                {!draft.case && <Evidence draft={draft} />}
                <Answers draft={draft} />
              </div>
            </aside>
          </>
        )}
      </HubQueryState>
    </main>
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
          {c.draft.proposedBy(shortDate(draft.createdAt) ?? "", draft.case?.typeName ?? null)}
        </p>
        {draft.summary && <p className="m-0 pb-2 text-sm leading-relaxed">{draft.summary}</p>}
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
              <h3 className="m-0 text-sm font-semibold">{cr.label}</h3>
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
  const backing = (key: string) =>
    new Set(draft.claims.filter(x => x.section === key).flatMap(x => x.signalRefs)).size;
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
          {c.draft.proposed(shortDate(draft.createdAt) ?? "")}
        </p>
        <UserStories draft={draft} />
        {keys.map(k => {
          const n = backing(k);
          return (
            <section
              key={k}
              data-testid="hub-generated-section"
              className="flex flex-col gap-1.5 border-0 border-b border-solid border-border-light py-3 last:border-b-0"
            >
              <div className="flex gap-2">
                <h3 className="m-0 flex-1 text-sm font-semibold">{c.draft.sections[k] ?? k}</h3>
                <span className={`text-xs ${n ? "text-typography-700" : "text-warning-600"}`}>
                  {n ? c.draft.sources(n) : c.draft.noSource}
                </span>
              </div>
              <p className="m-0 whitespace-pre-wrap text-sm leading-relaxed text-typography-900">
                {draft.prd[k]}
              </p>
            </section>
          );
        })}
        <ExistingAndLeftOut draft={draft} />
      </article>
    </div>
  );
};

export const QuestionCard: React.FC<{
  draftId: string;
  question: HubGeneratedDraft["questions"][number];
}> = ({ draftId, question: q }) => {
  const id = useId();
  const [chosen, setChosen] = useState<number | null>(null);
  const [text, setText] = useState("");
  const [passing, setPassing] = useState(false);
  const [answer, answering] = useAnswerHubDraftQuestionMutation();
  const ready = chosen !== null || text.trim().length > 0;
  const send = async () => {
    if (!ready || answering.isLoading) return;
    try {
      const out = await answer({
        draftId,
        questionId: q.id,
        ...(chosen !== null ? { chosen } : {}),
        ...(text.trim() ? { text: text.trim() } : {}),
      }).unwrap();
      toast.success(out.sentToOwners ? c.question.sentToOwners : c.question.sent);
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
      {q.proposedAnswers.length > 0 && (
        <fieldset className="m-0 flex flex-col gap-1 border-0 p-0">
          <legend className="pb-1 text-xs text-typography-700">{c.question.pick}</legend>
          {q.proposedAnswers.map((a, i) => (
            <label key={a} className="flex min-h-10 cursor-pointer items-center gap-2 text-sm">
              <input
                type="radio"
                name={`${id}-answer`}
                checked={chosen === i}
                onChange={() => setChosen(i)}
              />
              {a}
            </label>
          ))}
        </fieldset>
      )}
      <label className="flex flex-col gap-1 text-sm">
        <span className="text-xs text-typography-700">
          {q.proposedAnswers.length ? c.question.own : c.question.ownOnly}
        </span>
        <textarea
          data-testid="hub-draft-answer-text"
          value={text}
          maxLength={2000}
          rows={3}
          onChange={e => setText(e.target.value)}
          className="border border-solid border-border-light p-2 text-sm"
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <Button
          kind="primary"
          size="sm"
          disabled={!ready || answering.isLoading}
          onClick={() => void send()}
        >
          {answering.isLoading ? c.question.sending : c.question.send}
        </Button>
        <Button kind="tertiary" size="sm" onClick={() => setPassing(true)}>
          {c.question.pass}
        </Button>
      </div>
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
    <Modal
      open
      modalHeading={c.question.passTitle}
      primaryButtonText={c.question.passGo}
      secondaryButtonText={c.question.cancel}
      primaryButtonDisabled={!to || passing.isLoading}
      onRequestSubmit={() => void go()}
      onRequestClose={onClose}
      size="sm"
    >
      <div className="flex flex-col gap-3" data-testid="hub-draft-pass-dialog">
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-typography-700">{c.question.passWho}</span>
          <select value={to} onChange={e => setTo(e.target.value)} className={field}>
            <option value="">{c.question.passPick}</option>
            {(people ?? []).map(p => (
              <option key={p.userId} value={String(p.userId)}>
                {p.name ?? `#${p.userId}`}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-typography-700">{c.question.passNote}</span>
          <textarea
            value={note}
            maxLength={500}
            rows={2}
            onChange={e => setNote(e.target.value)}
            className="border border-solid border-border-light p-2 text-sm"
          />
        </label>
      </div>
    </Modal>
  );
};

/** A web source's link: http(s) only, never a script or a malformed address. */
const webLink = (sourceRef: string): { href: string; host: string } | null => {
  if (!sourceRef.startsWith("web:")) return null;
  try {
    const url = new URL(sourceRef.slice(4));
    return url.protocol === "https:" || url.protocol === "http:"
      ? { href: url.href, host: url.hostname }
      : null;
  } catch {
    return null;
  }
};

const Evidence: React.FC<{ draft: HubGeneratedDraft }> = ({ draft }) => {
  if (!draft.signals.length) return null;
  return (
    <details data-testid="hub-draft-evidence">
      <summary className="cursor-pointer text-sm text-primary-500">
        {c.draft.why} ({draft.signals.length})
      </summary>
      <ul className="m-0 flex list-none flex-col border-0 border-t border-solid border-border-light p-0">
        {draft.signals.map(s => {
          const line = s.note?.body ?? s.quote ?? "";
          const who = s.note?.authorName;
          return (
            <li
              key={s.ref}
              data-testid="hub-draft-signal"
              className="flex gap-3 border-0 border-b border-solid border-border-light py-1.5 text-sm"
            >
              <span className="w-24 flex-none text-typography-700">
                {c.draft.sourceKinds[s.source] ?? s.source}
              </span>
              <span className="min-w-0 flex-1 break-words">
                {who ? `${who}: ` : ""}
                {line ? `“${line.slice(0, 240)}”` : ""}
                {s.source === "web" && webLink(s.sourceRef) && (
                  <a
                    href={webLink(s.sourceRef)!.href}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="ml-1 text-primary-500"
                  >
                    {webLink(s.sourceRef)!.host}
                  </a>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </details>
  );
};

const Answers: React.FC<{ draft: HubGeneratedDraft }> = ({ draft }) => {
  if (!draft.questions.length) return null;
  return (
    <section className="flex flex-col gap-2">
      <h3 className="m-0 text-sm font-semibold">{c.draft.answers}</h3>
      {draft.questions.map(q => (
        <div key={q.id} className="flex flex-col gap-0.5 text-sm" data-testid="hub-draft-answer">
          <span className="font-medium text-typography-900">{q.text}</span>
          <span className="text-typography-700">
            {q.answer
              ? `${q.answer.name ?? ""}${q.answer.name ? ": " : ""}${q.answer.text}`
              : q.status === "expired"
                ? c.draft.expired
                : c.draft.waitingOn(q.waitingOn.map(w => w.name ?? `#${w.userId}`).join(", "))}
          </span>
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
        <Button kind="primary" size="sm" onClick={() => setDialog("accept")}>
          {c.decide.accept}
        </Button>
        <Button kind="tertiary" size="sm" onClick={() => setDialog("reject")}>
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
  const [person, setPerson] = useState("");
  const { data: people } = useGetHubPeopleOptionsQuery();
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
    <Modal
      open
      modalHeading={c.decide.acceptTitle}
      primaryButtonText={accepting.isLoading ? c.decide.accepting : c.decide.acceptGo}
      secondaryButtonText={c.question.cancel}
      primaryButtonDisabled={!person || accepting.isLoading}
      onRequestSubmit={() => void go()}
      onRequestClose={onClose}
      size="sm"
    >
      <div className="flex flex-col gap-3" data-testid="hub-generated-accept">
        <p className="m-0 text-sm text-typography-900">{c.decide.acceptWho}</p>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-typography-700">{c.decide.personPick}</span>
          <select value={person} onChange={e => setPerson(e.target.value)} className={field}>
            <option value="">{c.decide.personPlaceholder}</option>
            {(people ?? []).map(p => (
              <option key={p.userId} value={String(p.userId)}>
                {p.name ?? `#${p.userId}`}
              </option>
            ))}
          </select>
        </label>
        <p className="m-0 text-xs text-typography-700">{c.decide.firstWins}</p>
      </div>
    </Modal>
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
    <Modal
      open
      danger
      modalHeading={c.decide.rejectTitle}
      primaryButtonText={rejecting.isLoading ? c.decide.rejecting : c.decide.rejectGo}
      secondaryButtonText={c.question.cancel}
      primaryButtonDisabled={!ready || rejecting.isLoading}
      onRequestSubmit={() => void go()}
      onRequestClose={onClose}
      size="sm"
    >
      <div className="flex flex-col gap-3" data-testid="hub-generated-reject">
        <p className="m-0 text-sm text-typography-900">{c.decide.rejectBody}</p>
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-semibold">{c.decide.feedback}</span>
          <textarea
            value={feedback}
            maxLength={2000}
            rows={4}
            onChange={e => setFeedback(e.target.value)}
            className="border border-solid border-border-light p-2 text-sm"
          />
        </label>
      </div>
    </Modal>
  );
};
