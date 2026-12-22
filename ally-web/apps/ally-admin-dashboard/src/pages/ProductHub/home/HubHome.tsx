import React, { useEffect, useRef, useState } from "react";

import { Link, useLocation } from "react-router-dom";
import { toast } from "sonner";

import { hubErrorMessage } from "@api/productHub";
import {
  type HubComposerContext,
  type HubKindChoice,
  type HubComposerResult,
  useKeepHubReadingMutation,
  useSendHubComposerMutation,
  useSwitchHubReadingMutation,
  useUndoHubBugMutation,
} from "@api/productHubFrontDoor";
import {
  type HubCaptureSource,
  type HubIdea,
  useGetHubIdeaQuery,
  useGetHubIdeasQuery,
} from "@api/productHubIdeas";
import { useGetHubNeedsYouQuery } from "@api/productHubNeedsYou";
import { collectBugReportContext } from "@pages/Roadmap/components/bugReportContext";

import { homeBugCopy } from "../bugs/copy";
import { homeCopy as c, historyCopy, interviewCopy, shellCopy } from "../copy";
import { Button } from "../HubButton";
import { hubWatch, isNotFound } from "../hubLive";
import { hubPath } from "../hubRoutes";
import { useHubSignedIn } from "../useHubSignedIn";
import { AgentReply } from "./AgentReply";
import { BugKeptAsNote, BugReply } from "./BugReply";
import { captureCopy } from "./captureCopy";
import { ChecksChip } from "./ChecksChip";
import { useSendFromComposer } from "./composerSend";
import { FirstReply } from "./FirstReply";
import { useDecisionGroups } from "./HomeDecisionGroups";
import { HomeNeeds, waitingCount } from "./HomeNeeds";
import { HubComposerBox, appendSpoken } from "./HubComposerBox";
import { IdeaInterview, useInterviewReply } from "./IdeaInterview";
import { IdeaLink, useStartIdea } from "./IdeaParts";
import { roundsOf } from "./InterviewHistory";
import { KindChooser } from "./KindChooser";
import { NoteReply } from "./NoteReply";
import { WaitingLine } from "./SinceAway";
import { useHintOnce } from "./useHintOnce";
import { useBugsWaitingCount, useHubBugs } from "../bugs/useHubBugs";
import { useDecisionsTotal } from "../needs-you/useDecisionsTotal";

interface Turn {
  words: string;
  source: HubCaptureSource;
  result: HubComposerResult;
  /** Where it was typed (chunk 10l): shown under a bug the Hub filed, as attached on its own. */
  context?: HubComposerContext;
  /** 12-18: the one box read its kind, so the reading can be corrected (note ↔ question). */
  auto?: boolean;
}

const EXAMPLE_MS = 4000;

/**
 * Home's thread outlives a visit to another page (chunk 10f): it is kept in this tab's
 * sessionStorage, and each idea's interview is read fresh from the server when Home is back. Kept
 * per tab, not rebuilt from "the latest idea in interview", so Home never brings back an old idea
 * the person has moved on from, and questions and requests (which have no thread on the server)
 * come back too.
 */
const THREAD_KEY = "product-hub-home-thread";
const KEEP_TURNS = 20;

const loadTurns = (userId: number | null): Turn[] => {
  try {
    const raw = window.sessionStorage.getItem(THREAD_KEY);
    const saved = raw ? (JSON.parse(raw) as { userId: number | null; turns: Turn[] }) : null;
    if (!saved || !Array.isArray(saved.turns)) return [];
    if (saved.userId !== null && userId !== null && saved.userId !== userId) return [];
    return saved.turns;
  } catch {
    return [];
  }
};

const saveTurns = (userId: number | null, turns: Turn[]) => {
  try {
    window.sessionStorage.setItem(
      THREAD_KEY,
      JSON.stringify({ userId, turns: turns.slice(-KEEP_TURNS) }),
    );
  } catch {
    // Storage off (private window): Home still works, it just forgets on the next visit.
  }
};

