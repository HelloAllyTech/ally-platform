import React, { useId, useState } from "react";

import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";

import { hubErrorMessage } from "@api/productHub";
import {
  useAcceptHubOwnerDecisionMutation,
  useGetHubOwnerDecisionQuery,
  useRejectHubOwnerDecisionMutation,
} from "@api/productHubOwnerDecisions";
import { useSendHubToBuilderMutation } from "@api/productHubRoadmap";
import { ROUTES } from "@constants";

import { homeCopy, ownerDecisionCopy, shortDate } from "../copy";
import { DraftParts } from "../home/DraftParts";
import { HubComposerBox, appendSpoken } from "../home/HubComposerBox";
import { DraftChangeTurns, IdeaDraftDocument, useDraftChange } from "../home/OwnerDecision";
import { Button } from "../HubButton";
import { Modal } from "../HubControls";
import { HubQueryState } from "../hubLive";
import { hubPath } from "../hubRoutes";
import { useAcceptPerson } from "./useAcceptPerson";

const d = ownerDecisionCopy.decide;

/**
 * 12-15 (plan.md HP11, canvas "Product owner decides"): one manual Opportunity waiting on the
 * product owners. The draft PRD on the left; on the right who sent it, any earlier feedback, a box
 * to ask for an edit in words, and Accept… (a person, or Builder) and Reject… (feedback required).
 * The first owner to decide settles it; a second one is told who did.
 */
