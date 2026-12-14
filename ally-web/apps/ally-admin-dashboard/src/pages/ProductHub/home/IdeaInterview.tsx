import React, { useId, useState } from "react";

import { Link } from "react-router-dom";
import { toast } from "sonner";

import { InlineLoading } from "@ally-ui-mono/ui-shared";
import { hubErrorMessage, isHubConflict } from "@api/productHub";
import {
  type HubComposerResult,
  type HubComposerTurn,
  useGetHubComposerTurnsQuery,
  useUndoHubComposerActionMutation,
} from "@api/productHubFrontDoor";
import {
  type HubIdea,
  type HubSimilar,
  useHubIdeaActionMutation,
  useLinkHubIdeaMutation,
  useStartHubIdeaFromChatMutation,
} from "@api/productHubIdeas";
import {
  type HubInterview,
  type HubPassedCard,
  type HubQuestionCard,
  type HubStrategyConflict,
  useAcceptHubOpportunityMutation,
  useAnswerHubQuestionMutation,
  useGetHubInterviewQuery,
  useNotSureHubQuestionMutation,
  useSkipHubQuestionMutation,
  useStartHubInterviewMutation,
  useRefreshHubIdea,
  useTakeBackHubQuestionMutation,
} from "@api/productHubInterview";
import {
  useAnswerHeldQuestionMutation,
  useNotSureHeldQuestionMutation,
} from "@api/productHubNeedsYou";
import { useGetHubOpportunityQuery } from "@api/productHubRoadmap";

import { AgentReply } from "./AgentReply";
import { cardPrimary, DecisionCard, type DecisionDraft } from "../components/DecisionCard";
import { LeaderDecisionCard } from "../components/DecisionCardLeader";
import {
  answerFirstCopy as af,
  decisionCardCopy as dc,
  historyCopy as hc,
  homeCopy,
  interviewCopy as c,
  liveCopy,
  needsYouCopy,
  roadmapCopy as rc,
  shellCopy,
  shortDate,
} from "../copy";
import { useHintOnce } from "./useHintOnce";
import { HUB_WATCH_MS, HubLoadFailed, hubWatch, isNotFound, useSettling } from "../hubLive";
import { hubPath } from "../hubRoutes";
import { PassPanel } from "../needs-you/PassPanels";
import { useHubSignedIn } from "../useHubSignedIn";
import {
  answerOf,
  cardOptions,
  firstDraft as firstQuestionDraft,
  RoundAllAtOnce,
  ResearchStrip,
  RoundOneByOne,
  WorkedOut,
} from "./AnswerFirst";
import { useSendFromComposer } from "./composerSend";
import { HubComposerBox, appendSpoken } from "./HubComposerBox";
import {
  AskedLine,
  AskedMidRound,
  byAsked,
  focusRound,
  HistoryRow,
  roundNote,
  roundsOf,
  SentRoundBlock,
} from "./InterviewHistory";
import { OpportunityChatComposer } from "./OpportunityChat";
import { ResearchLive } from "./ResearchLive";

const p = needsYouCopy.idea;
const homeSend = homeCopy.send;

const linkButton =
  "border-0 bg-transparent p-0 text-sm text-primary-500 underline-offset-2 hover:underline disabled:opacity-50";
const secondaryButton =
  "min-h-9 border border-border-light bg-white px-4 text-sm text-typography-900 hover:bg-gray-50 disabled:opacity-50";
const agentBubble =
  "max-w-[85%] self-start whitespace-pre-wrap border border-border-light bg-white px-4 py-3 text-md leading-normal text-typography-900";
const ownBubble =
  "max-w-[85%] self-end whitespace-pre-wrap bg-primary-500 px-4 py-3 text-md leading-normal text-white";

/** While a pass runs, check back every few seconds; the card appears when it's ready. */
export const POLL_MS = 4000;

/**
 * After the last needed piece locks, how many times the page re-reads the idea (every POLL_MS)
 * waiting for its Opportunity before it says so plainly, instead of waiting silently.
 */
export const BECOMING_TRIES = 4;

/** "2 h ago" → "2 h": how long something has waited. */
const waited = (iso: string | null) => needsYouCopy.ago(iso).replace(/ ago$/, "");

/**
 * Whether what's left waits on someone else: a card passed to them, a conflict with the strategy
 * owner, or a decision with the product owner. Their answer starts a pass in the background.
 */
const waitsOnOthers = (data: HubInterview) =>
  (data.passed ?? []).some(k => !k.sentBack) ||
  (data.conflicts ?? []).some(
    k => CONFLICT_WAITING.includes(k.status) && k.status !== "not_filed",
  ) ||
  (data.betDecisions ?? []).some(k => k.status === "open");

/**
 * The interview, polled while a pass runs [FP-3136], and for a short while after one finishes:
 * the next piece's pass starts a moment later (audit 12-10 #1). While it waits on someone else, a
 * slow poll and a read on focus bring their answer in (#2).
 */
export const useInterview = (ideaId: string, skip = false) => {
  const [poll, setPoll] = useState(0);
  const result = useGetHubInterviewQuery(ideaId, {
    ...hubWatch(false),
    pollingInterval: poll,
    // Prod E2E 12-11: a tab that loaded in the background never polled again (RTK's "focused"
    // stayed false), so the research spinner hung until a reload. The fast poll runs only while a
    // pass runs or settles, so it keeps going unfocused; the slow watch still pauses.
    skipPollingIfUnfocused: poll !== POLL_MS,
    skip,
  });
  const working = !!result.data?.working;
  const settling = useSettling(working);
  const watching = !!result.data && waitsOnOthers(result.data);
  // The next read's pace, set while rendering (not in an effect) from what this read says.
  const pace = working || settling ? POLL_MS : watching ? HUB_WATCH_MS : 0;
  if (pace !== poll) setPoll(pace);
  return { ...result, settling };
};

/**
 * A conflict holds its check until the strategy owner decides; Not sure and Skip keep it held
 * (ally-be `CONFLICT_WAITING`, chunk 09).
 */
export const CONFLICT_WAITING: string[] = ["open", "not_filed", "not_sure", "skipped"];

/** Checks still to settle: the case's checks less those met. */
export const checksLeft = (data: HubInterview | undefined) =>
  data?.piece ? Math.max(0, data.piece.checks - data.piece.met) : 0;

/**
 * The waiting question as the latest message in the chat (chunk 06, chunk 10f: the interview is one
 * chat), drawn as the shared decision card (board A): the quick picks are option rows with the
 * best guess Recommended and picked, the box takes own words, and one Confirm sends. Not sure sends
 * what's in the box as its note, Skip asks the next one, and Pass to… sends it to someone who knows
 * (chunk 07). "Why I'm asking" is the hint under the question. The composer stays for chat.
 */