/** Turns without the captured idea `id` (it was deleted: hub-fixes 12-10). */
export const dropIdeaTurns = <T extends { result: { capture?: { idea: { id: string } } | null } }>(
  turns: T[],
  id: string,
): T[] => turns.filter(t => t.result.capture?.idea.id !== id);

/**
 * An earlier capture's one-line card. Hub-fixes 12-10: the thread is kept in sessionStorage, so a
 * card can outlive its idea (deleted on its page). When my ideas no longer list it, the card asks
 * for it once, and a 404 drops it from the thread.
 */
const EarlierIdea: React.FC<{
  idea: HubIdea;
  suspect: boolean;
  onGone: (id: string) => void;
}> = ({ idea, suspect, onGone }) => {
  const check = useGetHubIdeaQuery(idea.id, { skip: !suspect });
  const gone = suspect && check.isError && isNotFound(check.error);
  useEffect(() => {
    if (gone) onGone(idea.id);
  }, [gone, idea.id, onGone]);
  if (gone) return null;
  return (
    <IdeaLink
      idea={idea}
      className="flex items-start gap-3 border border-border-light bg-white px-4 py-2 text-sm text-typography-900 no-underline hover:bg-background-secondary"
    >
      <span className="whitespace-nowrap text-xs text-typography-700">{c.earlierToday}</span>
      <strong className="line-clamp-3 min-w-0 flex-1 break-words font-semibold" title={idea.title}>
        {idea.title}
      </strong>
      <span className="text-primary-500">{c.open}</span>
    </IdeaLink>
  );
};

/**
 * Board J §5 (Home): a question answered here while the thread's idea has a round waiting on you:
 * "Continue on <idea> ›" opens the idea at its round.
 */
const ContinueOnIdea: React.FC<{ idea: HubIdea }> = ({ idea }) => {
  const read = useInterviewReply(idea.id);
  if (read.status?.kind !== "question" || !read.data) return null;
  const batch = read.data.batch?.length
    ? read.data.batch
    : read.data.current
      ? [read.data.current]
      : [];
  const n = roundsOf(read.data.history, read.data.passed ?? [], batch).asking?.n ?? null;
  return (
    <div className="flex flex-col gap-1.5">
      <Link
        to={`${hubPath.idea(idea.id)}#round`}
        data-testid="continue-on-idea"
        className="max-w-full self-start truncate bg-primary-500 px-4 py-[9px] text-sm text-white no-underline hover:bg-primary-600 md:max-w-[560px]"
      >
        {historyCopy.continueOn(idea.title)}
      </Link>
      <div className="text-xs text-typography-700">{historyCopy.roundWaits(n, batch.length)}</div>
    </div>
  );
};

/** While the latest idea's interview is live, the composer replies to it. */
const LIVE = ["question", "working", "waiting", "passed"];

/**
 * Hub Home, the right pane of the Ideas workspace (canvas: Home · right column fills to the
 * bottom). Home is a conversation: the greeting at the top, the thread anchored to the bottom
 * (earlier captures this visit fold to one line each, the latest reply last) and the composer at
 * the foot of the column; only the thread scrolls. Type or speak; the Hub reads each message as an
 * idea (saved, its interview starts: chunk 06), a question (the Hub agent answers with sources) or
 * a request (done as you, with Undo), chunk 10c; every reading is one click to correct. Every
 * capture is in My ideas beside it. Blank input is ignored [FP-3138], and a failed send keeps the
 * words in the box.
 *
 * Board F (10 Dec): Home has no right column; the conversation gets the width. What waits on you
 * is one line above the composer, only when something does; what moved without you comes as a
 * toast and under the bell (`HubUpdatesBell.tsx`). While an idea's interview is on screen its
 * checks are a chip by the greeting. The hint under the reply box shows the first two times, then
 * the box's placeholder carries it (`useHintOnce`).
 */