export const OwnerDecisionPage: React.FC = () => {
  const { id = "" } = useParams();
  const query = useGetHubOwnerDecisionQuery(id, { skip: !id });
  const r = query.data;
  const [dialog, setDialog] = useState<"accept" | "reject" | null>(null);
  // 12-22: what goes against the strategy or is still open is read before deciding; the rest after.
  const toWeigh = (r?.parts ?? []).filter(p => p.state !== "answer");
  const rest = (r?.parts ?? []).filter(p => p.state === "answer");
  return (
    <main
      className="flex h-full min-h-0 w-full flex-col overflow-y-auto md:flex-row md:overflow-hidden"
      data-testid="hub-owner-decision"
    >
      <HubQueryState
        query={query}
        failed={d.notFound}
        notFound={<p className="p-6">{d.notFound}</p>}
      >
        {r && r.origin === "agent" && r.generatedDraftId ? (
          // Chunk 13g: a draft the Hub agent wrote is decided on its own page.
          <Navigate to={hubPath.generatedDraft(r.generatedDraftId)} replace />
        ) : r && r.ideaId ? (
          <>
            {/* A phone shows one column: the decision (its buttons stay at the top), the PRD, the chat. */}
            <div className="order-2 flex min-w-0 flex-col gap-3 bg-background-secondary px-4 py-4 md:order-none md:min-h-0 md:flex-1 md:overflow-y-auto md:px-6">
              <h1
                className="m-0 hidden break-words md:block font-serif text-xl font-normal leading-[1.3] text-typography-900"
                data-testid="hub-decision-heading"
              >
                {r.title}
              </h1>
              <IdeaDraftDocument
                ideaId={r.ideaId}
                title={r.title}
                headerNote={d.from(r.from?.name ?? "", shortDate(r.submittedAt) ?? "")}
              />
            </div>
            <aside className="contents md:flex md:min-h-0 md:flex-col border-0 border-solid border-border-light bg-white md:w-[min(460px,42%)] md:flex-none md:border-l">
              {/* 12-24: Accept and Reject stay put; only what is under them scrolls. */}
              <div className="contents shrink-0 flex-col gap-3 border-0 border-b border-solid border-border-light px-4 py-4 md:flex">
                <div className="order-1 flex flex-col gap-1 px-4 pt-4 md:order-none md:p-0">
                  <span
                    className={`self-start px-2 py-0.5 text-xs font-medium ${
                      r.status === "waiting"
                        ? "bg-warning-50 text-warning-600"
                        : "bg-gray-100 text-typography-900"
                    }`}
                    data-testid="owner-decision-status"
                  >
                    {r.status === "waiting" ? d.waiting : d.decided}
                  </span>
                  {/* The heading is the PRD's; a phone has it here, above Accept. */}
                  <h2 className="m-0 font-serif text-xl font-normal text-typography-900 md:hidden">
                    {r.title}
                  </h2>
                  <span className="text-xs text-typography-700">
                    {r.round > 1
                      ? d.round(r.round)
                      : d.from(r.from?.name ?? "", shortDate(r.submittedAt) ?? "")}
                  </span>
                </div>
                {r.status !== "waiting" && (
                  <p
                    className="order-1 m-0 px-4 py-3 text-sm text-typography-900 md:order-none md:p-0"
                    data-testid="owner-decision-done"
                  >
                    {d.alreadyDecided(
                      r.decidedBy?.name ?? ownerDecisionCopy.chat.someone,
                      r.status === "accepted" ? d.accepted : d.sentBack,
                    )}{" "}
                    {r.code && (
                      <Link to={hubPath.opportunity(r.code)} className="text-primary-500">
                        {r.code}
                      </Link>
                    )}
                  </p>
                )}
                {r.canDecide && (
                  <div
                    className="order-1 sticky top-0 z-10 flex flex-wrap gap-2 border-0 border-b border-solid border-border-light bg-white px-4 py-3 md:static md:order-none md:border-b-0 md:p-0"
                    data-testid="owner-decision-actions"
                  >
                    <Button kind="primary" size="sm" onClick={() => setDialog("accept")}>
                      {d.accept}
                    </Button>
                    <Button kind="tertiary" size="sm" onClick={() => setDialog("reject")}>
                      {d.reject}
                    </Button>
                  </div>
                )}
              </div>
              <div className="order-3 flex flex-col gap-3 px-4 py-4 md:order-none md:min-h-0 md:flex-1 md:overflow-y-auto">
                {r.earlier
                  .filter(e => e.status === "rejected" && e.feedback)
                  .map(e => (
                    <div
                      key={e.id}
                      className="flex flex-col gap-1 bg-background-secondary px-4 py-3 text-sm"
                    >
                      <span className="text-xs font-semibold text-typography-700">
                        {d.earlier} · {shortDate(e.decidedAt) ?? ""}
                      </span>
                      <span className="whitespace-pre-wrap">{e.feedback}</span>
                    </div>
                  ))}
                {!!toWeigh.length && (
                  <DraftParts parts={toWeigh} from={r.from?.name ?? null} label={d.toWeigh} />
                )}
                <div className="flex flex-col gap-3">
                  <DraftChangeTurns ideaId={r.ideaId} />
                </div>
                {!!rest.length && (
                  <details data-testid="owner-decision-who-wrote">
                    <summary className="cursor-pointer text-sm text-primary-500">
                      {d.whoWrote(rest.length)}
                    </summary>
                    <div className="pt-2">
                      <DraftParts parts={rest} from={r.from?.name ?? null} />
                    </div>
                  </details>
                )}
              </div>
              {r.canDecide && <ChangeBox ideaId={r.ideaId} />}
            </aside>
            {dialog === "accept" && (
              <OwnerAcceptDialog
                id={r.id}
                raisedBy={r.from?.userId}
                onClose={() => setDialog(null)}
              />
            )}
            {dialog === "reject" && (
              <OwnerRejectDialog
                id={r.id}
                creator={r.from?.name ?? ""}
                onClose={() => setDialog(null)}
              />
            )}
          </>
        ) : null}
      </HubQueryState>
    </main>
  );
};

const ChangeBox: React.FC<{ ideaId: string }> = ({ ideaId }) => {
  const id = useId();
  const [text, setText] = useState("");
  const change = useDraftChange(ideaId);
  return (
    <div className="sticky bottom-0 z-10 order-4 shrink-0 border-0 border-t border-solid border-border-light bg-white px-4 pb-4 pt-3 md:static md:order-none">
      <HubComposerBox
        id={`${id}-change`}
        label={ownerDecisionCopy.change.label}
        value={text}
        onChange={setText}
        onSpoken={w => setText(prev => appendSpoken(prev, w))}
        onSend={() =>
          void change.send(text).then(ok => {
            if (ok) setText("");
          })
        }
        placeholder={ownerDecisionCopy.change.placeholder}
        busy={change.busy}
        sendLabel={homeCopy.send}
      />
    </div>
  );
};

