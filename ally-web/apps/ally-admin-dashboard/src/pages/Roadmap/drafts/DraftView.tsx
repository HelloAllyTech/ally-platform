import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

import { Tick } from "@icons";
import { AnimatePresence, motion } from "framer-motion";
import { useDispatch } from "react-redux";
import { useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";

import { Button, OverflowMenu, OverflowMenuItem, SkeletonText } from "@ally-ui-mono/ui-shared";
import { roadmapV2API, useGetRoadmapProductGoalsQuery } from "@api";
import { ROUTES, en } from "@constants";
import { useUser } from "@hooks";

import { AllowanceNotice } from "./AllowanceNotice";
import { ChecksPanel } from "./ChecksPanel";
import { DraftConflict } from "./DraftConflict";
import { DraftAnswerBox, DraftConversation, TurnError } from "./DraftConversation";
import { DraftHeader, draftTitleOf } from "./DraftHeader";
import { agoText, errorCode, markFirstSubmit, newlyMet } from "./draftUtils";
import { HighlightedTextBox } from "./HighlightedTextBox";
import { IdeaAgentFindings } from "./IdeaAgentFindings";
import { QualityPanel } from "./QualityPanel";
import { SimilarIdeas } from "./SimilarIdeas";
import { SplitCard } from "./SplitCard";
import {
  SubmitChoice,
  SubmitChoiceState,
  initialSubmitChoice,
  submitChoiceProblem,
  toSubmitChoice,
} from "./SubmitChoice";
import { useRequestRoadmapTransferMutation } from "../../../api/roadmapTransfers";
import {
  useAddRoadmapDraftToMutation,
  useDiscardRoadmapDraftMutation,
  useGetRoadmapDraftQuery,
  useReopenRoadmapDraftCheckMutation,
  useRestoreRoadmapDraftMutation,
  useRoadmapDraftTurnMutation,
  useSplitRoadmapDraftMutation,
  useSubmitRoadmapDraftMutation,
} from "../../../api/roadmapV2Flow";
import { haptic, motionTransition, useReducedMotionPreference } from "../../../motion";
import { BottomSheet } from "../components/BottomSheet";
import { DockedColumn } from "../components/ComposerDock";
import { DictationButton } from "../components/DictationButton";
import { RoadmapDialog } from "../components/RoadmapDialog";
import { RoadmapDropdown } from "../components/RoadmapDropdown";
import { TransferMenu, TransferPending } from "../components/TransferControls";
import { typeInText } from "../hooks/useDictation";
import { DRAFT_TEXT_MAX, useDraftAutosave } from "../hooks/useDraftAutosave";
import { useOutbox } from "../hooks/useOutbox";
import { RoadmapBreakpoint } from "../hooks/useRoadmapBreakpoint";
import { useRoadmapJobTimer } from "../hooks/useRoadmapJobTimer";
import { useKeyboardInset } from "../hooks/useVisualViewport";
import { shortDate } from "../utils/copy";
import { isOfflineError } from "../utils/deviceStore";

import type {
  RoadmapDraftCheck,
  RoadmapDraftDetail,
  RoadmapFlowError,
} from "../../../types/roadmapV2Flow";

interface DraftViewProps {
  /** Undefined on New idea: the draft is made by the first save. */
  code?: string;
  breakpoint: RoadmapBreakpoint;
  headingRef?: React.Ref<HTMLHeadingElement>;
  initialText?: string;
  /**
   * Where the page moves once the first words have made the draft and its code. Left out, it is the
   * draft's own page; My drafts passes its own list-and-pane address, so a new draft stays in the
   * pane beside the list.
   */
  createdTo?: (code: string) => string;
}

/**
 * New idea's page (§4.2, D3, D9): the same card the idea keeps for life, in its Draft state. Its
 * header is the submitted card's banner (code, title, tracker, the structured fields), and under it
 * the page lays out like a chat: the conversation, checks and findings scroll, and the box you
 * write in is docked at the bottom and never moves (2026-12-03). The text box autosaves to the
 * device and then the server; Check my idea ticks what the words already meet, quoting them; the 🎤
 * turns speech into editable text (off until pressed); Submit unlocks once every check is met.
 *
 * Widths (§4.17): a phone gets one column with a count pill ("3 of 8") that opens the checks sheet,
 * and the dock carries the mic and a Submit under the box; a tablet puts the checks in a side
 * column; laptop and desktop are as the plan's sketch.
 */
export const DraftView: React.FC<DraftViewProps> = ({
  code,
  breakpoint,
  headingRef,
  initialText,
  createdTo,
}) => {
  const {
    data: draft,
    isLoading,
    isError,
    error,
    refetch,
  } = useGetRoadmapDraftQuery(code ?? "", { skip: !code });
  const copy = en.roadmapV2;

  if (code && isLoading) {
    return (
      <div className="flex flex-col gap-4 p-4" aria-busy="true">
        <SkeletonText heading width="40%" />
        <SkeletonText paragraph lineCount={4} />
      </div>
    );
  }
  if (code && (isError || !draft)) {
    const missing = (error as { status?: unknown })?.status === 404;
    return (
      <div className="flex flex-col items-start gap-3 p-6" role="alert">
        <p className="text-sm text-typography-primary">
          {missing ? copy.itemNotFound : copy.draft.loadError}
        </p>
        {!missing && (
          <Button kind="tertiary" size="sm" onClick={() => refetch()}>
            {copy.retry}
          </Button>
        )}
      </div>
    );
  }
  return (
    <DraftEditor
      key={code ?? "new"}
      code={code}
      draft={draft}
      breakpoint={breakpoint}
      headingRef={headingRef}
      initialText={initialText}
      createdTo={createdTo}
    />
  );
};

const DraftEditor: React.FC<DraftViewProps & { draft?: RoadmapDraftDetail }> = ({
  code,
  draft,
  breakpoint,
  headingRef,
  initialText,
  createdTo,
}) => {
  const reduced = useReducedMotionPreference();
  const copy = en.roadmapV2.draft;
  const navigate = useNavigate();
  const location = useLocation();
  const dispatch = useDispatch();
  const isPhone = breakpoint === "phone";
  const touch = isPhone || breakpoint === "tablet";
  // Drafts are shared, but only their author works on one: someone else's reads until claimed.
  const notMine = draft?.mine === false;
  const readOnly = !!draft?.archivedAt || notMine;
  // Claiming is a request: the current author accepts it before the draft changes hands.
  const [requestTransfer, { isLoading: claiming }] = useRequestRoadmapTransferMutation();
  const { user: viewer } = useUser();
  const pendingTransfer = draft?.pendingTransfer;
  const doClaim = async () => {
    if (!code) return;
    try {
      const result = await requestTransfer({ subject: "draft", code, kind: "claim" }).unwrap();
      toast.success(
        result.status === "accepted"
          ? copy.claimed
          : en.roadmapV2.transfer.claimSent(result.recipient?.name ?? draft?.author?.name ?? ""),
      );
    } catch (error) {
      const message = (error as { data?: { message?: unknown } } | undefined)?.data?.message;
      toast.error(typeof message === "string" ? message : copy.claimFailed);
    }
  };

  const textRef = useRef<HTMLTextAreaElement>(null);
  const caretFromNew = (location.state as { caret?: number } | null)?.caret;

  // P8 job timing (§4.16): New idea opening starts "capture an idea", the first save (the draft
  // exists) ends it; a draft's page opening starts "draft to submitted", Submit ends it.
  const jobs = useRoadmapJobTimer();
  useEffect(() => {
    if (!code) jobs.start("capture_idea", { restart: true });
    else if (!readOnly) jobs.start("draft_to_submitted", { itemId: code });
    // On arrival, per draft.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, readOnly]);

  const autosave = useDraftAutosave({
    code,
    server: draft,
    initialText,
    readOnly,
    onCreated: created => {
      jobs.complete("capture_idea", { itemId: created.code });
      // The draft has its code: the page moves to it, keeping the caret where it was.
      navigate((createdTo ?? ROUTES.ROADMAP_IDEA)(created.code), {
        replace: true,
        state: { caret: textRef.current?.selectionStart ?? undefined },
      });
    },
  });

  // Coming from New idea, the caret carries over; on a fresh page focus the box for a new draft.
  useLayoutEffect(() => {
    const el = textRef.current;
    if (!el) return;
    if (typeof caretFromNew === "number") {
      el.focus();
      el.setSelectionRange(caretFromNew, caretFromNew);
    } else if (!code || (!!draft && !draft.text.trim())) {
      // A new page, or a draft with nothing written yet (Start new draft): ready to type.
      el.focus();
    }
    // Only on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── turns ─────────────────────────────────────────────────────────────────────────────────────
  const [turn] = useRoadmapDraftTurnMutation();
  const [reopen] = useReopenRoadmapDraftCheckMutation();
  const [submit] = useSubmitRoadmapDraftMutation();
  const [splitDraft] = useSplitRoadmapDraftMutation();
  const [addTo] = useAddRoadmapDraftToMutation();
  const [discard] = useDiscardRoadmapDraftMutation();
  const [restore] = useRestoreRoadmapDraftMutation();

  const [running, setRunning] = useState(false);
  const [turnError, setTurnError] = useState<TurnError>(null);
  // "Fill it in yourself" was removed (2026-11-18): a draft is finished by its interview, so a
  // failing agent only says so, and Check my idea is tried again.
  const noteFailure = (kind: TurnError) => setTurnError(kind);
  const noteSuccess = () => {
    setTurnError(null);
  };

  const classify = (error: unknown): TurnError => {
    const c = errorCode(error);
    if (c === "plan_ceiling_reached" || c === "idea_cap_reached") return "ceiling";
    if (c === "text_missing") return "needs_text";
    if (c === "assistant_unavailable" || (error as { status?: unknown })?.status === 503)
      return "unavailable";
    return "other";
  };

  const check = useCallback(async () => {
    if (!code || running) return;
    setRunning(true);
    await autosave.flush();
    try {
      await turn({ code }).unwrap();
      noteSuccess();
    } catch (error) {
      noteFailure(classify(error));
    } finally {
      setRunning(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, running, autosave.flush, turn]);

  const outbox = useOutbox({
    target: code,
    send: async entry => {
      setRunning(true);
      try {
        await turn({
          code: entry.target,
          answer: entry.text,
          idempotencyKey: entry.idempotencyKey,
        }).unwrap();
        noteSuccess();
      } catch (error) {
        // Offline isn't the assistant failing: the answer waits on the device instead.
        if (!isOfflineError(error)) noteFailure(classify(error));
        throw error;
      } finally {
        setRunning(false);
      }
    },
  });

  // ── checks ────────────────────────────────────────────────────────────────────────────────────
  const [glow, setGlow] = useState<{ quote: string; token: number } | null>(null);
  const [glowMessage, setGlowMessage] = useState<{ id: string; token: number } | null>(null);
  const showEvidence = (c: RoadmapDraftCheck) => {
    if (!c.evidence) return;
    if (c.evidence.from === "answer" && c.evidence.messageId) {
      setGlowMessage({ id: c.evidence.messageId, token: Date.now() });
    } else {
      setGlow({ quote: c.evidence.quote, token: Date.now() });
    }
  };
  const previousChecks = useRef(draft?.checks);
  useEffect(() => {
    const before = previousChecks.current;
    previousChecks.current = draft?.checks;
    const fresh = newlyMet(before, draft?.checks);
    // Only after the first load: a check met by an earlier visit doesn't glow.
    if (fresh.length && before) {
      const fromText = fresh.find(c => c.evidence?.from === "text");
      if (fromText) setGlow({ quote: fromText.evidence!.quote, token: Date.now() });
      const fromAnswer = fresh.find(c => c.evidence?.from === "answer" && c.evidence.messageId);
      if (fromAnswer) setGlowMessage({ id: fromAnswer.evidence!.messageId!, token: Date.now() });
    }
  }, [draft?.checks]);

  const notQuite = async (c: RoadmapDraftCheck) => {
    if (!code) return;
    try {
      await reopen({ code, checkId: c.id }).unwrap();
    } catch {
      toast.error(copy.notQuiteFailed);
      return;
    }
    void check();
  };

  // ── submit ────────────────────────────────────────────────────────────────────────────────────
  const total = draft?.checksTotal ?? 0;
  const met = draft?.checksMet ?? 0;
  // One answer, from the server (US-07): the eight checks, the quality bar, the size and the goal.
  // The panel, this button, the phone bar and My drafts all read it, so "ready" never means one
  // thing here and another at Submit. An older server sends none, and the page falls back to the
  // eight checks plus its own `canSubmit`.
  const isSplit = (draft?.splitInto?.length ?? 0) > 0;
  const readiness = draft?.readiness;
  const complete = readiness
    ? readiness.ready && !isSplit
    : !!draft && total > 0 && met >= total && draft.canSubmit !== false && !isSplit;
  // Why Submit is locked, as a sentence: never "Unlocks at 8 of 8 (now 8)".
  const submitBlockedReason = complete
    ? null
    : isSplit
      ? copy.split.submitBlocked
      : (readiness?.summary ??
        (total > 0 && met >= total && draft?.quality && !draft.quality.passed
          ? copy.quality.notPassedHelp
          : copy.submitLocked(met, total)));
  // Did the idea agent grade it at all? A quality score is the server's own sign of that, and it is
  // what Submit looks at; with none the draft was never graded, otherwise it graded but isn't ready.
  const agentGraded = !!draft?.quality;
  const [confirmOpen, setConfirmOpen] = useState(false);
  /** The Owner's "Submit without agent check" (US-05) shares the dialog with a plainer body. */
  const [skipCheck, setSkipCheck] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [sealed, setSealed] = useState(false);

  // "What will be submitted" (audit rec. 6). A new statement from the agent replaces the edits.
  const textMax = draft?.textMax ?? DRAFT_TEXT_MAX;
  const proposal = draft?.proposal ?? null;
  const [choice, setChoice] = useState<SubmitChoiceState>(() => initialSubmitChoice(proposal));
  const proposalKey = proposal ? `${proposal.title}\n${proposal.statement}` : "";
  useEffect(() => {
    setChoice(initialSubmitChoice(proposal));
    // Only when the agent's version itself changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [proposalKey]);
  const choiceProblem = proposal && !skipCheck ? submitChoiceProblem(choice, textMax) : null;
  // ONE title model (US-08): the server says what the title will be (the idea agent's own, else the
  // first line of the author's words) and the dialog starts from exactly that. Whatever the author
  // types replaces it, and what is typed is what is filed.
  const [title, setTitle] = useState("");
  const titleEdited = useRef(false);
  const filingTitle = draft?.filing?.title ?? proposal?.title ?? "";
  useEffect(() => {
    if (!confirmOpen || titleEdited.current) return;
    setTitle(filingTitle);
    // Each time the dialog opens, until the author types.
  }, [confirmOpen, filingTitle]);
  const titleReady = title.trim().length > 0;
  /** The text that will sit under the title, per the choice: shown before Submit. */
  const filingSummary =
    !skipCheck && choice.use === "agent" && proposal
      ? choice.statement.trim()
      : (draft?.filing?.summary.mine ?? autosave.text.trim());
  const summaryFrom =
    !skipCheck && choice.use === "agent" && proposal
      ? copy.filingPreview.summaryAgent
      : copy.filingPreview.summaryMine;

  const openSubmit = (skip: boolean) => {
    setSkipCheck(skip);
    setConfirmOpen(true);
  };

  const doSubmit = async () => {
    if (!code || !draft || submitting || !titleReady) return;
    setSubmitting(true);
    await autosave.flush();
    const goalId = autosave.goalId ?? draft.suggestedGoal?.id ?? undefined;
    try {
      const result = await submit({
        code,
        title: title.trim(),
        ...(goalId ? { goalId } : {}),
        // Only a page that showed the choice sends one; with none the server files the text as is.
        ...(proposal && !skipCheck ? { choice: toSubmitChoice(choice) } : {}),
        ...(skipCheck ? { skipAgentCheck: true } : {}),
      }).unwrap();
      jobs.complete("draft_to_submitted", { itemId: code });
      setConfirmOpen(false);
      haptic(10);
      if (result.firstSubmit) markFirstSubmit(code);
      // The private outline turns solid and the banner collapses, then the idea page takes over
      // and its tracker draws step 1 in (§4.18 "Submit", slow · expressive).
      setSealed(true);
      window.setTimeout(
        () => {
          dispatch(roadmapV2API.util.upsertQueryData("getRoadmapItem", code, result.item) as never);
        },
        reduced ? 100 : 400,
      );
    } catch (error) {
      setSubmitting(false);
      const c = errorCode(error);
      if (c === "goal_required") toast.error(copy.submitGoalNeeded);
      else if (c === "text_missing") toast.error(readiness?.summary ?? copy.submitFailed);
      else if (c === "checks_incomplete") toast.error(copy.submitChecksMissing);
      else if (c === "no_statement") toast.error(copy.submitNoStatement);
      else if (c === "statement_empty") toast.error(copy.submitStatementEmpty);
      else if (c === "too_long") toast.error(copy.submitTooLong(textMax));
      else if (c === "quality_below_bar") {
        const data = (error as RoadmapFlowError)?.data;
        const weakest = draft.quality?.dimensions.find(d => d.id === data?.weakest)?.label ?? null;
        toast.error(
          copy.submitQualityBelowBar(
            Math.round(data?.score ?? draft.quality?.score ?? 0),
            Math.round(data?.passScore ?? draft.quality?.passScore ?? 0),
            weakest,
          ),
        );
      } else if (c === "needs_split") toast.error(copy.submitNeedsSplit);
      else if (c === "not_sized") toast.error(copy.submitNotSized);
      else if (c === "already_split") toast.error(copy.submitAlreadySplit);
      else toast.error(copy.submitFailed);
    }
  };

  // ── similar, discard, restore ─────────────────────────────────────────────────────────────────
  const onAddTo = async (target: string) => {
    if (!code) return;
    try {
      await autosave.flush();
      const result = await addTo({ code, target }).unwrap();
      toast.success(result.voted ? copy.addedMyPoint(target) : copy.addedMyPointNoVote(target));
      navigate(ROUTES.ROADMAP_IDEA(result.target?.code ?? target));
    } catch {
      toast.error(copy.addMyPointFailed);
    }
  };

  const [discardOpen, setDiscardOpen] = useState(false);
  const doDiscard = async () => {
    setDiscardOpen(false);
    if (!code) {
      navigate(ROUTES.ROADMAP_DRAFTS);
      return;
    }
    try {
      await discard(code).unwrap();
      toast.success(copy.discarded);
      navigate(ROUTES.ROADMAP_DRAFTS, { replace: true });
    } catch {
      toast.error(copy.discardFailed);
    }
  };

  const doRestore = async () => {
    if (!code) return;
    try {
      await restore(code).unwrap();
    } catch {
      toast.error(copy.restoreFailed);
    }
  };

  const [splitting, setSplitting] = useState(false);
  const doSplit = async () => {
    if (!code || splitting) return;
    setSplitting(true);
    await autosave.flush();
    try {
      await splitDraft(code).unwrap();
    } catch {
      toast.error(copy.split.failed);
    } finally {
      setSplitting(false);
    }
  };

  // ── goal ──────────────────────────────────────────────────────────────────────────────────────
  const { data: goals } = useGetRoadmapProductGoalsQuery();
  const goalList = Array.isArray(goals) ? goals : [];
  const suggested = draft?.suggestedGoal;

  // ── phone chrome ──────────────────────────────────────────────────────────────────────────────
  const [checksSheet, setChecksSheet] = useState(false);
  const keyboardInset = useKeyboardInset();

  // ── render ────────────────────────────────────────────────────────────────────────────────────
  const savedLine = <SaveStatus state={autosave.status} savedAt={autosave.savedAt} />;

  const textBox = (
    <div className="flex flex-col gap-1">
      <label htmlFor={`roadmap-draft-text-${code ?? "new"}`} className="sr-only">
        {copy.textLabel}
      </label>
      <div className="flex items-start gap-2">
        <div
          className={`min-w-0 flex-1 rounded border focus-within:border-primary-600 ${
            readOnly ? "border-transparent" : "border-border-light bg-white"
          }`}
        >
          {/* Long words scroll inside the box, so the dock never grows past a third of the card. */}
          <div className={readOnly ? undefined : "max-h-[34vh] overflow-y-auto"}>
            <HighlightedTextBox
              id={`roadmap-draft-text-${code ?? "new"}`}
              textareaRef={textRef}
              value={autosave.text}
              onChange={autosave.setText}
              glow={glow}
              minRows={readOnly ? 3 : 2}
              readOnly={readOnly}
              placeholder={copy.textPlaceholder}
              aria-describedby={`roadmap-draft-help-${code ?? "new"}`}
            />
          </div>
        </div>
        {!readOnly && !isPhone && (
          <DictationButton
            code={code}
            boxLabel={copy.textLabel}
            onText={words => typeInText(autosave.text, words, autosave.setText, reduced)}
          />
        )}
      </div>
      <p
        id={`roadmap-draft-help-${code ?? "new"}`}
        className="m-0 flex justify-between gap-2 text-xs text-typography-secondary"
      >
        <span className={isPhone ? "sr-only" : undefined}>{copy.textHelp}</span>
        {/* The one limit, shared with the capture box and with what Submit files. */}
        <span className="shrink-0 tabular-nums">
          {copy.textCount(autosave.text.length, textMax)}
        </span>
      </p>
    </div>
  );

  const goalField = (
    <div className="flex flex-wrap items-end gap-3">
      <div className="w-64 max-w-full">
        <RoadmapDropdown
          id={`roadmap-draft-goal-${code ?? "new"}`}
          labelText={`${copy.goal} ${copy.goalRequired}`}
          size="sm"
          // Defaults to the idea agent's suggestion, so Submit never hits "pick a goal" after the
          // celebration. Choosing one yourself replaces it.
          value={autosave.goalId ?? suggested?.id ?? ""}
          disabled={readOnly}
          options={[
            { value: "", label: copy.goalNone },
            ...goalList.map(g => ({ value: g.id, label: g.name })),
          ]}
          onChange={value => autosave.setGoalId(value || null)}
        />
      </div>
      {suggested && !autosave.goalId && !readOnly && (
        <span className="flex items-center gap-2 text-sm text-typography-secondary">
          {copy.goalSuggested(suggested.name)}
        </span>
      )}
    </div>
  );

  const checksPanel = draft ? (
    <ChecksPanel
      draft={draft}
      met={met}
      total={total}
      readOnly={readOnly}
      checking={running}
      onCheck={() => void check()}
      onNotQuite={c => void notQuite(c)}
      onShowEvidence={c => {
        showEvidence(c);
        setChecksSheet(false);
      }}
      onSubmit={() => openSubmit(false)}
      hideSubmit={isPhone}
      submitBlockedReason={submitBlockedReason}
      ready={complete}
      onSubmitWithoutCheck={
        draft.submitWithoutAgentCheck?.allowed ? () => openSubmit(true) : undefined
      }
    />
  ) : null;

  const qualityPanel = draft ? (
    <QualityPanel quality={draft.quality ?? null} showEmpty={!!code} />
  ) : null;

  const splitCard = draft ? (
    <SplitCard
      draft={draft}
      splitting={splitting}
      readOnly={readOnly}
      onSplit={() => void doSplit()}
      onOpen={child => navigate(ROUTES.ROADMAP_IDEA(child))}
    />
  ) : null;

  const splitFromNote = draft?.splitFrom ? (
    <p className="m-0 text-xs text-typography-secondary">{copy.split.from(draft.splitFrom)}</p>
  ) : null;

  const conversation = (
    <DraftConversation
      messages={draft?.conversation ?? []}
      pending={outbox.pending}
      running={running}
      turnError={turnError}
      onRetryTurn={() => void check()}
      onRetrySend={outbox.retry}
      onCheck={() => void check()}
      // Nothing to check until something is written.
      readOnly={readOnly || !code || !autosave.text.trim()}
      glowMessageId={glowMessage}
      large={isPhone}
    />
  );

  const allowance = draft ? <AllowanceNotice draft={draft} touch={touch} /> : null;

  const findings = (
    <IdeaAgentFindings brief={draft?.brief ?? null} variant="live" showEmpty={!!code} />
  );

  const submitChoice =
    complete && !readOnly ? (
      <SubmitChoice
        authorText={autosave.text}
        proposal={proposal}
        max={textMax}
        value={choice}
        onChange={setChoice}
      />
    ) : null;

  const similar = (
    <SimilarIdeas
      code={code}
      text={autosave.text}
      readOnly={readOnly}
      saved={autosave.status === "saved"}
      onAddTo={onAddTo}
    />
  );

  // One composer, docked: the idea's words, and — once the idea agent has asked something — a
  // switch to reply to it. Both stay mounted, so nothing typed in one is lost by looking at the other.
  const talked = (draft?.conversation?.length ?? 0) > 0;
  const lastTurn = draft?.conversation?.[draft.conversation.length - 1];
  const awaitingReply = !!lastTurn && lastTurn.from === "agent";
  const [dockMode, setDockMode] = useState<"idea" | "reply">(awaitingReply ? "reply" : "idea");
  const lastTurnId = lastTurn?.id;
  useEffect(() => {
    // A new question from the agent brings the reply box up; you can still switch back.
    if (awaitingReply) setDockMode("reply");
    // Only when the last turn itself changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastTurnId]);
  const showReply = talked && dockMode === "reply";

  const dockTabs = talked ? (
    <div role="tablist" aria-label={copy.dockLabel} className="flex gap-1">
      {(
        [
          ["idea", copy.dockIdea],
          ["reply", copy.dockReply],
        ] as const
      ).map(([key, label]) => (
        <button
          key={key}
          type="button"
          role="tab"
          aria-selected={dockMode === key}
          onClick={() => setDockMode(key)}
          className={`rounded-full px-3 py-1 text-xs ${
            dockMode === key
              ? "bg-primary-600 font-semibold text-white"
              : "bg-neutral-100 text-typography-secondary hover:bg-neutral-200"
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  ) : null;

  const phoneActions = isPhone ? (
    <div className="flex items-center gap-3">
      <DictationButton
        code={code}
        large
        boxLabel={copy.textLabel}
        onText={words => typeInText(autosave.text, words, autosave.setText, reduced)}
      />
      {complete ? (
        <Button
          kind="primary"
          size="lg"
          className="flex-1 max-w-none"
          onClick={() => openSubmit(false)}
        >
          {copy.submit}
        </Button>
      ) : (
        <button
          type="button"
          onClick={() => setChecksSheet(true)}
          className="min-h-12 flex-1 rounded border border-border-light text-sm"
        >
          {submitBlockedReason}
        </button>
      )}
    </div>
  ) : null;

  // Someone else's draft, or an archived one, reads here: there is nothing to type into.
  const dock =
    readOnly || sealed ? null : (
      <div className="flex flex-col gap-2">
        {dockTabs}
        <div hidden={showReply}>{textBox}</div>
        {talked && (
          <div hidden={!showReply}>
            <DraftAnswerBox
              code={code}
              large={isPhone}
              onAnswer={text => outbox.enqueue({ kind: "draftAnswer", text })}
            />
          </div>
        )}
        {phoneActions}
      </div>
    );

  const headerActions = (
    <>
      {savedLine}
      {isPhone && draft && (
        <button
          type="button"
          onClick={() => setChecksSheet(true)}
          className="inline-flex min-h-11 items-center rounded-full border border-border-light px-3 text-sm tabular-nums"
          aria-label={`${copy.showChecks}: ${copy.checksCountLong(met, total)}`}
        >
          {copy.checksCount(met, total)}
        </button>
      )}
      {/* Hand it to someone in the team (they accept), or cancel a request you sent. */}
      {code && draft && (
        <TransferMenu
          subject="draft"
          code={code}
          title={draft.title}
          holderId={draft.author?.id ?? null}
          holderName={draft.author?.name}
          pending={pendingTransfer}
          currentUserId={viewer?.id}
        />
      )}
      {/* Discarding is the author's alone: the server refuses anyone else. */}
      {!notMine && (
        <OverflowMenu
          aria-label={copy.moreActions}
          iconDescription={copy.moreActions}
          flipped
          size={touch ? "lg" : "sm"}
        >
          <OverflowMenuItem itemText={copy.discard} isDelete onClick={() => setDiscardOpen(true)} />
        </OverflowMenu>
      )}
    </>
  );

  return (
    <motion.div
      className="relative flex h-full min-h-0 flex-1 flex-col"
      animate={{ opacity: sealed ? 0.6 : 1 }}
      transition={motionTransition("slow", "expressive", reduced)}
      aria-label={copy.pageLabel}
    >
      <DraftHeader
        code={code}
        title={draftTitleOf(autosave.text)}
        headingRef={headingRef}
        actions={headerActions}
        goal={goalField}
        author={draft?.author}
        createdAt={draft?.createdAt}
        status={copy.privateBanner}
      />

      {notMine && !draft?.archivedAt && (
        <div
          className="flex flex-wrap items-center gap-3 border-b border-primary-200 bg-primary-50 px-4 py-2 text-sm text-typography-900"
          role="status"
        >
          <span className="min-w-0 flex-1">
            {copy.byAuthor(draft?.author?.name ?? "")} {copy.claimHelp}
          </span>
          {pendingTransfer ? (
            <TransferPending pending={pendingTransfer} currentUserId={viewer?.id} />
          ) : (
            <Button kind="primary" size="sm" disabled={claiming} onClick={() => void doClaim()}>
              {copy.claim}
            </Button>
          )}
        </div>
      )}
      {readOnly && draft?.archivedAt && (
        <div
          className="flex flex-wrap items-center gap-3 bg-neutral-50 px-4 py-2 text-sm"
          role="status"
        >
          <span>
            {copy.archived(shortDate(draft.archivedAt))}
            {notMine ? ` ${copy.byAuthor(draft.author?.name ?? "")}` : ""}
          </span>
          {/* Restoring is the author's: an archived draft is theirs to bring back. */}
          {!notMine && (
            <Button kind="tertiary" size="sm" onClick={() => void doRestore()}>
              {copy.restore}
            </Button>
          )}
        </div>
      )}
      {/* Your draft: a request someone sent you (to take it, or to hand it to you) waits here. */}
      {!notMine && pendingTransfer && (
        <div
          className="flex flex-wrap items-center gap-3 border-b border-warning-200 bg-warning-50 px-4 py-2 text-sm"
          role="status"
        >
          <TransferPending pending={pendingTransfer} currentUserId={viewer?.id} />
        </div>
      )}
      {autosave.conflict && (
        <DraftConflict
          mine={autosave.text}
          other={autosave.conflict.text}
          onChoose={autosave.resolveConflict}
        />
      )}
      {autosave.forbidden && (
        <p className="m-0 bg-warning-50 px-4 py-2 text-sm text-typography-primary" role="alert">
          {copy.saveForbidden}
        </p>
      )}

      <DockedColumn
        dock={dock}
        dockLabel={copy.dockLabel}
        dockStyle={
          isPhone
            ? {
                paddingBottom: `calc(0.75rem + env(safe-area-inset-bottom) + ${keyboardInset}px)`,
              }
            : undefined
        }
      >
        <div className="flex flex-col gap-4 px-4 py-3">
          {splitFromNote}
          {/* Not yours to edit (someone else's, or archived): the words read here, not in a box. */}
          {readOnly && textBox}
          {splitCard}
          {submitChoice}
        </div>

        {isPhone ? (
          <div className="flex flex-col gap-4 border-t border-border-light px-4 py-3">
            {conversation}
            {similar}
            {findings}
          </div>
        ) : (
          <div
            className={`grid gap-4 border-t border-border-light px-4 py-3 ${
              breakpoint === "tablet"
                ? "grid-cols-[1fr_minmax(240px,320px)]"
                : "grid-cols-[1fr_minmax(280px,360px)]"
            }`}
          >
            <div className="flex min-w-0 flex-col gap-4">
              {conversation}
              {allowance}
              {similar}
              {findings}
            </div>
            <div className="flex min-w-0 flex-col gap-4">
              {checksPanel}
              {qualityPanel}
            </div>
          </div>
        )}
      </DockedColumn>

      {isPhone && (
        <BottomSheet
          open={checksSheet}
          onClose={() => setChecksSheet(false)}
          title={copy.checksTitle}
          closeLabel={en.roadmapV2.mobile.close}
        >
          <div className="flex flex-col gap-4">
            {checksPanel}
            {qualityPanel}
          </div>
        </BottomSheet>
      )}

      <RoadmapDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title={skipCheck ? copy.submitWithoutCheckTitle : copy.submitConfirmTitle}
        primaryText={skipCheck ? copy.submitWithoutCheckConfirm : copy.submitConfirm}
        onPrimary={() => void doSubmit()}
        primaryDisabled={submitting || !titleReady || !!choiceProblem}
        secondaryText={copy.submitCancel}
        sheet={touch}
        closeLabel={copy.submitCancel}
      >
        <label
          className="mb-1 block text-sm font-medium text-typography-primary"
          htmlFor="draft-title"
        >
          {copy.titleLabel}
        </label>
        <input
          id="draft-title"
          value={title}
          maxLength={200}
          required
          disabled={submitting}
          placeholder={copy.titlePlaceholder}
          onChange={e => {
            titleEdited.current = true;
            setTitle(e.target.value.replace(/\n/g, " "));
          }}
          className="mb-1 w-full rounded border border-border-light bg-transparent px-3 py-2 text-sm text-typography-primary"
        />
        <p className="mb-3 mt-0 text-xs text-typography-secondary">
          {titleReady ? copy.titleHint : copy.titleRequired}
        </p>
        <section
          aria-label={copy.filingPreview.title}
          className="mb-3 flex flex-col gap-1 rounded bg-neutral-50 p-2"
        >
          <h3 className="m-0 text-xs font-semibold text-typography-secondary">
            {copy.filingPreview.title}
          </h3>
          <p
            className="m-0 text-sm font-semibold text-typography-primary"
            data-testid="filing-title"
          >
            {title.trim() || "—"}
          </p>
          <p className="m-0 text-xs text-typography-secondary">
            {copy.filingPreview.summaryLabel} · {summaryFrom}
          </p>
          <p
            className="m-0 max-h-32 overflow-y-auto whitespace-pre-wrap text-sm text-typography-primary"
            data-testid="filing-summary"
          >
            {filingSummary || "—"}
          </p>
        </section>
        <p className="m-0 text-sm text-typography-primary">
          {skipCheck
            ? agentGraded
              ? copy.submitWithoutCheckBodyGraded(met, total)
              : copy.submitWithoutCheckBody
            : copy.submitConfirmBody}
        </p>
      </RoadmapDialog>

      <RoadmapDialog
        open={discardOpen}
        onClose={() => setDiscardOpen(false)}
        title={copy.discard}
        primaryText={copy.discard}
        onPrimary={() => void doDiscard()}
        secondaryText={copy.submitCancel}
        danger
        sheet={touch}
        closeLabel={copy.submitCancel}
      >
        <p className="m-0 text-sm text-typography-primary">{copy.discardConfirm}</p>
      </RoadmapDialog>
    </motion.div>
  );
};

/** "Saving…" crossfades to "Saved · 2s ago" with a small ✓ (§4.18 "Autosave", fast). */
const SaveStatus: React.FC<{
  state: ReturnType<typeof useDraftAutosave>["status"];
  savedAt: number | null;
}> = ({ state, savedAt }) => {
  const reduced = useReducedMotionPreference();
  const copy = en.roadmapV2.draft;
  const [, tick] = useState(0);
  useEffect(() => {
    if (state !== "saved") return undefined;
    const id = setInterval(() => tick(t => t + 1), 5000);
    return () => clearInterval(id);
  }, [state]);
  const text =
    state === "saving"
      ? copy.saving
      : state === "saved"
        ? copy.savedAgo(agoText(savedAt))
        : state === "device"
          ? copy.savedOnDevice
          : state === "error"
            ? copy.saveFailed
            : state === "conflict"
              ? copy.conflictTitle
              : state === "forbidden"
                ? copy.notSaved
                : "";
  return (
    <span
      className="inline-flex min-h-5 items-center text-xs text-typography-secondary"
      aria-live="polite"
    >
      <AnimatePresence mode="wait" initial={false}>
        {text && (
          <motion.span
            key={state}
            className="inline-flex items-center gap-1"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={motionTransition("fast", "productive", reduced)}
          >
            {state === "saved" && <Tick size={12} aria-hidden />}
            {text}
          </motion.span>
        )}
      </AnimatePresence>
    </span>
  );
};
