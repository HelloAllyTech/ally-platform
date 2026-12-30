import React, { useEffect, useRef, useState } from "react";

import { Link } from "react-router-dom";
import { toast } from "sonner";

import { Button } from "@ally-ui-mono/design-system";
import { hubErrorMessage } from "@api/productHub";
import { useHubIdeaActionMutation } from "@api/productHubIdeas";
import {
  hubDraftChanged,
  useAskHubDraftChangeMutation,
  useGetHubDraftChangesQuery,
  useGetHubIdeaDraftQuery,
  useGetHubIdeaOwnerDecisionQuery,
  useSendHubIdeaAgainMutation,
  type HubOwnerDecisionRound,
} from "@api/productHubOwnerDecisions";

import { ownerDecisionCopy as o } from "../copy";
import { HubQueryState, hubWatch } from "../hubLive";
import { hubPath } from "../hubRoutes";
import { DraftParts } from "./DraftParts";
import { PrdDocumentView } from "../roadmap/PrdDocument";
import { myPageCopy } from "../shelf/copy";
import { MyPage } from "../shelf/MyPage";

/**
 * 12-15 (plan.md HP11): the pieces of the interview that end in the product owner's decision.
 * - `IdeaDraftDocument`: the draft PRD, written from research at once and after every answer,
 *   shown with the Opportunity's own PRD view (read-only: changes are asked for in words).
 * - `OwnerDecisionNext`: what the creator's chat ends with once every section is settled.
 * - `OwnerDecisionTrail`: the product owners' past decisions, in the chat.
 * - `DraftChangeTurns` / `useDraftChange`: a change asked for in words, and the Hub's reply.
 */

/**
 * HP11: a product owner decides every manual Opportunity, so the creator's own "Make it an
 * Opportunity" (chunk 10s, 12-14) no longer shows anywhere.
 */
export const OWNER_DECIDES = true;

const agentBubble =
  "max-w-[85%] self-start whitespace-pre-wrap border border-border-light bg-white px-4 py-3 text-md leading-normal text-typography-900";
const ownBubble =
  "max-w-[85%] self-end whitespace-pre-wrap bg-primary-500 px-4 py-3 text-md leading-normal text-white";
/** The draft PRD of an idea still being interviewed (or waiting on a product owner). */
export const IdeaDraftDocument: React.FC<{
  ideaId: string;
  title: string;
  headerNote?: React.ReactNode;
}> = ({ ideaId, title, headerNote }) => {
  const [picked, setPicked] = useState<number | null>(null);
  const [watching, setWatching] = useState(true);
  const query = useGetHubIdeaDraftQuery({ ideaId, version: picked }, hubWatch(watching, 4_000));
  const doc = query.data;
  // Poll while a pass writes or before the first version; slower once it stands.
  const writing = !doc || doc.status === "writing" || doc.status === "empty" || !!doc.writing;
  if (writing !== watching) setWatching(writing);
  return (
    <HubQueryState query={query} loading={o.draft.writing} className="px-1">
      {doc && (
        <PrdDocumentView
          doc={doc}
          title={title}
          interviewHref={null}
          headerNote={headerNote ?? o.draft.sub}
          onPick={n => setPicked(n === doc.latest ? null : n)}
          onRetry={() => void query.refetch()}
          retrying={query.isFetching}
        />
      )}
    </HubQueryState>
  );
};

/**
 * 12-29: what stands beside the chat. Once the PRD is on one page, its writer reads, changes and
 * submits it there, and the full PRD waits under it; until then, and for everyone else, the PRD.
 */
export const IdeaPaper: React.FC<{ ideaId: string; title: string }> = ({ ideaId, title }) => {
  const { data } = useGetHubIdeaOwnerDecisionQuery(ideaId);
  const [full, setFull] = useState(false);
  const page = data?.page;
  if (!page) return <IdeaDraftDocument ideaId={ideaId} title={title} />;
  return (
    <div className="flex flex-col gap-6">
      <MyPage ideaId={ideaId} page={page} parts={data?.parts ?? []} />
      <div>
        <Button variant="secondary" aria-expanded={full} onClick={() => setFull(!full)}>
          {full ? myPageCopy.hideFull : myPageCopy.full}
        </Button>
      </div>
      {full && <IdeaDraftDocument ideaId={ideaId} title={title} />}
    </div>
  );
};

