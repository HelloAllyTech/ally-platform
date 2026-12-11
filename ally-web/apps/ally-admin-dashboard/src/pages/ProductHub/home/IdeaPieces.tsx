import React, { useId, useState } from "react";

import { toast } from "sonner";

import { InlineLoading } from "@ally-ui-mono/ui-shared";
import { hubErrorMessage } from "@api/productHub";
import {
  type HubCriterionState,
  type HubEvidence,
  type HubEvidenceKind,
  type HubGrade,
  type HubIdeaPiece,
  type HubIdeaPieces,
  type HubPieceEvent,
  useDecideHubProposalMutation,
  useGetHubIdeaPiecesQuery,
  useMoveHubPieceToCurrentMutation,
  useRecordHubEvidenceMutation,
  useReopenHubPieceMutation,
  useSetHubPieceNeededMutation,
  useSetUpHubPiecesMutation,
  useWithdrawHubEvidenceMutation,
} from "@api/productHubPieces";

import { DecisionCard, type DecisionOption } from "../components/DecisionCard";
import { decisionCardCopy as dc, homeCopy, piecesCopy as c, shortDate } from "../copy";
import { sourceDisplay } from "../sourceRefs";

const linkButton =
  "border-0 bg-transparent p-0 text-sm text-primary-500 underline-offset-2 hover:underline disabled:opacity-50";
const primaryButton =
  "min-h-9 border-0 bg-primary-500 px-4 text-sm text-white hover:bg-primary-600 disabled:opacity-50";
const secondaryButton =
  "min-h-9 border border-primary-500 bg-white px-4 text-sm text-primary-500 hover:bg-primary-50 disabled:opacity-50";
const field =
  "w-full border border-border-dark bg-background-secondary px-3 py-2 text-sm text-typography-900";
const labelCls = "flex flex-col gap-1 text-xs text-typography-700";

const verdictTone: Record<string, string> = {
  met: "bg-success-50 text-success-600",
  partly_met: "bg-warning-50 text-warning-600",
  missing: "bg-background-secondary text-typography-700",
};

const Chip: React.FC<{ tone: string; children: React.ReactNode; testId?: string }> = ({
  tone,
  children,
  testId,
}) => (
  <span data-testid={testId} className={`whitespace-nowrap px-2 py-0.5 text-xs ${tone}`}>
    {children}
  </span>
);

export const PieceStateChip: React.FC<{ state: HubIdeaPiece["state"] }> = ({ state }) =>
  state === "locked" ? (
    <Chip tone="bg-success-50 text-success-600">🔒 {c.locked}</Chip>
  ) : (
    <Chip tone="bg-primary-50 text-primary-600">{c.open}</Chip>
  );

const who = (e: HubEvidence) =>
  e.recordedBy === "code_check"
    ? c.codeCheck(e.recordedByCheck ?? "")
    : e.recordedBy === "judge"
      ? c.judge(e.recordedByCheck ?? "")
      : (e.recordedByName ?? c.someone);

// ── Evidence ──────────────────────────────────────────────────────────────────