/** `stay`: opened from the card in Decisions, which moves on to the next one by itself. */
export const OwnerAcceptDialog: React.FC<{
  id: string;
  /** Who raised it: picked to lead it unless someone else is chosen. */
  raisedBy?: number | null;
  onClose: () => void;
  stay?: boolean;
}> = ({ id, raisedBy, onClose, stay }) => {
  const [who, setWho] = useState<"person" | "builder">("person");
  const { people, person, setPerson, labelOf } = useAcceptPerson(raisedBy);
  const [accept, accepting] = useAcceptHubOwnerDecisionMutation();
  const [toBuilder, sending] = useSendHubToBuilderMutation();
  const navigate = useNavigate();
  const ready = who === "builder" || !!person;
  const busy = accepting.isLoading || sending.isLoading;
  const go = async () => {
    if (!ready || busy) return;
    try {
      const out = await accept({
        id,
        assignee: who,
        ...(who === "person" ? { assigneeUserId: Number(person) } : {}),
      }).unwrap();
      toast.success(d.acceptedTo(out.code));
      if (who === "builder") {
        // Today's Send to Builder: the Opportunity becomes a Builder session with its PRD.
        try {
          const b = await toBuilder({ code: out.code }).unwrap();
          navigate(
            ROUTES.BUILDER_SESSION(b.sessionId),
            b.openingMessage ? { state: { openingMessage: b.openingMessage } } : undefined,
          );
          return;
        } catch (e) {
          toast.error(hubErrorMessage(e, ownerDecisionCopy.chat.failed));
        }
      }
      if (stay) onClose();
      else navigate(hubPath.opportunity(out.code));
    } catch (e) {
      toast.error(hubErrorMessage(e, ownerDecisionCopy.chat.failed));
      onClose();
    }
  };
  const radio = (value: "person" | "builder", label: string, hint: string) => (
    <label className="flex cursor-pointer items-start gap-2 text-sm">
      <input
        type="radio"
        name="owner-accept-who"
        checked={who === value}
        onChange={() => setWho(value)}
        className="mt-1"
      />
      <span className="flex flex-col gap-0.5">
        <span className="font-semibold text-typography-900">{label}</span>
        <span className="text-typography-700">{hint}</span>
      </span>
    </label>
  );
  return (
    <Modal
      open
      modalHeading={d.acceptTitle}
      primaryButtonText={busy ? d.accepting : d.acceptGo}
      secondaryButtonText={d.cancel}
      primaryButtonDisabled={!ready || busy}
      onRequestSubmit={() => void go()}
      onRequestClose={onClose}
      size="sm"
    >
      <div className="flex flex-col gap-3" data-testid="owner-accept-dialog">
        <p className="m-0 text-sm text-typography-900">{d.acceptWho}</p>
        {radio("person", d.person, d.personHint)}
        {who === "person" && (
          <label className="ml-6 flex flex-col gap-1 text-sm">
            <span className="text-typography-700">{d.personPick}</span>
            <select
              data-testid="owner-accept-person"
              value={person}
              onChange={e => setPerson(e.target.value)}
              className="min-h-10 border border-solid border-border-light bg-white px-2 text-sm"
            >
              <option value="">{d.personPlaceholder}</option>
              {people.map(p => (
                <option key={p.userId} value={String(p.userId)}>
                  {labelOf(p)}
                </option>
              ))}
            </select>
          </label>
        )}
        {radio("builder", d.builder, d.builderHint)}
        <p className="m-0 text-xs text-typography-700">{d.firstWins}</p>
      </div>
    </Modal>
  );
};

export const OwnerRejectDialog: React.FC<{ id: string; creator: string; onClose: () => void }> = ({
  id,
  creator,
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
      toast.success(d.rejected);
      navigate(hubPath.needsYou());
    } catch (e) {
      toast.error(hubErrorMessage(e, ownerDecisionCopy.chat.failed));
      onClose();
    }
  };
  return (
    <Modal
      open
      danger
      modalHeading={d.rejectTitle}
      primaryButtonText={rejecting.isLoading ? d.rejecting : d.rejectGo}
      secondaryButtonText={d.cancel}
      primaryButtonDisabled={!ready || rejecting.isLoading}
      onRequestSubmit={() => void go()}
      onRequestClose={onClose}
      size="sm"
    >
      <div className="flex flex-col gap-3" data-testid="owner-reject-dialog">
        <p className="m-0 text-sm text-typography-900">{d.rejectBody(creator)}</p>
        <label className="flex flex-col gap-1 text-sm">
          <span className="font-semibold">{d.feedback}</span>
          <textarea
            data-testid="owner-reject-feedback"
            value={feedback}
            maxLength={2000}
            rows={5}
            onChange={e => setFeedback(e.target.value)}
            className="border border-solid border-border-light p-2 text-sm"
          />
        </label>
        <p className="m-0 text-xs text-typography-700">{d.feedbackNote}</p>
      </div>
    </Modal>
  );
};