const names = (list: { name: string | null }[]) =>
  list
    .map(p => p.name)
    .filter(Boolean)
    .join(" or ") || o.chat.someone;

/**
 * Every section is settled. When the agent wrote part of it (12-22) its creator checks the parts,
 * changes any of them, and sends it; else it goes to the product owners by itself. After a
 * rejection and a reopen the creator sends it again. Anyone else reads that it is with the product
 * owner. `onSent`: it is with the product owner.
 */
export const OwnerDecisionNext: React.FC<{
  ideaId: string;
  mine: boolean;
  onSent?: () => void;
  /** The page stands beside the chat (`IdeaPaper`): here, only say where. */
  beside?: boolean;
}> = ({ ideaId, mine, onSent, beside }) => {
  const [watch, setWatch] = useState(true);
  const { data } = useGetHubIdeaOwnerDecisionQuery(ideaId, hubWatch(watch, 3_000));
  const [sendAgain, sending] = useSendHubIdeaAgainMutation();
  const latest = data?.latest ?? null;
  // Watch until the automatic send lands, then while it waits (slowly) for the decision.
  const page = data?.page;
  // 12-29: with a metric, until its page is written and checked; then nothing moves by itself.
  const want = page
    ? page.state === "preparing" || page.state === "working"
    : !latest || latest.status === "waiting";
  if (want !== watch) setWatch(want);
  const sent = latest?.status === "waiting";
  useEffect(() => {
    if (sent) onSent?.();
  }, [sent, onSent]);
  if (!mine)
    return (
      <div className={`${agentBubble} text-sm text-typography-700`}>
        <span data-testid="idea-ready-waiting">{o.chat.waitingOthers}</span>
      </div>
    );
  if (page && beside)
    return (
      <div className={`${agentBubble} text-sm`} data-testid="my-page-beside">
        {want ? myPageCopy.besideWorking : myPageCopy.beside}
      </div>
    );
  if (page) return <MyPage ideaId={ideaId} page={page} parts={data?.parts ?? []} />;
  if (data?.canSend)
    return (
      <section className="flex flex-col gap-3 self-stretch" data-testid="owner-send">
        <p className="m-0 text-md text-typography-900">{o.parts.ask}</p>
        <DraftParts parts={data.parts ?? []} ideaId={ideaId} />
        <div>
          <Button
            variant="primary"
            size="sm"
            disabled={sending.isLoading}
            onClick={() =>
              sendAgain(ideaId)
                .unwrap()
                .catch(e => toast.error(hubErrorMessage(e, o.chat.failed)))
            }
          >
            {sending.isLoading ? o.chat.sendingAgain : o.parts.send}
          </Button>
        </div>
      </section>
    );
  if (latest?.status === "rejected" && data?.canSendAgain)
    return (
      <section className={`${agentBubble} flex flex-col gap-3`} data-testid="owner-send-again">
        <p className="m-0">{o.chat.sendAgainAsk}</p>
        <div>
          <Button
            variant="primary"
            size="sm"
            disabled={sending.isLoading}
            onClick={() =>
              sendAgain(ideaId)
                .unwrap()
                .then(() => toast.success(o.chat.sentAgain))
                .catch(e => toast.error(hubErrorMessage(e, o.chat.failed)))
            }
          >
            {sending.isLoading ? o.chat.sendingAgain : o.chat.sendAgain}
          </Button>
        </div>
      </section>
    );
  if (!latest || latest.status !== "waiting")
    return (
      <div className={`${agentBubble} text-sm text-typography-700`} data-testid="owner-sending">
        {o.chat.sending}
      </div>
    );
  return (
    <section className={`${agentBubble} flex flex-col gap-2`} data-testid="owner-sent">
      <p className="m-0 font-medium">{o.chat.sent}</p>
      <p className="m-0 text-sm text-typography-700">{o.chat.sentWho(names(data?.owners ?? []))}</p>
      <p className="m-0 text-sm text-typography-700">{o.chat.keepRefining}</p>
    </section>
  );
};