const EvidenceItem: React.FC<{
  e: HubEvidence;
  ideaId: string;
  piece: HubIdeaPiece;
}> = ({ e, ideaId, piece }) => {
  const [withdraw, { isLoading }] = useWithdrawHubEvidenceMutation();
  const [asking, setAsking] = useState(false);
  const [reason, setReason] = useState("");
  const reasonId = useId();
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    try {
      await withdraw({
        ideaId,
        pieceId: piece.id,
        evidenceId: e.id,
        reason: reason.trim() || undefined,
      }).unwrap();
      setAsking(false);
    } catch (error) {
      toast.error(hubErrorMessage(error, c.withdrawFailed));
    }
  };
  const shown = e.linkedNote?.title
    ? { label: e.linkedNote.title, href: null }
    : sourceDisplay(e.sourceRef, e.sourceLabel);
  const source = shown?.label;
  return (
    <li
      data-testid="hub-evidence"
      className={`flex flex-col gap-1 border-l-2 py-1 pl-3 text-sm ${
        e.withdrawn ? "border-border-medium text-typography-700" : "border-primary-500"
      }`}
    >
      <div className="flex flex-wrap items-center gap-2 text-xs text-typography-700">
        <span className="font-semibold uppercase tracking-wide">
          {e.kind === "answer" ? c.answerKind : c.sourceKind}
        </span>
        <Chip tone={verdictTone[e.grade]}>{c.grade[e.grade]}</Chip>
        <span>{c.recordedBy(who(e), shortDate(e.createdAt) ?? "")}</span>
      </div>
      {e.quote && (
        <q className={`whitespace-pre-wrap ${e.withdrawn ? "line-through" : ""}`}>{e.quote}</q>
      )}
      {source &&
        (shown?.href ? (
          <a
            href={shown.href}
            target="_blank"
            rel="noreferrer"
            className="truncate text-xs text-primary-500"
            title={source}
          >
            {source}
          </a>
        ) : (
          <span className="truncate text-xs text-typography-700" title={source}>
            {source}
          </span>
        ))}
      {!e.counts && !e.withdrawn && (
        <span className="text-xs text-warning-600">{c.notCounted}</span>
      )}
      {e.withdrawn && (
        <span className="text-xs">
          {c.withdrawn(e.withdrawn.byName ?? c.someone, e.withdrawn.reason ?? "")}
        </span>
      )}
      {!e.withdrawn && piece.state === "open" && !asking && (
        <button
          type="button"
          className={`${linkButton} self-start text-xs`}
          onClick={() => setAsking(true)}
        >
          {c.withdraw}
        </button>
      )}
      {asking && (
        <form onSubmit={submit} className="flex flex-wrap items-end gap-2">
          <label htmlFor={reasonId} className={`${labelCls} min-w-0 flex-1`}>
            {c.withdrawReason}
            <input
              id={reasonId}
              className={field}
              value={reason}
              onChange={ev => setReason(ev.target.value)}
            />
          </label>
          <button type="submit" disabled={isLoading} className={secondaryButton}>
            {c.withdraw}
          </button>
          <button type="button" className={linkButton} onClick={() => setAsking(false)}>
            {c.cancel}
          </button>
        </form>
      )}
    </li>
  );
};