const QuestionMessage: React.FC<{
  ideaId: string;
  card: HubQuestionCard & { passFirst?: boolean };
  /** "Pass to Priya" when someone is suggested; "Pass to…" otherwise. */
  passLabel?: string;
}> = ({ ideaId, card, passLabel = p.passTo }) => {
  const [passing, setPassing] = useState(false);
  const [answer, answering] = useAnswerHubQuestionMutation();
  const [notSure, sendingNotSure] = useNotSureHubQuestionMutation();
  const [skip, skipping] = useSkipHubQuestionMutation();
  const busy = answering.isLoading || sendingNotSure.isLoading || skipping.isLoading;
  const fail = (e: unknown) => toast.error(hubErrorMessage(e, c.failed));
  const questionId = card.id;
  const settles = card.checks.map(k => k.label.toLowerCase()).join(", ");
  const options = cardOptions(card);
  const [draft, setDraft] = useState<DecisionDraft>(() => firstQuestionDraft(card));

  return (
    <div
      className="flex w-full max-w-[85%] flex-col gap-2 self-start"
      data-testid="product-hub-question"
    >
      <DecisionCard
        kind={card.format === "confirm" ? "confirm" : "question"}
        testId="question-card"
        ariaLabel={c.title}
        context={
          settles ? (
            <>
              {c.toSettle} <strong className="font-semibold text-typography-900">{settles}</strong>
            </>
          ) : null
        }
        question={<span className="whitespace-pre-wrap">{card.text}</span>}
        hint={
          <>
            {c.whyAsking} {card.why}
          </>
        }
        before={
          <>
            {card.passFirst && (
              <div className="flex flex-wrap items-center gap-3 border-l-4 border-warning-200 bg-warning-50 px-3 py-2 text-sm">
                <span className="text-typography-900">{p.passFirst}</span>
              </div>
            )}
            {card.researchNote && card.format !== "confirm" && (
              <div className="border-l-4 border-primary-500 bg-background-secondary px-3 py-2 text-sm">
                <span className="font-semibold text-typography-900">{c.found}: </span>
                <span className="text-typography-900">{card.researchNote}</span>
              </div>
            )}
          </>
        }
        options={options}
        multi={!!card.multi && card.format !== "confirm"}
        draft={draft}
        onDraft={setDraft}
        box={options.length ? dc.somethingElse : dc.freePlaceholder}
        busy={busy}
        after={passing && <PassPanel questionId={questionId} onCancel={() => setPassing(false)} />}
        primary={{
          label: d =>
            card.format === "confirm"
              ? dc.confirm
              : options.length
                ? dc.confirmN(Math.max(d.picked.length + (d.own.trim() ? 1 : 0), 1))
                : dc.confirm,
          ready: d => !!answerOf(card, d),
          onConfirm: d => {
            const out = answerOf(card, d);
            if (out)
              void answer({ ideaId, questionId, ...out })
                .unwrap()
                .catch(fail);
          },
        }}
        moves={[
          !passing && {
            label: card.passFirst ? p.passTo : passLabel,
            tone: "link",
            onSelect: () => setPassing(true),
          },
          {
            label: c.notSure,
            onSelect: () =>
              void notSure({ ideaId, questionId, note: draft.own.trim() || undefined })
                .unwrap()
                .catch(fail),
          },
          {
            label: c.skip,
            onSelect: () => void skip({ ideaId, questionId }).unwrap().catch(fail),
          },
        ]}
      />
    </div>
  );
};

/** One earlier card in the conversation: the question, then how it was answered. */
const Exchange: React.FC<{ card: HubQuestionCard; compact?: boolean }> = ({
  card,
  compact = false,
}) => {
  // Chunk 10q (board: Answer first · Options): inside the Hub's reply on Home, an answered card is
  // one line, "Answered: …"; the question it answered is on hover.
  if (compact && card.status !== "withdrawn")
    return (
      <div
        data-testid="answered-line"
        title={card.text}
        className="border-0 border-t border-solid border-border-light px-4 py-2 text-sm text-typography-700"
      >
        {card.status === "answered" ? (
          <>
            {af.answered}{" "}
            <strong className="font-semibold text-typography-900">{card.answer}</strong>
          </>
        ) : (
          <>
            {c.status[card.status] ?? card.status}
            {card.answer ? ` · ${card.answer}` : ""}
          </>
        )}
        {card.answeredBy?.name ? ` · ${p.answeredBy(card.answeredBy.name)}` : ""}
      </div>
    );
  if (card.status === "withdrawn")
    return (
      <div className={`${agentBubble} text-typography-700`}>
        <s>{card.text}</s> <span className="text-xs">· {c.status.withdrawn}</span>
      </div>
    );
  const by = card.answeredBy?.name;
  return (
    <>
      <div className={agentBubble}>{card.text}</div>
      {card.status === "answered" && card.answer ? (
        <div className={ownBubble}>
          <span className={by ? "mb-1 block text-xs text-white/80" : "sr-only"}>
            {by ? c.answeredBy(by) : `${c.you}:`}
          </span>
          {card.answer}
        </div>
      ) : (
        <div className="self-end text-sm text-typography-700">
          {c.status[card.status] ?? card.status}
          {card.answer ? ` · ${card.answer}` : ""}
          {by ? ` · ${p.answeredBy(by)}` : ""}
        </div>
      )}
    </>
  );
};

/** A card out with someone else (chunk 07), in its place in the conversation. */
const OutWithSomeone: React.FC<{ card: HubPassedCard }> = ({ card }) => (
  <div
    data-testid="product-hub-passed"
    className="flex max-w-[85%] flex-wrap items-baseline gap-x-3 self-start border border-dashed border-gray-400 bg-white px-4 py-2.5 text-sm"
  >
    <span className="text-typography-900">{card.text}</span>
    <span className="text-typography-700">
      {c.passedTo(card.holder.name ?? "someone", waited(card.heldSince))}
    </span>
  </div>
);

/**
 * A conflict with the strategy (chunk 09), in its place in the conversation: the interview asked
 * the strategy owner instead of arguing it, and says what came back.
 */
const ConflictLine: React.FC<{ conflict: HubStrategyConflict }> = ({ conflict: k }) => {
  const owner = k.strategyOwner ?? c.strategyOwner;
  const statement = k.statement;
  if (k.status === "answered")
    return (
      <div
        data-testid="product-hub-conflict"
        className="flex max-w-[85%] flex-col gap-1 self-start border border-border-light bg-white px-4 py-2.5 text-sm"
      >
        <span className="text-typography-700">“{statement}”</span>
        <span className="text-typography-900">
          <strong className="font-semibold">{c.conflictAnswered(owner)}</strong> {k.answer}
        </span>
      </div>
    );
  const line =
    k.status === "open"
      ? c.conflictAsked(owner, statement, waited(k.createdAt))
      : k.status === "not_filed"
        ? c.conflictNotFiled(statement)
        : k.status === "withdrawn"
          ? c.conflictWithdrawn
          : c.conflictUndecided(owner);
  return (
    <div
      data-testid="product-hub-conflict"
      className="flex max-w-[85%] items-baseline gap-2 self-start border border-dashed border-gray-400 bg-white px-4 py-2.5 text-sm text-typography-700"
    >
      {line}
    </div>
  );
};

/** Where the conversation moves to another piece (chunk 09). */
const PieceDivider: React.FC<{ name: string }> = ({ name }) => (
  <div
    role="separator"
    aria-label={c.pieceDivider(name)}
    className="flex items-center gap-3 text-xs font-semibold text-typography-700"
  >
    <span className="h-px flex-1 bg-border-light" />
    {c.pieceDivider(name)}
    <span className="h-px flex-1 bg-border-light" />
  </div>
);

/**
 * A card that came back, as the shared card (board A, "Passed or sent-back question"): the options
 * as asked, own words in the box; the owner answers it here, says Not sure, or passes it again.
 */
const SentBack: React.FC<{ card: HubPassedCard }> = ({ card }) => {
  const [passing, setPassing] = useState(false);
  const [answer, answering] = useAnswerHeldQuestionMutation();
  const [notSure, sendingNotSure] = useNotSureHeldQuestionMutation();
  const busy = answering.isLoading || sendingNotSure.isLoading;
  const fail = (e: unknown) => toast.error(hubErrorMessage(e, c.failed));
  const options = cardOptions(card);
  const [draft, setDraft] = useState<DecisionDraft>(() => firstQuestionDraft(card));
  const ago = waited(card.heldSince);
  return (
    <DecisionCard
      kind="question"
      testId="product-hub-sent-back"
      context={card.holder.name ? dc.held.sentBackBy(card.holder.name) : p.sentBack}
      age={ago || null}
      question={card.text}
      options={options}
      multi={!!card.multi && card.format !== "confirm"}
      draft={draft}
      onDraft={setDraft}
      box={options.length ? dc.somethingElse : c.answerPlaceholder}
      busy={busy}
      after={passing && <PassPanel questionId={card.id} onCancel={() => setPassing(false)} />}
      primary={{
        label: options.length ? dc.confirm : p.answerHere,
        ready: d => !!answerOf(card, d),
        onConfirm: d => {
          const out = answerOf(card, d);
          if (!out) return;
          void answer({ questionId: card.id, answer: out.answer })
            .unwrap()
            .then(() => toast.success(c.sent))
            .catch(fail);
        },
      }}
      moves={[
        !passing && { label: p.passAgain, tone: "link", onSelect: () => setPassing(true) },
        {
          label: c.notSure,
          onSelect: () =>
            void notSure({ questionId: card.id, note: draft.own.trim() || undefined })
              .unwrap()
              .catch(fail),
        },
      ]}
    />
  );
};