const Decided: React.FC<{ r: HubOwnerDecisionRound }> = ({ r }) => {
  const by = r.decidedBy?.name ?? o.chat.someone;
  if (r.status === "accepted")
    return (
      <section
        className="flex flex-col gap-2 border border-l-4 border-solid border-success-100 border-l-success-400 bg-white px-[18px] py-4"
        data-testid="owner-accepted"
      >
        <p className="m-0 text-md text-typography-900">
          {o.chat.accepted}{" "}
          {r.code ? (
            <Link
              to={hubPath.opportunity(r.code)}
              className="font-semibold text-primary-500 no-underline hover:underline"
              data-testid="owner-accepted-link"
            >
              {r.code}
            </Link>
          ) : null}
        </p>
        <p className="m-0 text-sm text-typography-700">
          {r.assignee === "builder"
            ? o.chat.acceptedBuilder(by)
            : o.chat.acceptedPerson(by, r.assigneeUser?.name ?? o.chat.someone)}
        </p>
        <p className="m-0 text-sm text-typography-700">{o.chat.closedHere}</p>
      </section>
    );
  if (r.status === "rejected")
    return (
      <section className={`${agentBubble} flex flex-col gap-2`} data-testid="owner-rejected">
        <p className="m-0">{o.chat.rejected(by)}</p>
        <blockquote className="m-0 border-0 border-l-4 border-solid border-border-medium pl-3 text-typography-900">
          {r.feedback}
        </blockquote>
      </section>
    );
  return null;
};

/**
 * The product owners' decisions so far, oldest first: each rejection with its feedback, and the
 * accept that ends the chat. A closed idea ends with Reopen and refine.
 */
export const OwnerDecisionTrail: React.FC<{ ideaId: string; closed: boolean }> = ({
  ideaId,
  closed,
}) => {
  const { data } = useGetHubIdeaOwnerDecisionQuery(ideaId);
  const [act, reopening] = useHubIdeaActionMutation();
  const decided = [...(data?.rounds ?? [])]
    .filter(r => r.status === "accepted" || r.status === "rejected")
    .sort((a, b) => a.round - b.round);
  if (!decided.length) return null;
  const last = decided[decided.length - 1];
  return (
    <>
      {decided.map(r => (
        <Decided key={r.id} r={r} />
      ))}
      {closed && last.status === "rejected" && (
        <div className="flex flex-col gap-2 self-start" data-testid="owner-rejected-next">
          <p className="m-0 text-sm text-typography-700">{o.chat.rejectedNext}</p>
          <div>
            <Button
              variant="secondary"
              size="sm"
              disabled={reopening.isLoading}
              onClick={() =>
                act({ id: ideaId, action: "reopen" })
                  .unwrap()
                  .catch(e => toast.error(hubErrorMessage(e, o.chat.failed)))
              }
            >
              {o.chat.reopen}
            </Button>
          </div>
        </div>
      )}
    </>
  );
};

/** Changes asked for in words on the draft, each with the Hub's reply. */
export const DraftChangeTurns: React.FC<{ ideaId: string }> = ({ ideaId }) => {
  const [watch, setWatch] = useState(false);
  const { data } = useGetHubDraftChangesQuery(ideaId, hubWatch(watch, 2_000));
  const changes = data?.changes ?? [];
  const working = changes.some(t => t.status === "working");
  if (working !== watch) setWatch(working);
  // A change applied: the draft beside the chat reads its new version.
  const applied = changes.filter(t => t.status === "applied").length;
  const seen = useRef(applied);
  useEffect(() => {
    if (applied > seen.current) hubDraftChanged();
    seen.current = applied;
  }, [applied]);
  if (!changes.length) return null;
  return (
    <>
      {changes.map(t => (
        <React.Fragment key={t.id}>
          <div className={ownBubble}>{t.body}</div>
          <div
            className={`${agentBubble} text-sm ${t.status === "working" ? "text-typography-700" : ""}`}
            data-testid={`draft-change-${t.status}`}
          >
            {t.status === "working"
              ? o.change.working
              : t.status === "applied"
                ? `${t.heading ? o.change.applied(t.heading) : ""} ${t.reply ?? ""}`.trim()
                : t.status === "failed"
                  ? (t.reply ?? o.change.failed)
                  : (t.reply ?? o.change.failed)}
          </div>
        </React.Fragment>
      ))}
    </>
  );
};

/** Ask for a change in words: the composer's send while no question waits. */
export const useDraftChange = (ideaId: string) => {
  const [ask, state] = useAskHubDraftChangeMutation();
  const send = async (text: string): Promise<boolean> => {
    try {
      await ask({ ideaId, body: text.trim() }).unwrap();
      return true;
    } catch (e) {
      toast.error(hubErrorMessage(e, o.change.failed));
      return false;
    }
  };
  return { send, busy: state.isLoading };
};