const AddEvidence: React.FC<{
  ideaId: string;
  piece: HubIdeaPiece;
  criterion: HubCriterionState;
  linkedIdeas: HubIdeaPieces["linkedIdeas"];
}> = ({ ideaId, piece, criterion, linkedIdeas }) => {
  const [record, { isLoading }] = useRecordHubEvidenceMutation();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<HubEvidenceKind>(
    criterion.evidenceRule === "source" || criterion.evidenceRule === "two_sources"
      ? "source"
      : "answer",
  );
  const [fromNote, setFromNote] = useState(false);
  const [quote, setQuote] = useState("");
  const [sourceRef, setSourceRef] = useState("");
  const [sourceLabel, setSourceLabel] = useState("");
  const [noteId, setNoteId] = useState(linkedIdeas[0]?.id ?? "");
  const [grade, setGrade] = useState<HubGrade>("met");
  const ids = { quote: useId(), ref: useId(), label: useId(), note: useId(), grade: useId() };

  const reset = () => {
    setOpen(false);
    setQuote("");
    setSourceRef("");
    setSourceLabel("");
    setGrade("met");
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const q = quote.trim();
    if (kind === "answer" && !q) return void toast.error(c.answerRequired);
    if (kind === "source" && fromNote && !q) return void toast.error(c.quoteRequired);
    if (kind === "source" && !fromNote && !sourceRef.trim())
      return void toast.error(c.sourceRequired);
    const wasLocked = piece.state === "locked";
    try {
      const next = await record({
        ideaId,
        pieceId: piece.id,
        body: {
          criterionKey: criterion.key,
          kind,
          grade,
          quote: q || undefined,
          ...(kind === "source" && fromNote
            ? { linkedIdeaId: noteId }
            : kind === "source"
              ? { sourceRef: sourceRef.trim(), sourceLabel: sourceLabel.trim() || undefined }
              : {}),
        },
      }).unwrap();
      reset();
      const after = next.pieces.find(p => p.id === piece.id);
      if (!wasLocked && after?.state === "locked")
        toast.success(c.lockedToast(piece.section ?? piece.piece.name));
    } catch (error) {
      toast.error(hubErrorMessage(error, c.saveFailed));
    }
  };

  if (!open)
    return (
      <button type="button" className={`${linkButton} self-start`} onClick={() => setOpen(true)}>
        {c.addEvidence}
      </button>
    );

  return (
    <form
      onSubmit={submit}
      aria-label={`${c.addEvidence}: ${criterion.label}`}
      className="flex flex-col gap-3 border border-border-light bg-background-secondary p-3"
    >
      {piece.state === "locked" && (
        <p className="m-0 text-xs text-typography-700">{c.stillLockedNote}</p>
      )}
      <fieldset className="m-0 flex flex-wrap gap-4 border-0 p-0 text-sm">
        <legend className="mb-1 text-xs text-typography-700">{c.kindLabel}</legend>
        {(["answer", "source"] as const).map(k => (
          <label key={k} className="flex items-center gap-1.5">
            <input
              type="radio"
              name={`kind-${criterion.key}`}
              checked={kind === k}
              onChange={() => setKind(k)}
            />
            {k === "answer" ? c.answerKind : c.sourceKind}
          </label>
        ))}
      </fieldset>
      {kind === "source" && linkedIdeas.length > 0 && (
        <fieldset className="m-0 flex flex-wrap gap-4 border-0 p-0 text-sm">
          {[false, true].map(n => (
            <label key={String(n)} className="flex items-center gap-1.5">
              <input
                type="radio"
                name={`from-${criterion.key}`}
                checked={fromNote === n}
                onChange={() => setFromNote(n)}
              />
              {n ? c.fromNote : c.fromElsewhere}
            </label>
          ))}
        </fieldset>
      )}
      {kind === "source" && fromNote && (
        <label htmlFor={ids.note} className={labelCls}>
          {c.noteLabel}
          <select
            id={ids.note}
            className={field}
            value={noteId}
            onChange={e => setNoteId(e.target.value)}
          >
            {linkedIdeas.map(n => (
              <option key={n.id} value={n.id}>
                {n.title}
              </option>
            ))}
          </select>
        </label>
      )}
      {kind === "source" && !fromNote && (
        <>
          <label htmlFor={ids.ref} className={labelCls}>
            {c.sourceRefLabel}
            <input
              id={ids.ref}
              className={field}
              value={sourceRef}
              onChange={e => setSourceRef(e.target.value)}
            />
          </label>
          <label htmlFor={ids.label} className={labelCls}>
            {c.sourceLabelLabel}
            <input
              id={ids.label}
              className={field}
              value={sourceLabel}
              onChange={e => setSourceLabel(e.target.value)}
            />
          </label>
        </>
      )}
      <label htmlFor={ids.quote} className={labelCls}>
        {kind === "answer" ? c.answerLabel : fromNote ? c.quoteFromNote : c.quoteOptional}
        <textarea
          id={ids.quote}
          rows={3}
          className={field}
          value={quote}
          onChange={e => setQuote(e.target.value)}
        />
      </label>
      <label htmlFor={ids.grade} className={labelCls}>
        {c.gradeLabel}
        <select
          id={ids.grade}
          className={field}
          value={grade}
          onChange={e => setGrade(e.target.value as HubGrade)}
        >
          {(["met", "partly_met", "missing"] as const).map(g => (
            <option key={g} value={g}>
              {c.grade[g]}
            </option>
          ))}
        </select>
      </label>
      <div className="flex gap-3">
        <button type="submit" disabled={isLoading} className={primaryButton}>
          {c.save}
        </button>
        <button type="button" className={linkButton} onClick={reset}>
          {c.cancel}
        </button>
      </div>
    </form>
  );
};