type StuckCheck = NonNullable<HubInterview["stuck"]>[number];

/**
 * One check asked twice: pass it to someone who knows (chunk 07), or take it back and answer it
 * yourself (chunk 10m), which the Pass panel also offers when nobody else can see the Hub. Taking
 * it back makes the interview ask it again; the owner answers in the chat as usual.
 */
const StuckRow: React.FC<{
  ideaId: string;
  check: StuckCheck;
  passing: boolean;
  onPassing: (on: boolean) => void;
}> = ({ ideaId, check, passing, onPassing }) => {
  const [takeBack, taking] = useTakeBackHubQuestionMutation();
  const askAgain = () =>
    takeBack({ ideaId, questionId: check.questionId, criterionKey: check.key })
      .unwrap()
      .then(() => {
        onPassing(false);
        toast.success(p.takenBack);
      })
      .catch(e => toast.error(hubErrorMessage(e, c.failed)));
  // The shared card (owner, 12-11: one look for everything waiting on you): the check's question,
  // then Ask me again · Pass to…. Its options come back when the interview asks it again.
  return (
    <li data-testid="product-hub-stuck-row" className="list-none">
      <DecisionCard
        kind="question"
        compact
        context={p.stuckContext(check.label)}
        question={check.text}
        options={[]}
        box={false}
        busy={taking.isLoading}
        primary={{ label: p.answerMyself, ready: () => true, onConfirm: () => void askAgain() }}
        moves={[{ label: p.passTo, tone: "link", onSelect: () => onPassing(!passing) }]}
        after={
          passing ? (
            <PassPanel
              questionId={check.questionId}
              onCancel={() => onPassing(false)}
              whenNobody={
                <button type="button" className={cardPrimary} onClick={() => void askAgain()}>
                  {p.answerMyself}
                </button>
              }
            />
          ) : null
        }
      />
    </li>
  );
};

/** Checks asked twice that still wait for someone who knows (chunk 07; take back, 10m). */
const Stuck: React.FC<{ ideaId: string; checks: NonNullable<HubInterview["stuck"]> }> = ({
  ideaId,
  checks,
}) => {
  const [open, setOpen] = useState<string | null>(null);
  if (!checks.length) return null;
  return (
    <section
      data-testid="product-hub-stuck"
      aria-labelledby="product-hub-stuck-title"
      className="flex flex-col gap-2"
    >
      <header className="flex flex-col gap-1">
        <h3 id="product-hub-stuck-title" className="m-0 text-sm font-semibold text-typography-900">
          {p.stuck}
        </h3>
        <p className="m-0 text-sm text-typography-700">{p.stuckWhat}</p>
      </header>
      <ul className="m-0 flex list-none flex-col gap-2 p-0">
        {checks.map(k => (
          <StuckRow
            key={k.key}
            ideaId={ideaId}
            check={k}
            passing={open === k.key}
            onPassing={on => setOpen(on ? k.key : null)}
          />
        ))}
      </ul>
    </section>
  );
};

/** What research found without asking, each with its source, as one Hub message (chunk 10f). */
const Lookups: React.FC<{ data: HubInterview }> = ({ data }) => {
  const found = data.research.filter(r => r.outcome === "answered");
  if (!found.length) return null;
  return (
    <div data-testid="product-hub-lookups" className={agentBubble}>
      <div className="mb-1 text-xs text-typography-700">{c.lookedUpFirst}</div>
      <ul className="m-0 flex list-none flex-col gap-1 p-0">
        {found.map((r, i) => (
          <li key={i}>
            {r.text} <span className="text-xs text-typography-700">· {r.sourceLabel}</span>
          </li>
        ))}
      </ul>
    </div>
  );
};

/**
 * The quiet similar line (chunk 10f): the closest earlier idea not yet linked, with Link them and
 * Not related. Linking makes it evidence; Not related hides it here.
 */
const SimilarLine: React.FC<{ ideaId: string; similar: HubSimilar[] }> = ({ ideaId, similar }) => {
  const [link, { isLoading }] = useLinkHubIdeaMutation();
  const [hidden, setHidden] = useState<string | null>(null);
  const [linked, setLinked] = useState<string | null>(null);
  const s = similar.find(x => x.id === linked) ?? similar.find(x => !x.linked && x.id !== hidden);
  if (!s) return null;
  const who = s.mine ? c.similarYou : (s.ownerName ?? homeCopy.someone);
  return (
    <div
      data-testid="product-hub-similar-line"
      className="max-w-[85%] self-start px-0.5 py-1.5 text-sm text-typography-700"
    >
      {c.similarLine(who, shortDate(s.createdAt) ?? "")} “{s.title}”.{" "}
      {linked ? (
        <span className="text-success-600">{c.linkedThem}</span>
      ) : (
        <>
          <button
            type="button"
            className={linkButton}
            disabled={isLoading}
            onClick={() =>
              link({ id: ideaId, linkedId: s.id })
                .unwrap()
                .then(() => setLinked(s.id))
                .catch(e => toast.error(hubErrorMessage(e, c.linkFailed)))
            }
          >
            {c.linkThem}
          </button>
          {" · "}
          <button
            type="button"
            className={`${linkButton} text-typography-700`}
            onClick={() => setHidden(s.id)}
          >
            {c.notRelated}
          </button>
        </>
      )}
    </div>
  );
};

/**
 * The end of the thread once the idea is an Opportunity: where it is on the Roadmap, who acts next
 * (the viewer choosing its leader, someone else choosing, or who leads it) and one way through.
 */
const OpportunityClosing: React.FC<{ code: string }> = ({ code }) => {
  const { data: o } = useGetHubOpportunityQuery(code);
  const l = o?.leader;
  const who = !l
    ? null
    : l.current
      ? c.ledBy(l.current.name ?? "Someone")
      : l.canChoose && !l.asBackup
        ? c.youChooseLeader
        : l.decider.name
          ? c.theyChooseLeader(l.decider.name)
          : c.someoneChoosesLeader;
  return (
    <section
      data-testid="idea-opportunity-closing"
      aria-label={c.allLocked}
      className="flex flex-col gap-2 border border-l-4 border-solid border-success-100 border-l-success-400 bg-white px-[18px] py-4"
    >
      <p className="m-0 text-xs font-semibold text-success-600">{c.allLocked}</p>
      <p className="m-0 text-xl font-medium text-typography-900">
        {c.nowOpportunity} <strong className="font-semibold">{code}</strong>
      </p>
      {who && <p className="m-0 text-sm text-typography-700">{who}</p>}
      {/* Audit row 9: when the reader chooses, Pick a leader is here, not behind a link. */}
      {o && l && !l.current && l.canChoose && (
        <LeaderDecisionCard
          code={code}
          title={o.title}
          why={l.asBackup ? rc.leader.asBackup : (rc.leader.why[l.decider.reason] ?? null)}
          testId="closing-leader-card"
        />
      )}
      <div className="mt-1 flex flex-wrap items-center gap-3">
        <Link
          to={hubPath.opportunity(code)}
          className="flex min-h-10 items-center bg-primary-500 px-4 text-sm text-white no-underline hover:bg-primary-600"
        >
          {c.openOpportunity(code)}
        </Link>
        <span className="text-sm text-typography-700">{c.rowNowOpens}</span>
      </div>
    </section>
  );
};