export const HubHome: React.FC = () => {
  const { name, userId } = useHubSignedIn();
  const [text, setText] = useState("");
  const [source, setSource] = useState<HubCaptureSource>("typed");
  const [turns, setTurns] = useState<Turn[]>(() => loadTurns(userId));
  // "Start a new idea instead": the next message is new, not a reply. Reset by each new turn.
  const [fresh, setFresh] = useState(false);
  // 12-18 (owner): one box, no kind tabs. The Hub reads whether a message is a note, a question
  // or a bug (`auto`); "New Opportunity" is its own button, never guessed.
  const [sendComposer, { isLoading: sending }] = useSendHubComposerMutation();
  const { sendFromComposer, sending: composing, agentOn } = useSendFromComposer();
  const [switchReading, { isLoading: switching }] = useSwitchHubReadingMutation();
  const [keepReading] = useKeepHubReadingMutation();
  const [undoBug, { isLoading: undoingBug }] = useUndoHubBugMutation();
  const location = useLocation();
  const { start, starting } = useStartIdea();
  // Starting a new idea's interview counts as busy: the composer says so (audit 12-10 #14).
  const isLoading = sending || switching || composing || undoingBug || starting;
  const [example, setExample] = useState(0);
  const boxRef = useRef<HTMLTextAreaElement>(null);
  const threadRef = useRef<HTMLDivElement>(null);

  /**
   * Revamp R2 (canvas board 1): a fresh Home (no turns) is act-first: "N things need you today.",
   * the composer, then what needs you as a short list, quickest first (`HomeNeeds`). Any send
   * starts the conversation: the list leaves and the slim waiting line above the composer takes
   * over. It comes back on the next fresh Home (Home in the panel, or opening the Hub with an empty
   * thread); nothing about it is kept in sessionStorage.
   */
  const [chatting, setChatting] = useState(false);
  // "New idea" in the panel starts a clean Home (owner, 12-10): the earlier conversation is
  // cleared here; its ideas stay in the Roadmap list and on their own pages.
  const freshHome = (location.state as { freshHome?: number } | null)?.freshHome;
  // Cleared while rendering when a new `freshHome` arrives (not in an effect).
  const [seenFresh, setSeenFresh] = useState(freshHome);
  if (freshHome !== seenFresh) {
    setSeenFresh(freshHome);
    if (freshHome) {
      setTurns([]);
      setFresh(false);
      setText("");
      setChatting(false);
    }
  }

  const needs = useGetHubNeedsYouQuery(undefined, hubWatch(false));
  const freshThread = !chatting && turns.length === 0;
  // 12-14: the line counts the rows the list below shows, so "2 things" is two rows; the bugs
  // share one row ("4 bugs wait on your decision"). It said 5 over two rows.
  const bugsAllowed = useHubBugs().allowed;
  const bugsWaiting = useBugsWaitingCount();
  // 12-22: and one row per tag for what waits only in Decisions, counted as Decisions counts.
  const groups = useDecisionGroups(needs.data);
  // The same count as the Decisions badge and Decisions' "Card 1 of N".
  const needN = useDecisionsTotal(
    waitingCount(needs.data) +
      (bugsAllowed && bugsWaiting > 0 ? 1 : 0) +
      groups.reduce((n, g) => n + g.n, 0),
  );

  useEffect(() => saveTurns(userId, turns), [userId, turns]);

  const latest = turns[turns.length - 1];
  const earlier = turns.slice(0, -1);
  const latestIdea = latest?.result.capture?.idea;
  // The thread's idea, when the latest turn is a question answered here (Board J §5, Home).
  const threadIdea = latest?.result.answer
    ? [...earlier].reverse().find(t => t.result.capture && !t.result.fromBug)?.result.capture?.idea
    : undefined;
  // The idea's Opportunity, once it is one: the chat here ends with it too (audit 12-10 #6).
  const latestRead = useGetHubIdeaQuery(latestIdea?.id ?? "", { skip: !latestIdea });
  // Hub-fixes 12-10: a card whose idea was deleted leaves the thread (kept in sessionStorage).
  const mine = useGetHubIdeasQuery(null);
  const listed = mine.data ? new Set(mine.data.map(i => i.id)) : null;
  const dropIdea = React.useCallback((id: string) => setTurns(prev => dropIdeaTurns(prev, id)), []);
  const latestGone = !!latestIdea && latestRead.isError && isNotFound(latestRead.error);
  if (latestGone && latestIdea) dropIdea(latestIdea.id);
  const opportunityCode = latestRead.data ? (latestRead.data.opportunity?.code ?? null) : undefined;
  const reply = useInterviewReply(latestIdea?.id ?? "", opportunityCode, !latestIdea);
  const replying = !fresh && !!reply.status && LIVE.includes(reply.status.kind);
  // Board F §5: the hints that only explain the Hub show the first two times (per person).
  const replyHint = useHintOnce("home-reply");
  const agentHint = useHintOnce("home-agent");
  const hint = !fresh && replying ? (agentOn && !reply.card ? agentHint : replyHint) : null;
  // The capture control shows whenever the box starts something new (not while it answers the
  // interview's question; "Start a new idea instead" brings it back).
  const showKinds = !replying || fresh;
  const answered = reply.data?.history.length ?? 0;

  // A new exchange, or a new message in the interview, lands at the bottom: keep it in view.
  useEffect(() => {
    const el = threadRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [turns.length, answered, reply.card?.id]);

  // The grey examples rotate while the box is empty (an idea, a question, a request).
  useEffect(() => {
    if (text) return undefined;
    const id = window.setInterval(() => setExample(i => (i + 1) % c.examples.length), EXAMPLE_MS);
    return () => window.clearInterval(id);
  }, [text]);

  const onSpoken = (words: string) => {
    setText(prev => appendSpoken(prev, words));
    setSource("spoken");
    boxRef.current?.focus();
  };

  const replaceIdea = (id: string) => (idea: HubIdea) =>
    setTurns(prev =>
      prev.map(turn =>
        turn.result.capture?.idea.id === id
          ? { ...turn, result: { ...turn.result, capture: { ...turn.result.capture, idea } } }
          : turn,
      ),
    );

  /** Answering is the interview: research starts now, so the reply comes back researched. */
  const startIfNew = async (result: HubComposerResult) => {
    // "It's an idea, not a bug" keeps the words as a note: nobody is interviewed about it.
    if (result.fromBug) return;
    const idea = result.capture?.idea;
    if (idea?.state === "not_started") {
      const started = await start(idea);
      if (started) replaceIdea(idea.id)(started);
    }
  };

  /** One click: "This was a question" or "Save as an idea". The turn is replaced in place. */
  const switchTo = async (turn: Turn, to: "idea" | "question" | "note") => {
    try {
      const result = await switchReading({
        decisionId: turn.result.decisionId,
        to,
        words: turn.words,
        ideaId: turn.result.capture?.idea.id,
        noteId: turn.result.note?.id,
        source: turn.source,
      }).unwrap();
      setTurns(prev =>
        prev.map(t =>
          t.result.decisionId === turn.result.decisionId
            ? // A bug kept as a note still names its report.
              { ...t, result: { ...result, bug: result.bug ?? t.result.bug } }
            : t,
        ),
      );
      await startIfNew(result);
    } catch (error) {
      toast.error(hubErrorMessage(error, c.switchFailed));
    }
  };

  /**
   * Undo on a bug the Hub filed: logged, and the words go back in the box. The report itself stays
   * with Bug Hunter, because no route can withdraw a bug report yet; the toast says so.
   */
  const undoBugTurn = async (turn: Turn) => {
    try {
      await undoBug(turn.result.decisionId).unwrap();
      setTurns(prev => prev.filter(t => t.result.decisionId !== turn.result.decisionId));
      setText(turn.words);
      setSource(turn.source);
      toast.success(homeBugCopy.undone);
      boxRef.current?.focus();
    } catch (error) {
      toast.error(hubErrorMessage(error, homeBugCopy.failed));
    }
  };

  /** A front-door reply lands as the newest turn; the one before keeps its reading. */
  const addTurn = async (
    words: string,
    from: HubCaptureSource,
    result: HubComposerResult,
    context?: HubComposerContext,
    auto = false,
  ) => {
    const previous = turns[turns.length - 1];
    // Moving on without undoing keeps the last reading (logged for the classifier's evals).
    if (previous)
      void keepReading(previous.result.decisionId)
        .unwrap()
        .catch(() => undefined);
    // A new idea starts its own conversation (owner, 12-10): earlier ideas are not kept on Home
    // as "Earlier today · Open" rows; they are in the Roadmap list.
    setTurns(prev =>
      result.capture
        ? [{ words, source: from, result, context, auto }]
        : [...prev, { words, source: from, result, context, auto }],
    );
    setText("");
    setSource("typed");
    setFresh(false);
    await startIfNew(result);
  };

  /**
   * "Start a new idea instead": an explicit override, straight to the front door, as an
   * Opportunity (12-15: the button names the kind, so the control moves to it too).
   */
  const sendNew = async () => {
    const words = text.trim();
    if (!words || isLoading) return;
    setChatting(true);
    try {
      const context = collectBugReportContext(location);
      await addTurn(
        words,
        source,
        await sendComposer({ words, source, context, kind: "opportunity" }).unwrap(),
        context,
      );
    } catch (error) {
      toast.error(hubErrorMessage(error, c.sendFailed));
    }
  };

  /**
   * Every message from the box goes through `sendFromComposer`: while the Hub's question waits it
   * answers it (it never becomes another idea); otherwise it goes to the front door.
   */
  const send = async () => {
    const words = text.trim();
    if (!words || isLoading) return;
    const card = replying ? reply.card : null;
    // With the agent on, anything can be said in the chat (a correction, a question back).
    if (replying && !card && !agentOn) return;
    setChatting(true);
    // The hint was on screen for this send: it counts as one of its first uses.
    if (hint?.show && !reply.reason) hint.used();
    // 12-15: after the Hub answered a question here, the next question carries that chat on.
    const chatId = replying
      ? undefined
      : (latest?.result.answer?.chatId ?? latest?.result.request?.chatId);
    const out = await sendFromComposer({
      ideaId: replying ? latestIdea?.id : undefined,
      questionId: card?.id,
      chatId,
      text: words,
      source,
      kind: replying ? undefined : "auto",
    });
    if (out.kind === "captured") await addTurn(words, source, out.result, out.context, !replying);
    // The agent's reply (and any idea it started, with Undo) shows in the chat below.
    else if (out.kind === "answered" || out.kind === "agent") {
      setText("");
      setSource("typed");
    }
  };

  /** A new idea is always a deliberate choice: send what's typed as new, or make the next one new. */
  const startNew = () => {
    if (text.trim()) void sendNew();
    else {
      setFresh(true);
      boxRef.current?.focus();
    }
  };

  /**
   * 12-18: the one box was not sure, so nothing was done: the same words go again as the kind
   * the person picks, and that reply takes the unsure turn's place.
   */
  const pickKind = async (turn: Turn, picked: HubKindChoice) => {
    try {
      const context = collectBugReportContext(location);
      const result = await sendComposer({
        words: turn.words,
        source: turn.source,
        context,
        kind: picked,
      }).unwrap();
      setTurns(prev => prev.filter(t => t.result.decisionId !== turn.result.decisionId));
      await addTurn(turn.words, turn.source, result, context);
    } catch (error) {
      toast.error(hubErrorMessage(error, c.sendFailed));
    }
  };

  // "New Opportunity": an explicit button (owner, 12-18), never guessed from the words.
  const newOpportunity = showKinds ? (
    <div className="-mt-1.5 flex items-center justify-between gap-3 text-xs text-typography-700">
      {/* A phone has room for the whole sentence on two lines (12-18); a wide screen, one. */}
      <span className="min-w-0 md:truncate">{captureCopy.auto.hint}</span>
      <button
        type="button"
        disabled={isLoading || !text.trim()}
        onClick={() => void sendNew()}
        title={captureCopy.auto.newOpportunityHelp}
        data-testid="new-opportunity"
        className="min-h-8 shrink-0 border border-primary-500 bg-white px-3 text-sm text-primary-500 hover:bg-primary-50 disabled:opacity-50"
      >
        {captureCopy.auto.newOpportunity}
      </button>
    </div>
  ) : null;

  const composer = (
    <>
      <HubComposerBox
        id="hub-capture"
        boxRef={boxRef}
        label={replying ? interviewCopy.replyLabel : c.inputLabel}
        value={text}
        onChange={value => {
          setText(value);
          if (!value.trim()) setSource("typed");
        }}
        onSpoken={onSpoken}
        onSend={() => void send()}
        placeholder={
          replying
            ? hint && !hint.show && !reply.reason
              ? shellCopy.hints.replyPlaceholder
              : c.replyPlaceholder
            : showKinds
              ? captureCopy.auto.placeholder
              : freshThread
                ? c.act.placeholder
                : c.examples[example]
        }
        disabled={replying && !reply.card && !agentOn}
        busy={isLoading}
        sendLabel={c.send}
        busyNote={replying ? interviewCopy.replying : c.sending}
      />
      {(replying || (fresh && reply.card)) && (
        <div className="-mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-typography-700">
          {/* "Start a new idea" mode and why the box is off are state, not hints: they stay. */}
          <span className="min-w-0 flex-1">
            {fresh
              ? c.newIdeaHint
              : (reply.reason ??
                (hint?.show
                  ? agentOn && !reply.card
                    ? interviewCopy.agentHint
                    : c.replyHint
                  : null))}
          </span>
          {fresh ? (
            <Button kind="ghost" size="sm" onClick={() => setFresh(false)}>
              {c.replyInstead}
            </Button>
          ) : (
            <button
              type="button"
              disabled={isLoading}
              onClick={startNew}
              className="min-h-8 border border-primary-500 bg-white px-3 text-sm text-primary-500 hover:bg-primary-50 disabled:opacity-50"
            >
              {c.newIdeaInstead}
            </button>
          )}
        </div>
      )}
    </>
  );

  if (freshThread)
    return (
      <main
        data-testid="product-hub-home"
        className="h-full overflow-y-auto bg-background-secondary"
      >
        <div className="mx-auto flex w-full max-w-[820px] flex-col gap-4 px-4 pb-10 pt-8 md:pt-16">
          {/* Serif, like the page's other titles (board K); a plain greeting while it reads. */}
          <h2
            data-testid="home-today"
            className="m-0 text-center font-serif text-2xl font-normal text-typography-900 md:text-3xl"
          >
            {needs.data ? c.act.today(needN) : c.greeting(name)}
          </h2>
          <div className="flex flex-col gap-3">
            {composer}
            {newOpportunity}
          </div>
          {needs.data && <HomeNeeds key={freshHome ?? 0} data={needs.data} groups={groups} />}
        </div>
      </main>
    );

  return (
    <main
      data-testid="product-hub-home"
      className="mx-auto flex h-full w-full max-w-[1400px] flex-col gap-4 px-4 py-4 md:px-6 md:py-5"
    >
      <section
        aria-label={c.hub}
        className="flex min-h-[60vh] min-w-0 flex-1 flex-col gap-3.5 lg:min-h-0"
      >
        <div className="shrink-0">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            {/* Board K: the greeting is a title, set in Serif. */}
            <h1 className="m-0 font-serif text-xl font-normal text-typography-900 md:text-2xl">
              {c.greeting(name)}
            </h1>
            {latestIdea && reply.data?.checks?.total ? (
              <ChecksChip rail={reply.data.checks} />
            ) : null}
          </div>
          <p className="m-0 mt-0.5 text-sm text-typography-700">{c.prompt}</p>
        </div>

        <div
          ref={threadRef}
          data-testid="hub-thread"
          className="relative flex min-h-0 flex-1 flex-col overflow-y-auto"
        >
          {/* `mt-auto` anchors the thread to the bottom, next to the composer. */}
          <div className="mt-auto flex flex-col gap-3.5">
            {earlier.length > 0 && (
              <ul className="m-0 flex list-none flex-col gap-2 p-0">
                {earlier.map(turn => (
                  <li key={turn.result.decisionId}>
                    {turn.result.capture ? (
                      <EarlierIdea
                        idea={turn.result.capture.idea}
                        suspect={!!listed && !listed.has(turn.result.capture.idea.id)}
                        onGone={dropIdea}
                      />
                    ) : (
                      <div className="flex items-start gap-3 border border-border-light bg-white px-4 py-2 text-sm text-typography-900">
                        <span className="whitespace-nowrap text-xs text-typography-700">
                          {c.earlierToday}
                        </span>
                        <span
                          className="line-clamp-3 min-w-0 flex-1 break-words"
                          title={turn.words}
                        >
                          {turn.words}
                        </span>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}

            {latest && (
              <div className="flex flex-col gap-3" aria-live="polite">
                <div className="max-w-[80%] self-end whitespace-pre-wrap bg-primary-500 px-4 py-3 text-md leading-normal text-white">
                  <span className="sr-only">{c.you}: </span>
                  {latest.words}
                </div>
                {latest.result.reading === "unsure" && latest.result.choices ? (
                  <KindChooser
                    choices={latest.result.choices}
                    busy={isLoading}
                    onPick={kind => void pickKind(latest, kind)}
                  />
                ) : latest.result.note ? (
                  <NoteReply
                    note={latest.result.note}
                    busy={isLoading}
                    onWasQuestion={
                      latest.auto && latest.result.reading === "note"
                        ? () => void switchTo(latest, "question")
                        : undefined
                    }
                  />
                ) : latest.result.fromBug && latest.result.capture ? (
                  <BugKeptAsNote
                    idea={latest.result.capture.idea}
                    code={latest.result.bug?.code ?? null}
                  />
                ) : latest.result.bug ? (
                  <BugReply
                    key={latest.result.decisionId}
                    bug={latest.result.bug}
                    context={latest.context}
                    busy={isLoading}
                    onIsIdea={() => void switchTo(latest, "idea")}
                    onUndo={() => void undoBugTurn(latest)}
                  />
                ) : latest.result.capture ? (
                  <>
                    {/*
                     * Chunk 10q: "This was a question" lives in the reply's Change menu, and the
                     * idea's title is the way to its page. The interview goes on inside the reply,
                     * as one chat, until the idea is an Opportunity.
                     */}
                    <FirstReply
                      key={latest.result.capture.idea.id}
                      result={latest.result.capture}
                      onIdea={replaceIdea(latest.result.capture.idea.id)}
                      starting={starting}
                      onWasQuestion={
                        answered === 0 && !isLoading
                          ? () => void switchTo(latest, "question")
                          : undefined
                      }
                    >
                      <IdeaInterview
                        key={`chat-${latest.result.capture.idea.id}`}
                        ideaId={latest.result.capture.idea.id}
                        opportunityCode={opportunityCode}
                        underFirstReply
                        ideaTitle={latest.result.capture.idea.title}
                        onNotAnIdea={
                          answered === 0 && !isLoading
                            ? () => void switchTo(latest, "question")
                            : undefined
                        }
                      />
                    </FirstReply>
                  </>
                ) : latest.result.request ? (
                  <AgentReply key={latest.result.decisionId} reply={latest.result.request} />
                ) : latest.result.answer ? (
                  <>
                    <AgentReply
                      key={latest.result.decisionId}
                      reply={latest.result.answer}
                      saving={isLoading}
                      onSaveAsIdea={() => void switchTo(latest, "idea")}
                      onSaveAsNote={latest.auto ? () => void switchTo(latest, "note") : undefined}
                    />
                    {threadIdea && <ContinueOnIdea idea={threadIdea} />}
                  </>
                ) : null}
              </div>
            )}
          </div>
        </div>

        <div className="flex shrink-0 flex-col gap-2">
          <WaitingLine />
          <div className="flex flex-col gap-3">
            {composer}
            {newOpportunity}
          </div>
        </div>
      </section>
    </main>
  );
};