const Criterion: React.FC<{
  ideaId: string;
  piece: HubIdeaPiece;
  criterion: HubCriterionState;
  linkedIdeas: HubIdeaPieces["linkedIdeas"];
}> = ({ ideaId, piece, criterion, linkedIdeas }) => {
  const [showWithdrawn, setShowWithdrawn] = useState(false);
  const active = criterion.evidence.filter(e => !e.withdrawn);
  const withdrawn = criterion.evidence.filter(e => e.withdrawn);
  return (
    <li
      data-testid={`hub-criterion-${criterion.key}`}
      className="flex flex-col gap-2 border-t border-border-light py-3"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-medium text-typography-900">{criterion.label}</span>
        <Chip tone={verdictTone[criterion.verdict]} testId="hub-verdict">
          {c.verdict[criterion.verdict]}
        </Chip>
        <span className="text-xs text-typography-700">
          {criterion.required ? c.required : c.optional} · {c.rule[criterion.evidenceRule]}
        </span>
      </div>
      <p className="m-0 text-sm text-typography-700">{criterion.check}</p>
      {criterion.shortfall && <p className="m-0 text-xs text-warning-600">{criterion.shortfall}</p>}
      {criterion.settledBy && (
        <p
          className={`m-0 text-xs ${criterion.settledBy.by === "plan" ? "text-warning-600" : "text-typography-700"}`}
          data-testid="hub-criterion-settled"
        >
          {criterion.settledBy.by === "plan"
            ? c.evidenceToGather(criterion.settledBy.plan)
            : c.backedBy(criterion.settledBy.sources)}
        </p>
      )}
      {active.length ? (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {active.map(e => (
            <EvidenceItem key={e.id} e={e} ideaId={ideaId} piece={piece} />
          ))}
        </ul>
      ) : (
        <p className="m-0 text-xs text-typography-700">{c.noEvidence}</p>
      )}
      {withdrawn.length > 0 && (
        <>
          <button
            type="button"
            className={`${linkButton} self-start text-xs`}
            onClick={() => setShowWithdrawn(s => !s)}
          >
            {showWithdrawn ? c.hideWithdrawn : c.showWithdrawn(withdrawn.length)}
          </button>
          {showWithdrawn && (
            <ul className="m-0 flex list-none flex-col gap-2 p-0">
              {withdrawn.map(e => (
                <EvidenceItem key={e.id} e={e} ideaId={ideaId} piece={piece} />
              ))}
            </ul>
          )}
        </>
      )}
      <AddEvidence ideaId={ideaId} piece={piece} criterion={criterion} linkedIdeas={linkedIdeas} />
    </li>
  );
};

// ── Reopen and proposals (people's answers win) ───────────────────────────────