/**
 * Chunk 10s: the codes owners accepted on this page visit, by idea, so the chat ends with the
 * Opportunity at once, before the idea's own read brings its code.
 */
const acceptedCodes = new Map<string, string>();

/** Forget the codes accepted on this page visit (tests start from a fresh page). */
export const forgetAcceptedOpportunities = () => acceptedCodes.clear();

/**
 * Chunk 10s: every needed piece is agreed. The chat ends with the Hub asking the idea's owner to
 * make it an Opportunity: one Accept, and a line saying what happens [FP-2214, FP-1022]. Anyone
 * else reads that it waits for the owner. Not accepting leaves it as it is: the composer still
 * works. A 409 (a piece changed meanwhile) re-reads and says so.
 */
const ReadyToAccept: React.FC<{ ideaId: string; mine: boolean }> = ({ ideaId, mine }) => {
  const [accept, accepting] = useAcceptHubOpportunityMutation();
  const refresh = useRefreshHubIdea();
  const [code, setCode] = useState<string | null>(null);
  if (code) return <OpportunityClosing code={code} />;
  if (!mine)
    return (
      <HubLine>
        <span data-testid="idea-ready-waiting">{c.ready.waitingOnOwner}</span>
      </HubLine>
    );
  const onAccept = () =>
    accept(ideaId)
      .unwrap()
      .then(out => {
        acceptedCodes.set(ideaId, out.code);
        setCode(out.code);
      })
      .catch(e => {
        if (isHubConflict(e)) {
          refresh();
          toast.error(c.ready.changed);
        } else toast.error(hubErrorMessage(e, c.ready.failed));
      });
  return (
    <section
      data-testid="idea-ready"
      aria-label={c.ready.ask}
      className={`${agentBubble} flex flex-col gap-3`}
    >
      <p className="m-0">{c.ready.ask}</p>
      <div className="flex flex-col items-start gap-1.5">
        <div className="flex flex-wrap items-center gap-2">
          {/* 12-14: the draft opens beside the chat (a link, so it works from Home too). */}
          <Link
            to={`${hubPath.idea(ideaId)}?draft=1`}
            data-testid="idea-ready-review"
            className="inline-flex min-h-10 items-center border border-solid border-border-medium bg-white px-3.5 text-sm text-typography-900 no-underline hover:bg-background-secondary"
          >
            {c.ready.reviewDraft}
          </Link>
          <button
            type="button"
            className={`${cardPrimary} min-h-10`}
            disabled={accepting.isLoading}
            onClick={() => void onAccept()}
          >
            {accepting.isLoading ? c.ready.accepting : c.ready.accept}
          </button>
        </div>
        <p className="m-0 text-sm text-typography-700">{c.ready.whatHappens}</p>
      </div>
    </section>
  );
};

/**
 * Where the interview stands after its last turn (chunk 10f): the one thing the chat ends with, and
 * what the composer under it may do. Only `question` takes a reply.
 */
type InterviewStatus =
  | { kind: "opportunity"; code: string }
  /** Every needed piece is locked, but the page doesn't have its Opportunity yet. */
  | { kind: "becoming"; piece: string }
  /**
   * Chunk 10s: every needed piece is agreed and the idea waits for its owner to make it an
   * Opportunity. `mine`: the reader is the owner, who may accept.
   */
  | { kind: "ready"; mine: boolean }
  | { kind: "locked"; piece: string; next?: string }
  | { kind: "question"; card: NonNullable<HubInterview["current"]> }
  /** `mine`: the reader is the one it waits on (a decision in Needs you, an answer in Strategy). */
  | {
      kind: "waiting";
      who: string;
      mine?: "decision" | "strategy";
      /**
       * It waits on another piece's decision while this piece is still open: the line says
       * which, and Start again works on what's open here meanwhile (12-11).
       */
      elsewhere?: string;
    }
  | { kind: "working" }
  | { kind: "passed"; who: string }
  | { kind: "stopped"; why: string }
  | { kind: "notUnderWay" };

/**
 * `opportunityCode`: the idea's Opportunity, as the idea page read it (null: none yet). Left out
 * (Home) when the caller doesn't read it, so the chat never waits on it there.
 */
const interviewStatus = (
  data: HubInterview,
  opportunityCode?: string | null,
  me: number | null = null,
  /** A pass finished a moment ago: another may follow on, so "nothing yet" isn't said yet. */
  settling = false,
): InterviewStatus => {
  const isMe = (id: number | null | undefined) => me !== null && id != null && id === me;
  if (data.waitingFor) return { kind: "notUnderWay" };
  // A needed section still to lock (an Opportunity has one only when someone added it).
  const toCome = (data.pieces ?? []).filter(x => x.needed === true && x.state !== "locked");
  // Chunk 10s: the code its owner's accept answered with, until the idea's own read has it.
  const accepted =
    data.ideaState === "opportunity" || data.opportunityReady
      ? acceptedCodes.get(data.ideaId)
      : undefined;
  const code = opportunityCode || accepted;
  if (
    (data.ideaState === "opportunity" || accepted) &&
    code &&
    !data.current &&
    !data.working &&
    toCome.length === 0
  )
    return { kind: "opportunity", code };
  // A pass still running keeps its status line, even once a poll sees the piece lock: what it
  // ends with (an Opportunity, the next piece) isn't known until it finishes.
  if (data.working && !data.current) return { kind: "working" };
  // Chunk 10s: every needed piece is agreed; it waits for its owner to accept in the chat.
  if (data.opportunityReady && data.ideaState === "in_interview" && !data.current)
    return { kind: "ready", mine: data.canAcceptOpportunity === true };
  // The last needed piece locked, and the idea is (or is about to be) an Opportunity the page
  // hasn't read yet: say so, and wait for it. An older ally-be (no `opportunityReady`) makes it one
  // by itself; a newer one only once its owner accepts.
  const needed = (data.pieces ?? []).filter(x => x.needed === true);
  if (
    opportunityCode !== undefined &&
    !opportunityCode &&
    !data.current &&
    data.piece?.state === "locked" &&
    toCome.length === 0 &&
    (data.ideaState === "opportunity" || (data.opportunityReady === undefined && needed.length > 0))
  )
    return { kind: "becoming", piece: data.piece.name };
  if (data.piece?.state === "locked")
    return {
      kind: "locked",
      piece: data.piece.name,
      next: toCome.find(x => x.id !== data.piece?.id)?.name,
    };
  if (data.current) return { kind: "question", card: data.current };
  // Every open check of this piece is out with the strategy owner: nothing to start again.
  // This piece's first; else another piece's (12-11: a Strategy-fit decision held the idea
  // while the page was on the PRD, and it read "No question right now").
  const elsewhereOf = (piece: string) =>
    !!data.piece && piece !== data.piece.name && data.piece.state === "open";
  const conflictOut = (data.conflicts ?? []).filter(
    k => CONFLICT_WAITING.includes(k.status) && k.status !== "not_filed",
  );
  const waitingOn = conflictOut.find(k => k.piece === data.piece?.name) ?? conflictOut[0];
  if (!data.working && waitingOn)
    return {
      kind: "waiting",
      who: waitingOn.strategyOwner ?? c.strategyOwner,
      ...(isMe(waitingOn.strategyOwnerUserId) ? { mine: "strategy" as const } : {}),
      ...(elsewhereOf(waitingOn.piece) ? { elsewhere: waitingOn.piece } : {}),
    };
  // The product owner is deciding whether it's worth doing outside the strategy bets.
  const openDecisions = (data.betDecisions ?? []).filter(k => k.status === "open");
  const deciding = openDecisions.find(k => k.piece === data.piece?.name) ?? openDecisions[0];
  if (!data.working && deciding)
    return {
      kind: "waiting",
      who: deciding.decider ?? c.productOwner,
      ...(isMe(deciding.deciderUserId) ? { mine: "decision" as const } : {}),
      ...(elsewhereOf(deciding.piece) ? { elsewhere: deciding.piece } : {}),
    };
  if (data.working) return { kind: "working" };
  // What's left is out with someone (chunk 07): it waits for them, not for a new pass.
  const out = (data.passed ?? []).find(k => !k.sentBack);
  if (out) return { kind: "passed", who: out.holder.name ?? "someone" };
  if (settling && data.lastRun?.status !== "failed" && data.lastRun?.status !== "budget_spent")
    return { kind: "working" };
  return {
    kind: "stopped",
    why:
      data.lastRun?.status === "failed"
        ? c.stoppedFailed
        : data.lastRun?.status === "budget_spent"
          ? c.stoppedBudget
          : c.nothingYet,
  };
};

/** Why the composer is off, when nothing waits for the owner's reply. */
const noReplyReason = (status: InterviewStatus): string | null => {
  switch (status.kind) {
    case "question":
      return null;
    case "working":
      return c.noReply.working;
    case "waiting":
      if (status.mine === "decision") return c.noReply.waitingOnYouDecision;
      if (status.mine === "strategy") return c.noReply.waitingOnYouStrategy;
      return c.noReply.waiting(status.who);
    case "passed":
      return c.noReply.passed(status.who);
    case "locked":
      return c.noReply.locked;
    case "opportunity":
      return c.noReply.opportunity;
    case "becoming":
      return c.noReply.becoming;
    case "ready":
      return status.mine ? c.noReply.ready : c.noReply.readyNotMine;
    case "stopped":
      return c.noReply.stopped;
    default:
      return c.noReply.notUnderWay;
  }
};

/** Kinds the chat already shows as an exchange (the answer under its question). */
const SHOWN_AS_EXCHANGE = new Set(["answer", "not_sure", "skip"]);

/**
 * One composer message the agent read (chunk 10f): the person's words when the chat doesn't
 * already show them as an answer, then the Hub's reply, with a quiet Undo for a started idea or a
 * link. A plain answer has no reply and shows nothing here.
 */
const isExchange = (turn: HubComposerTurn) => turn.actions.some(a => SHOWN_AS_EXCHANGE.has(a.kind));

/**
 * Board J §5: a message typed while a round waits that asked something (no answer, nothing to
 * undo). Its reply goes right above the composer, not above the round.
 */
const isAside = (turn: HubComposerTurn) =>
  !isExchange(turn) && !!turn.reply && !turn.actions.some(a => a.undoable);

const AgentTurn: React.FC<{ turn: HubComposerTurn }> = ({ turn }) => {
  const [undo, { isLoading }] = useUndoHubComposerActionMutation();
  const shownAsExchange = isExchange(turn);
  const undoable = turn.actions.map((a, index) => ({ ...a, index })).filter(a => a.undoable);
  if (shownAsExchange && !turn.reply && !undoable.length) return null;
  const doUndo = (index: number) =>
    undo({ turnId: turn.id, index })
      .unwrap()
      .catch(() => toast.error(homeCopy.undoFailed));
  return (
    <>
      {!shownAsExchange && (
        <div className={ownBubble}>
          <span className="sr-only">{c.you}: </span>
          {turn.words}
        </div>
      )}
      {(turn.reply || undoable.length > 0) && (
        <div className={`${agentBubble} text-sm`} data-testid="product-hub-agent-reply">
          {turn.reply}
          {undoable
            .filter(a => a.ideaId && a.title && !a.undone)
            .map(a => (
              <Link
                key={`open-${a.index}`}
                to={hubPath.idea(a.ideaId!)}
                className="ml-2 text-sm text-primary-500 no-underline hover:underline"
              >
                {c.openIdea(a.title!)}
              </Link>
            ))}
          {undoable.map(a =>
            a.undone ? (
              <span key={a.index} className="ml-2 text-typography-700">
                {homeCopy.undone}
              </span>
            ) : (
              <button
                key={a.index}
                type="button"
                disabled={isLoading}
                onClick={() => void doUndo(a.index)}
                className={`ml-2 cursor-pointer ${linkButton}`}
              >
                {homeCopy.undo}
                {a.title && undoable.length > 1 && <span className="sr-only">: {a.title}</span>}
              </button>
            ),
          )}
        </div>
      )}
    </>
  );
};

/** A line from the Hub in the chat: what it is doing, or who it waits for. */
const HubLine: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className={`${agentBubble} text-sm text-typography-700`}>{children}</div>
);

/** A failed pass's recorded error, as one line a person can act on (audit #15). */
export const stopReason = (error: string | null | undefined): string | null => {
  if (!error) return null;
  return /ally-ai|ENOTFOUND|ECONNREFUSED|ECONNRESET|ETIMEDOUT|timed? ?out|fetch failed|socket hang up|50[234]/i.test(
    error,
  )
    ? c.stoppedUnreachable
    : c.stoppedError;
};

/** The Hub's status line with its spinner: a pass running, or the Opportunity on its way. */
const WorkingLine: React.FC<{ children: React.ReactNode; testId?: string }> = ({
  children,
  testId,
}) => (
  <div
    role="status"
    data-testid={testId}
    className={`${agentBubble} flex items-center gap-2 text-sm`}
  >
    <span className="w-6 shrink-0 overflow-hidden">
      <InlineLoading />
    </span>
    <span className="text-typography-700">{children}</span>
  </div>
);

/**
 * The last needed piece locked; the idea's Opportunity is on its way. Re-reads the idea a few
 * times (the Opportunity is normally there on the first), then says plainly that it couldn't open
 * it yet, rather than leaving the chat looking stuck.
 */
const BecomingOpportunity: React.FC<{ piece: string }> = ({ piece }) => {
  const refresh = useRefreshHubIdea();
  const [tries, setTries] = useState(0);
  const gaveUp = tries >= BECOMING_TRIES;
  React.useEffect(() => {
    if (gaveUp) return undefined;
    const t = window.setTimeout(
      () => {
        refresh();
        setTries(n => n + 1);
      },
      tries === 0 ? 0 : POLL_MS,
    );
    return () => window.clearTimeout(t);
  }, [tries, gaveUp, refresh]);
  return (
    <>
      <p className="m-0 bg-success-50 px-4 py-3 text-sm text-success-600">{c.locked(piece)}</p>
      {gaveUp ? (
        <HubLine>
          <span data-testid="idea-becoming-failed">{c.becomingFailed}</span>
        </HubLine>
      ) : (
        <WorkingLine testId="idea-becoming">{c.becoming}</WorkingLine>
      )}
    </>
  );
};

/**
 * Chunk 10q: the round waiting for the owner. Home asks it one card at a time inside the reply
 * (board: Answer first · Home); the idea page shows it on one screen with "Send N answers"
 * (board: Remaining questions), and "Answer one at a time" switches.
 */
const Round: React.FC<{ data: HubInterview; oneByOne: boolean }> = ({ data, oneByOne }) => {
  const [single, setSingle] = useState(oneByOne);
  // Questions first, then confirm cards (boards: Home, Remaining).
  const batch = [...(data.batch ?? [])].sort(
    (x, y) => Number(x.format === "confirm") - Number(y.format === "confirm"),
  );
  if (single || batch.length < 2)
    return oneByOne ? (
      <RoundOneByOne ideaId={data.ideaId} batch={batch} />
    ) : (
      <div className="flex flex-col border border-solid border-border-light">
        <RoundOneByOne ideaId={data.ideaId} batch={batch} />
        {batch.length > 1 && (
          <button
            type="button"
            className={`${linkButton} self-start px-4 pb-3`}
            onClick={() => setSingle(false)}
          >
            {af.allAtOnce}
          </button>
        )}
      </div>
    );
  return (
    <RoundAllAtOnce
      ideaId={data.ideaId}
      batch={batch}
      rail={data.checks}
      onOneByOne={() => setSingle(true)}
    />
  );
};