const ReopenForm: React.FC<{ ideaId: string; piece: HubIdeaPiece; onDone: () => void }> = ({
  ideaId,
  piece,
  onDone,
}) => {
  const [reopen, { isLoading }] = useReopenHubPieceMutation();
  const [keys, setKeys] = useState<string[]>([]);
  const [reason, setReason] = useState("");
  const reasonId = useId();
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!keys.length) return void toast.error(c.reopenPick);
    if (!reason.trim()) return void toast.error(c.reopenReason);
    try {
      await reopen({
        ideaId,
        pieceId: piece.id,
        criterionKeys: keys,
        reason: reason.trim(),
      }).unwrap();
      toast.success(c.reopened(piece.section ?? piece.piece.name));
      onDone();
    } catch (error) {
      toast.error(hubErrorMessage(error, c.reopenFailed));
    }
  };
  return (
    <form
      onSubmit={submit}
      aria-label={c.reopenTitle(piece.section ?? piece.piece.name)}
      className="flex flex-col gap-3 border border-border-medium bg-white p-3"
    >
      <fieldset className="m-0 flex flex-col gap-1.5 border-0 p-0 text-sm">
        <legend className="mb-1 text-xs text-typography-700">{c.reopenWhich}</legend>
        {piece.criteria.map(cr => (
          <label key={cr.key} className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={keys.includes(cr.key)}
              onChange={e =>
                setKeys(k => (e.target.checked ? [...k, cr.key] : k.filter(x => x !== cr.key)))
              }
            />
            {cr.label}
          </label>
        ))}
      </fieldset>
      <label htmlFor={reasonId} className={labelCls}>
        {c.reopenWhy}
        <textarea
          id={reasonId}
          rows={2}
          className={field}
          value={reason}
          onChange={e => setReason(e.target.value)}
        />
      </label>
      <p className="m-0 text-xs text-typography-700">{c.reopenHint}</p>
      <div className="flex gap-3">
        <button type="submit" disabled={isLoading} className={primaryButton}>
          {c.reopen}
        </button>
        <button type="button" className={linkButton} onClick={onDone}>
          {c.cancel}
        </button>
      </div>
    </form>
  );
};

const KEEP = "keep";
const REOPEN = "reopen";

/**
 * A proposal to reopen a locked piece, as the shared card (board A, Review): Keep it locked
 * (Recommended: what's locked stays settled unless a reason is good enough) or Reopen it, the
 * proposer's question as the quote, one Confirm. Only the person Settings names decides.
 */
const Proposal: React.FC<{ ideaId: string; piece: HubIdeaPiece; p: HubPieceEvent }> = ({
  ideaId,
  piece,
  p,
}) => {
  const [decide, { isLoading }] = useDecideHubProposalMutation();
  const name = piece.section ?? piece.piece.name;
  const answer = async (accept: boolean) => {
    try {
      await decide({ ideaId, pieceId: piece.id, proposalId: p.id, accept }).unwrap();
      toast.success(accept ? c.reopened(name) : dc.review.kept);
    } catch (error) {
      toast.error(hubErrorMessage(error, c.decideFailed));
    }
  };
  const by =
    p.actor === "code_check"
      ? c.codeCheck(p.actorCheck ?? "")
      : p.actor === "judge"
        ? c.judge(p.actorCheck ?? "")
        : c.agent;
  const options: DecisionOption[] = [
    { key: KEEP, label: dc.review.keep, description: dc.review.keepWhat, recommended: true },
    { key: REOPEN, label: dc.review.reopen, description: dc.review.reopenWhat },
  ];
  return (
    <DecisionCard
      kind="review"
      compact
      testId="hub-proposal"
      context={dc.review.context(by)}
      question={dc.review.question(name)}
      quote={p.detail.question ?? null}
      hint={piece.canReopen ? null : c.noReopen}
      box={false}
      options={piece.canReopen ? options : []}
      busy={isLoading}
      primary={
        piece.canReopen
          ? {
              label: dc.confirm,
              ready: d => d.picked.length > 0,
              onConfirm: d => void answer(d.picked[0] === REOPEN),
            }
          : undefined
      }
    />
  );
};

const eventText = (e: HubPieceEvent) => {
  const name = e.actorName ?? c.someone;
  if (e.kind === "locked") return c.event.locked;
  if (e.kind === "reopened") return c.event.reopened(name, e.detail.reason ?? "");
  if (e.kind === "version_moved")
    return c.event.version_moved(e.detail.from ?? 0, e.detail.to ?? 0);
  return c.event.proposal(e.status ?? "", e.decidedByName ?? c.someone);
};