/** The idea page: "What I worked out (9) ›", opened on demand (board: Remaining questions). */
const WorkedOutToggle: React.FC<{ data: HubInterview }> = ({ data }) => {
  const [open, setOpen] = useState(false);
  const rail = data.checks;
  if (!rail?.settled) return null;
  return (
    <div className="flex flex-col border border-solid border-border-light bg-white">
      <button
        type="button"
        aria-expanded={open}
        className={`${linkButton} self-start px-4 py-2.5`}
        onClick={() => setOpen(v => !v)}
      >
        {c.workedOutLink(rail.settled)} {open ? "‹" : "›"}
      </button>
      {open && <WorkedOut ideaId={data.ideaId} rail={rail} />}
    </div>
  );
};

/** What the chat ends with: the question, a pass running, who it waits for, or why it stopped. */
const Next: React.FC<{
  data: HubInterview;
  opportunityCode?: string | null;
  settling?: boolean;
  /** Home: the round goes one card at a time, inside the first reply. */
  oneByOne?: boolean;
  /** Revamp R9 (Chat board): "Not an idea, just chat" on the research card, while it may. */
  onNotAnIdea?: () => void;
}> = ({ data, opportunityCode, settling = false, oneByOne = false, onNotAnIdea }) => {
  const [start, starting] = useStartHubInterviewMutation();
  const { userId: me } = useHubSignedIn();
  const status = interviewStatus(data, opportunityCode, me, settling);
  const startAgain = (
    <button
      type="button"
      className={secondaryButton}
      disabled={starting.isLoading}
      onClick={() =>
        start(data.ideaId)
          .unwrap()
          .catch(e => toast.error(hubErrorMessage(e, c.failed)))
      }
    >
      {c.startAgain}
    </button>
  );
  switch (status.kind) {
    case "opportunity":
      return <OpportunityClosing code={status.code} />;
    case "becoming":
      return <BecomingOpportunity piece={status.piece} />;
    case "ready":
      return <ReadyToAccept ideaId={data.ideaId} mine={status.mine} />;
    case "locked":
      return (
        <p className="m-0 bg-success-50 px-4 py-3 text-sm text-success-600">
          {status.next ? c.lockedNext(status.piece, status.next) : c.locked(status.piece)}
        </p>
      );
    case "question":
      // Chunk 10q: the round (older ally-be has no `batch`: its one card, as before).
      return data.batch?.length ? (
        <Round data={data} oneByOne={oneByOne} />
      ) : (
        <QuestionMessage ideaId={data.ideaId} card={status.card} />
      );
    case "waiting":
      if (status.mine)
        return (
          <HubLine>
            <span data-testid="waits-on-you">
              {status.mine === "decision" ? c.waitingOnYouDecision : c.waitingOnYouStrategy}{" "}
              <Link
                to={status.mine === "decision" ? hubPath.needsYou() : hubPath.strategy()}
                className="text-primary-500 underline-offset-2 hover:underline"
              >
                {status.mine === "decision" ? c.needsYouLink : c.strategyLink}
              </Link>
              .
            </span>
          </HubLine>
        );
      if (status.elsewhere)
        return (
          <div className="flex flex-wrap items-center gap-3" data-testid="waits-elsewhere">
            <p className="m-0 text-sm text-typography-900">
              {c.waitingElsewhere(status.who, status.elsewhere)}
            </p>
            {startAgain}
          </div>
        );
      return <HubLine>{c.waitingOnStrategy(status.who)}</HubLine>;
    case "passed":
      return <HubLine>{c.waitingPassed(status.who)}</HubLine>;
    case "working":
      // Board I: the research as it happens, not a fixed sentence.
      return <ResearchLive data={data} fresh={oneByOne} onNotAnIdea={onNotAnIdea} />;
    case "stopped": {
      const reason = data.lastRun?.status === "failed" ? stopReason(data.lastRun.error) : null;
      return (
        <div className="flex flex-wrap items-center gap-3">
          <p className="m-0 text-sm text-typography-900">{status.why}</p>
          {reason && (
            <p className="m-0 basis-full text-sm text-typography-700" data-testid="stop-reason">
              {reason}
            </p>
          )}
          {startAgain}
        </div>
      );
    }
    default:
      return null;
  }
};

/**
 * The type the first reply picked, per idea, for this page visit (chunk 10f): the chat says it once
 * the interview has started. The type itself is saved on the idea.
 */
const pickedTypes = new Map<string, string>();

/**
 * An idea that asks nothing yet, as a message from the Hub (chunk 10f): Not started (old Roadmap
 * imports included) says nobody has looked into it and how a reply starts it; an interview with no
 * type says a reply works it out; a closed idea says so. No buttons: the composer starts it.
 */
const NotUnderWay: React.FC<{ data: HubInterview; idea?: HubIdea }> = ({ data, idea }) => {
  if (idea?.state === "closed")
    return <HubLine>{idea.fromOldRoadmap ? c.closedOldRoadmap : c.youClosed}</HubLine>;
  if (data.ideaState === "not_started")
    return (
      <div data-testid="idea-not-started" className={agentBubble}>
        {c.nobodyYet(!!idea?.fromOldRoadmap)}{" "}
        {idea?.type ? (
          <>
            {c.treatAs} <strong className="font-semibold">{idea.type.name}</strong>
            {idea.area ? c.forArea(idea.area) : ""}.
          </>
        ) : (
          c.workOutType
        )}{" "}
        {c.replyOrGo}
      </div>
    );
  if (data.waitingFor === "type")
    return (
      <div data-testid="idea-not-started" className={agentBubble}>
        {/* Audit #5: with a type already, what's missing is its pieces, not a type. */}
        {idea?.type ? c.typeWithoutPieces(idea.type.name) : c.needsTypeSays}
      </div>
    );
  return null;
};

/**
 * The idea page's interview as one conversation (canvas: Ideas · interview open): the words the
 * owner sent, what was looked up without asking, then each question and its answer in order, the
 * cards out with someone where they were asked, and the one waiting card last. Sent-back cards and
 * checks asked twice keep chunk 07's ways to answer or pass them. Chunk 10f: the same chat on Home
 * and the idea page, until the idea is an Opportunity; `InterviewComposer` (or Home's composer)
 * answers its waiting question.
 */
export const IdeaInterview: React.FC<{
  ideaId: string;
  idea?: HubIdea;
  /** Its Opportunity's code, while it is one: the thread ends with a card that links to it. */
  opportunityCode?: string | null;
  /**
   * Home: under the first reply, which already lists what was looked up and asks for a type, so
   * the chat shows only the questions and what happens next.
   */
  underFirstReply?: boolean;
  /** Home: the idea's title, for "Continue on <idea> ›" after a question asked mid-round. */
  ideaTitle?: string;
  /** The idea page: similar earlier ideas, for the quiet line after what was looked up. */
  similar?: HubSimilar[];
  /** Home, revamp R9: turn the words back into chat while the research runs. */
  onNotAnIdea?: () => void;
}> = ({
  ideaId,
  idea,
  opportunityCode,
  underFirstReply = false,
  ideaTitle,
  similar,
  onNotAnIdea,
}) => {
  const { data, isLoading, isError, error, refetch, settling } = useInterview(ideaId);
  const { agentOn } = useSendFromComposer();
  const { data: agentTurns } = useGetHubComposerTurnsQuery(ideaId, { skip: !agentOn });
  const { userId: me } = useHubSignedIn();
  // Board J §5: questions asked mid-round that "Continue the interview" folded into the history.
  const [continued, setContinued] = useState<Set<string>>(() => new Set());
  const roundRef = React.useRef<HTMLElement>(null);
  // A chat opens at its latest message: bring the waiting question (or what replaced it) into view.
  const endRef = React.useRef<HTMLDivElement>(null);
  const latestKey = `${data?.current?.id ?? ""}|${data?.working ?? ""}|${data?.history.length ?? 0}|${agentTurns?.turns.length ?? 0}`;
  React.useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [latestKey]);
  // Home's "Continue on <idea> ›" opens the idea page at its round (`#round`): once, when it shows.
  // Read from the browser: this chat also renders where no router is mounted.
  const toRound = !underFirstReply && window.location.hash === "#round";
  const hasRound = !!data?.current;
  const wentToRound = React.useRef(false);
  React.useEffect(() => {
    if (!toRound || !hasRound || wentToRound.current) return undefined;
    wentToRound.current = true;
    // After the scroll to the end above.
    const t = window.setTimeout(() => focusRound(roundRef.current), 0);
    return () => window.clearTimeout(t);
  }, [toRound, hasRound]);
  if (isLoading) return <InlineLoading />;
  // An older ally-be has no interview route (404): the page shows the idea without it. Any other
  // failure says so, with Retry, instead of a blank chat (audit 12-10 #13).
  if (!data)
    return isError && !isNotFound(error) ? (
      <HubLoadFailed label={liveCopy.conversationFailed} onRetry={refetch} />
    ) : null;

  const locked = data.piece?.state === "locked";
  const out = (data.passed ?? []).filter(k => !k.sentBack);
  const back = locked ? [] : (data.passed ?? []).filter(k => k.sentBack);
  const status = interviewStatus(data, opportunityCode, me, settling);
  const asking = status.kind === "question";
  const batch = data.batch?.length ? data.batch : data.current ? [data.current] : [];
  // Board J §1–3 (idea page): cards grouped by the pass that asked them; sent rounds fold.
  const allRounds = roundsOf(data.history, out, asking ? batch : []);
  const rounds = underFirstReply ? { sent: [], asking: null } : allRounds;
  const grouped = new Set(rounds.sent.map(r => r.runId));
  if (rounds.asking) grouped.add(rounds.asking.runId);
  const lastSent = rounds.sent[rounds.sent.length - 1];
  // The round being asked: questions typed since it was asked get their reply under it (§5).
  const askingSince = asking
    ? batch.reduce<string | null>((m, b) => (!m || b.createdAt < m ? b.createdAt : m), null)
    : null;
  const turnsShown = agentOn ? (agentTurns?.turns ?? []) : [];
  const lastAnswerAt = askingSince
    ? turnsShown
        .filter(t => isExchange(t) && t.createdAt >= askingSince)
        .reduce<string | null>((m, t) => (!m || t.createdAt > m ? t.createdAt : m), null)
    : null;
  const asides = askingSince
    ? turnsShown.filter(
        t =>
          isAside(t) &&
          t.createdAt >= askingSince &&
          !continued.has(t.id) &&
          !(lastAnswerAt && t.createdAt < lastAnswerAt),
      )
    : [];
  const asideIds = new Set(asides.map(t => t.id));
  // A question asked while an earlier round waited, now answered or moved past: one line.
  const foldedAside = (t: HubComposerTurn) =>
    isAside(t) && !!askingSince && t.createdAt >= askingSince && !asideIds.has(t.id);
  const sorted = [
    ...data.history
      .filter(card => !card.runId || !grouped.has(card.runId) || card.status === "withdrawn")
      .map(card => ({
        at: card.createdAt,
        piece: card.piece ?? null,
        key: card.id,
        el: <Exchange key={card.id} card={card} compact={underFirstReply} />,
      })),
    ...out
      .filter(card => !card.runId || !grouped.has(card.runId))
      .map(card => ({
        at: card.createdAt,
        piece: card.piece ?? null,
        key: card.id,
        el: <OutWithSomeone key={card.id} card={card} />,
      })),
    ...rounds.sent.map(r => ({
      at: r.at,
      piece: r.piece,
      key: `round-${r.runId}`,
      el: (
        <SentRoundBlock
          key={`round-${r.runId}`}
          round={r}
          note={r === lastSent ? roundNote(r, data.checks) : null}
          defaultOpen={r === lastSent}
        />
      ),
    })),
    ...turnsShown
      .filter(t => !asideIds.has(t.id))
      .map(t => ({
        at: t.createdAt,
        piece: null,
        key: `turn-${t.id}`,
        el: foldedAside(t) ? (
          <AskedLine key={`turn-${t.id}`} turn={t} />
        ) : (
          <AgentTurn key={`turn-${t.id}`} turn={t} />
        ),
      })),
    ...(data.conflicts ?? []).map(k => ({
      at: k.createdAt,
      piece: k.piece,
      key: k.id,
      el: <ConflictLine key={k.id} conflict={k} />,
    })),
  ].sort((a, b) => a.at.localeCompare(b.at));
  // A divider where the conversation moves to another piece; none while it's all one piece.
  const turns: { key: string; el: React.ReactNode }[] = [];
  let shown: string | null = sorted[0]?.piece ?? null;
  for (const t of sorted) {
    if (t.piece && shown && t.piece !== shown)
      turns.push({ key: `div-${t.key}`, el: <PieceDivider key={`div-${t.key}`} name={t.piece} /> });
    if (t.piece) shown = t.piece;
    turns.push(t);
  }
  const current = data.current?.piece ?? (data.current ? data.piece?.name : null);
  if (current && shown && current !== shown)
    turns.push({ key: "div-current", el: <PieceDivider key="div-current" name={current} /> });
  const underWay = !data.waitingFor;
  const continueRound = () => {
    setContinued(prev => new Set([...prev, ...asides.map(t => t.id)]));
    focusRound(roundRef.current);
  };

  return (
    <section
      ref={roundRef}
      aria-label={c.conversation}
      data-testid="product-hub-interview"
      className="flex min-w-0 flex-col gap-3"
    >
      {idea && (
        <>
          <div className="self-center text-xs text-typography-700">
            {idea.fromOldRoadmap
              ? c.fromOldRoadmapLine(
                  idea.fromOldRoadmap.code,
                  shortDate(idea.createdAt) ?? "",
                  null,
                )
              : c.sentIdea(idea.createdAt)}
          </div>
          <div className={ownBubble}>
            <span className="sr-only">{c.you}: </span>
            {idea.words}
          </div>
        </>
      )}
      {!underFirstReply && <Lookups data={data} />}
      {/* Board I: once research is done, its steps fold into "Looked at N sources · See". */}
      {!underFirstReply && (
        <div className="empty:hidden [&>*]:border [&>*]:border-solid [&>*]:border-border-light">
          <ResearchStrip data={data} stepsOnly />
        </div>
      )}
      {!underFirstReply && <WorkedOutToggle data={data} />}
      {!underFirstReply && similar?.length ? (
        <SimilarLine ideaId={ideaId} similar={similar} />
      ) : null}
      {pickedTypes.has(ideaId) && <HubLine>{c.pickedType(pickedTypes.get(ideaId)!)}</HubLine>}
      {turns.map(t => t.el)}
      {back.map(k => (
        <SentBack key={k.id} card={k} />
      ))}
      {underWay ? (
        <>
          <Stuck ideaId={ideaId} checks={locked ? [] : (data.stuck ?? [])} />
          {rounds.asking && rounds.sent.length > 0 && (
            <div data-testid="round-asking" className="text-xs font-semibold text-typography-500">
              {hc.askingNow(rounds.asking.n)}
            </div>
          )}
          {/* The round's cards already answered one at a time, as rows above what's left. */}
          {rounds.asking &&
            (() => {
              const done = data.history
                .filter(k => k.runId === rounds.asking!.runId && k.status !== "withdrawn")
                .sort(byAsked);
              return done.length ? (
                <ul className="m-0 list-none border border-solid border-border-light bg-white px-3.5 py-1 [&>li:first-child]:border-t-0">
                  {done.map(k => (
                    <HistoryRow key={k.id} card={k} />
                  ))}
                </ul>
              ) : null;
            })()}
          <Next
            data={data}
            opportunityCode={opportunityCode}
            settling={settling}
            oneByOne={underFirstReply}
            onNotAnIdea={onNotAnIdea}
          />
          {asides.length > 0 && (
            <AskedMidRound
              turns={asides}
              waiting={batch.length}
              onContinue={underFirstReply ? undefined : continueRound}
              idea={
                underFirstReply
                  ? {
                      id: ideaId,
                      title: ideaTitle ?? idea?.title ?? "",
                      round: allRounds.asking?.n ?? null,
                    }
                  : undefined
              }
            />
          )}
        </>
      ) : underFirstReply ? null : (
        <NotUnderWay data={data} idea={idea} />
      )}
      <div ref={endRef} aria-hidden />
    </section>
  );
};