// ── A piece ───────────────────────────────────────────────────────────────────

const PieceCard: React.FC<{ ideaId: string; piece: HubIdeaPiece; data: HubIdeaPieces }> = ({
  ideaId,
  piece,
  data,
}) => {
  // A proposal waiting on this piece is shown, not folded away (board A: answer it in place).
  const [expanded, setExpanded] = useState(() => piece.proposals.length > 0);
  const [reopening, setReopening] = useState(false);
  const [setNeeded] = useSetHubPieceNeededMutation();
  const [move, moving] = useMoveHubPieceToCurrentMutation();
  const bodyId = useId();

  const moveUp = async () => {
    try {
      const next = await move({ ideaId, pieceId: piece.id }).unwrap();
      const after = next.pieces.find(p => p.id === piece.id);
      toast.success(
        c.moved(
          piece.section ?? piece.piece.name,
          after?.criteriaVersion ?? 0,
          after?.state ?? "open",
        ),
      );
    } catch (error) {
      toast.error(hubErrorMessage(error, homeCopy.actionFailed));
    }
  };
  const needed = async (value: boolean) => {
    try {
      await setNeeded({ ideaId, pieceId: piece.id, needed: value }).unwrap();
    } catch (error) {
      toast.error(hubErrorMessage(error, homeCopy.actionFailed));
    }
  };

  return (
    <li data-testid={`hub-piece-${piece.piece.key}`} className="border-t border-border-light">
      <button
        type="button"
        aria-expanded={expanded}
        aria-controls={bodyId}
        onClick={() => setExpanded(x => !x)}
        className="flex w-full min-w-0 items-start gap-3 border-0 bg-transparent px-4 py-3 text-left hover:bg-background-secondary"
      >
        <span className="min-w-0 flex-1 break-words text-sm font-medium text-typography-900">
          {piece.section ?? piece.section ?? piece.piece.name}
        </span>
        <span className="hidden shrink-0 text-xs text-typography-700 sm:inline">
          {piece.needed === false ? c.notNeeded : c.requirement[piece.requirement]}
        </span>
        <span className="shrink-0 text-xs text-typography-700">
          {c.checksMet(piece.counts.met, piece.counts.total)}
        </span>
        <PieceStateChip state={piece.state} />
      </button>
      {expanded && (
        <div id={bodyId} className="flex flex-col gap-3 px-4 pb-4">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-typography-700">
            <span>{c.version(piece.criteriaVersion)}</span>
            <span>{c.requiredMet(piece.counts.requiredMet, piece.counts.required)}</span>
          </div>
          {piece.requirement === "required_if_ui" && (
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <span>{c.hasScreens}</span>
              {[true, false].map(v => (
                <label key={String(v)} className="flex items-center gap-1.5">
                  <input
                    type="radio"
                    name={`needed-${piece.id}`}
                    checked={piece.needed === v}
                    onChange={() => void needed(v)}
                  />
                  {v ? c.yes : c.no}
                </label>
              ))}
            </div>
          )}
          {piece.newerVersion && (
            <div className="flex flex-col gap-2 border border-border-light bg-primary-50 p-3 text-sm">
              <span>{c.newerVersion(piece.newerVersion)}</span>
              <span className="text-xs text-typography-700">{c.moveHint}</span>
              <button
                type="button"
                disabled={moving.isLoading}
                className={`${secondaryButton} self-start`}
                onClick={() => void moveUp()}
              >
                {c.moveTo(piece.newerVersion)}
              </button>
            </div>
          )}
          {piece.proposals.map(p => (
            <Proposal key={p.id} ideaId={ideaId} piece={piece} p={p} />
          ))}
          {piece.state === "locked" &&
            (piece.canReopen ? (
              reopening ? (
                <ReopenForm ideaId={ideaId} piece={piece} onDone={() => setReopening(false)} />
              ) : (
                <button
                  type="button"
                  className={`${secondaryButton} self-start`}
                  onClick={() => setReopening(true)}
                >
                  {c.reopen}
                </button>
              )
            ) : (
              <span className="text-xs text-typography-700">{c.noReopen}</span>
            ))}
          <ul className="m-0 list-none p-0">
            {piece.criteria.map(cr => (
              <Criterion
                key={cr.key}
                ideaId={ideaId}
                piece={piece}
                criterion={cr}
                linkedIdeas={data.linkedIdeas}
              />
            ))}
          </ul>
          {piece.otherEvidence.length > 0 && (
            <details className="text-sm">
              <summary className="cursor-pointer text-typography-700">{c.otherEvidence}</summary>
              <ul className="m-0 mt-2 flex list-none flex-col gap-2 p-0">
                {piece.otherEvidence.map(e => (
                  <EvidenceItem key={e.id} e={e} ideaId={ideaId} piece={piece} />
                ))}
              </ul>
            </details>
          )}
          {piece.history.length > 0 && (
            <details className="text-sm">
              <summary className="cursor-pointer text-typography-700">{c.history}</summary>
              <ul className="m-0 mt-2 flex list-none flex-col gap-1 p-0 text-xs text-typography-700">
                {piece.history.map(e => (
                  <li key={e.id}>
                    {shortDate(e.at)} · {eventText(e)}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
    </li>
  );
};

/**
 * An idea's pieces (chunk 05) on its page: each piece with its state and "n of m checks met",
 * opening to its criteria, each criterion's verdict and evidence, and the actions. Code decides
 * every verdict and lock; only a person reopens, and an agent's proposal waits for them.
 */
export const IdeaPieces: React.FC<{ ideaId: string }> = ({ ideaId }) => {
  const { data, isLoading, isError, refetch } = useGetHubIdeaPiecesQuery(ideaId);
  const [setUp, setting] = useSetUpHubPiecesMutation();

  const body = () => {
    if (isLoading) return <InlineLoading />;
    if (isError || !data)
      return (
        <p className="m-0 text-sm text-typography-700">
          {c.loadFailed}{" "}
          <button type="button" className={linkButton} onClick={() => void refetch()}>
            {homeCopy.retry}
          </button>
        </p>
      );
    if (!data.pinned) {
      const why = data.waitingFor ?? "setup";
      return (
        <div className="flex flex-col gap-2">
          <p className="m-0 text-sm text-typography-700">{c.waiting[why]}</p>
          {why === "setup" && (
            <button
              type="button"
              disabled={setting.isLoading}
              className={`${secondaryButton} self-start`}
              onClick={() =>
                void setUp(ideaId)
                  .unwrap()
                  .catch(error => toast.error(hubErrorMessage(error, c.setUpFailed)))
              }
            >
              {c.setUp}
            </button>
          )}
        </div>
      );
    }
    return (
      <div className="border border-border-light bg-white">
        <p
          className="m-0 px-4 pb-1 pt-3 text-sm font-medium text-typography-900"
          data-testid="hub-pieces-summary"
        >
          {c.summary(data.summary.locked, data.summary.needed)}
        </p>
        <p className="m-0 px-4 pb-3 text-xs text-typography-700">{c.intro}</p>
        <ul className="m-0 list-none p-0">
          {data.pieces
            // A piece nothing can write yet (Design doc, Engineering doc) isn't shown.
            .filter(p => !data.interviewAgents || data.interviewAgents.includes(p.piece.agent))
            .map(p => (
              <PieceCard key={p.id} ideaId={ideaId} piece={p} data={data} />
            ))}
        </ul>
      </div>
    );
  };

  return (
    <section className="flex flex-col gap-2" data-testid="hub-idea-pieces">
      <h2 className="m-0 text-base font-semibold text-typography-900">{c.title}</h2>
      {body()}
    </section>
  );
};