/**
 * What the composer under an interview chat may do (chunk 10f): the waiting question it replies
 * to, or why nothing can be sent right now. Sending goes through `useSendFromComposer`.
 */
export const useInterviewReply = (
  ideaId: string,
  opportunityCode?: string | null,
  skip = false,
) => {
  const read = useInterview(ideaId, skip);
  const { userId: me } = useHubSignedIn();
  const data = skip ? undefined : read.data;
  const status = data ? interviewStatus(data, opportunityCode, me, read.settling) : null;
  const card = status?.kind === "question" ? status.card : null;
  return { data, status, card, reason: status ? noReplyReason(status) : null };
};

/**
 * The idea page's composer, fixed under the chat (chunk 10f: every note opens as its chat).
 * - A question waits: sending answers it (with the composer agent on, it may be anything).
 * - Not started, or waiting only for a type: the first reply starts it ("Reply to start…").
 * - Waiting on someone or the Hub working: with the agent on it stays open ("Nothing is waiting
 *   on you…"); with it off it is off and says why.
 * - Closed: read-only, with the closing line and Reopen (not for old Roadmap closes).
 * - An Opportunity: a line saying work goes on there.
 * A failed send keeps the words in the box.
 */
export const InterviewComposer: React.FC<{
  ideaId: string;
  opportunityCode?: string | null;
  idea?: HubIdea;
}> = ({ ideaId, opportunityCode, idea }) => {
  const id = useId();
  const [text, setText] = useState("");
  const reply = useInterviewReply(ideaId, opportunityCode, idea?.state === "closed");
  const { sendFromComposer, sending, agentOn } = useSendFromComposer();
  const [startFromChat, starting] = useStartHubIdeaFromChatMutation();
  const [act, reopening] = useHubIdeaActionMutation();
  const replyHint = useHintOnce("interview-reply");
  const [heard, setHeard] = useState<HubComposerResult | null>(null);

  if (idea?.state === "closed")
    return (
      <div
        data-testid="idea-closed-bar"
        className="flex flex-wrap items-center gap-3 text-sm text-typography-700"
      >
        <span className="flex-1">
          {idea.fromOldRoadmap ? c.closedBarOld : c.closedBar(shortDate(idea.updatedAt) ?? "")}
        </span>
        {!idea.fromOldRoadmap && (
          <button
            type="button"
            className="min-h-9 border border-solid border-primary-500 bg-transparent px-4 text-sm text-primary-500 hover:bg-primary-50 disabled:opacity-50"
            disabled={reopening.isLoading}
            onClick={() =>
              act({ id: idea.id, action: "reopen" })
                .unwrap()
                .catch(e => toast.error(hubErrorMessage(e, c.reopenFailed)))
            }
          >
            {c.reopen}
          </button>
        )}
      </div>
    );
  if (!reply.data) return null;
  // Revamp R9: an Opportunity's chat is open again: ask about it, or tell the Hub what changed.
  if (reply.status?.kind === "opportunity")
    return <OpportunityChatComposer code={reply.status.code} />;

  // Not started, or no type yet: the first reply starts it.
  const toStart = reply.data.ideaState === "not_started" || reply.data.waitingFor === "type";
  // With the agent on, any message can be sent: it may be a new idea, a correction or a question.
  // Chunk 10s: while it waits for its owner to accept, the owner can keep talking instead.
  const readyMine = reply.status?.kind === "ready" && reply.status.mine;
  const open = toStart || !!reply.card || agentOn || readyMine;
  const busy = sending || starting.isLoading;
  // "Replying answers the question above…" explains the Hub: shown the first times, then the
  // placeholder carries it (board F §5). The reason the box is off is state, not a hint, and stays.
  const hintOrNothing = replyHint.show ? c.replyHint : undefined;
  const showsReplyHint = replyHint.show && !toStart && !agentOn && (!!reply.card || !reply.reason);
  const send = async () => {
    if (!text.trim() || busy || !open) return;
    if (toStart) {
      try {
        const out = await startFromChat({ id: ideaId, words: text.trim() }).unwrap();
        if (out.pickedType) pickedTypes.set(ideaId, out.pickedType);
        setText("");
      } catch (e) {
        toast.error(hubErrorMessage(e, c.startFailed));
      }
      return;
    }
    // The reply hint was on screen for this send: one of its first uses (board F §5).
    if (showsReplyHint) replyHint.used();
    const out = await sendFromComposer({ ideaId, questionId: reply.card?.id, text });
    if (out.kind !== "failed") setText("");
    // Chunk 10s: with no question waiting and the agent off, the Hub's front door read it; say
    // what it became here, since this page has no thread of its own for it.
    setHeard(out.kind === "captured" ? out.result : null);
  };
  const placeholder = toStart
    ? c.startPlaceholder
    : !agentOn
      ? replyHint.show
        ? c.replyPlaceholder
        : shellCopy.hints.replyPlaceholder
      : reply.card
        ? c.askedPlaceholder
        : c.idlePlaceholder;
  const note = toStart
    ? undefined
    : reply.card
      ? agentOn
        ? undefined
        : hintOrNothing
      : agentOn
        ? c.nothingWaiting
        : (reply.reason ?? hintOrNothing);
  return (
    <>
      {heard && <FrontDoorOutcome result={heard} />}
      <HubComposerBox
        id={`${id}-reply`}
        label={c.replyLabel}
        value={text}
        onChange={setText}
        onSpoken={words => setText(prev => appendSpoken(prev, words))}
        onSend={() => void send()}
        placeholder={placeholder}
        disabled={!open}
        busy={busy}
        sendLabel={homeSend}
        busyNote={c.replying}
        note={note}
      />
    </>
  );
};

/**
 * Chunk 10s: what a message sent through the Hub's front door from an idea's chat became: a new
 * idea (with a link), an answer or a request carried out, or a bug report.
 */
const FrontDoorOutcome: React.FC<{ result: HubComposerResult }> = ({ result }) => {
  if (result.capture)
    return (
      <p data-testid="front-door-outcome" className="m-0 text-sm text-typography-700">
        {c.ready.savedAsNew}{" "}
        <Link
          to={hubPath.idea(result.capture.idea.id)}
          className="text-primary-500 no-underline hover:underline"
        >
          {result.capture.idea.title}
        </Link>
      </p>
    );
  const reply = result.answer ?? result.request;
  if (reply) return <AgentReply reply={reply} />;
  if (result.bug)
    return (
      <p data-testid="front-door-outcome" className="m-0 text-sm text-typography-700">
        {c.ready.reported}
      </p>
    );
  return null;
};
