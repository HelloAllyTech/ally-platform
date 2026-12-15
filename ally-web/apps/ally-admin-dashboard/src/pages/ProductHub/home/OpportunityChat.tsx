import React, { useState } from "react";

import { ReactReduxContext } from "react-redux";
import { Link } from "react-router-dom";
import { toast } from "sonner";

import { hubErrorMessage } from "@api/productHub";
import type { HubInterview } from "@api/productHubInterview";
import {
  type HubChatSuggestion,
  type HubChatTurn,
  hubChatAnswered,
  useGetHubOpportunityChatQuery,
  useSayHubOpportunityChatMutation,
} from "@api/productHubOpportunityChat";
import {
  type HubPrdSectionKey,
  useGetHubOpportunityQuery,
  useReviewHubPrdSectionMutation,
} from "@api/productHubRoadmap";

import { homeCopy, oppChatCopy as c, shortDate } from "../copy";
import { hubPath } from "../hubRoutes";
import { HubComposerBox, appendSpoken } from "./HubComposerBox";

/** While the Hub is still answering a message, check back every few seconds. */
const CHAT_POLL_MS = 3000;

const ownBubble =
  "max-w-[85%] self-end whitespace-pre-wrap bg-primary-500 px-4 py-3 text-md leading-normal text-white";

/** Words of `after`, each marked as kept or added, and the words of `before` it dropped. */
export const wordDiff = (
  before: string,
  after: string,
): { text: string; kind: "same" | "added" | "removed" }[] => {
  const a = before.split(/(\s+)/).filter(Boolean);
  const b = after.split(/(\s+)/).filter(Boolean);
  // Long sections: show the new text plainly rather than a slow diff.
  if (a.length * b.length > 400_000) return [{ text: after, kind: "same" }];
  const dp: number[][] = Array.from({ length: a.length + 1 }, () =>
    new Array<number>(b.length + 1).fill(0),
  );
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out: { text: string; kind: "same" | "added" | "removed" }[] = [];
  const push = (text: string, kind: "same" | "added" | "removed") => {
    const last = out[out.length - 1];
    if (last && last.kind === kind) last.text += text;
    else out.push({ text, kind });
  };
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      push(a[i], "same");
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) push(a[i++], "removed");
    else push(b[j++], "added");
  }
  while (i < a.length) push(a[i++], "removed");
  while (j < b.length) push(b[j++], "added");
  // Whitespace alone, removed or added, reads as nothing changed.
  return out.map(p => (p.kind !== "same" && !p.text.trim() ? { ...p, kind: "same" } : p));
};

/** Read as prose: Markdown's emphasis marks are dropped, not shown. */
const plain = (md: string) => md.replace(/(\*\*|__)(.+?)\1/g, "$2");

const Diff: React.FC<{ before: string; after: string }> = ({ before, after }) => (
  <p className="m-0 whitespace-pre-wrap font-serif text-md leading-normal text-typography-900">
    {wordDiff(plain(before), plain(after)).map((p, i) =>
      p.kind === "added" ? (
        <ins key={i} className="bg-success-50 text-success-600 no-underline">
          {p.text}
        </ins>
      ) : p.kind === "removed" ? (
        <del key={i} className="text-typography-500">
          {p.text}
        </del>
      ) : (
        <React.Fragment key={i}>{p.text}</React.Fragment>
      ),
    )}
  </p>
);

/**
 * The Hub's suggested edit: what changes, then Accept edit, Reject, Review in the PRD. The PRD shows
 * the same card under the section (`inPrd`: who told the Hub, and no link to itself).
 */
export const SuggestionCard: React.FC<{
  code: string;
  s: HubChatSuggestion;
  canEdit: boolean;
  inPrd?: { by: string | null };
}> = ({ code, s, canEdit, inPrd }) => {
  const [review, { isLoading }] = useReviewHubPrdSectionMutation();
  const [done, setDone] = useState<"hub" | "mine" | null>(null);
  const choose = async (choice: "hub" | "mine") => {
    try {
      await review({
        code,
        key: s.section as HubPrdSectionKey,
        choice,
        baseVersion: s.version,
      }).unwrap();
      setDone(choice);
    } catch (e) {
      toast.error(hubErrorMessage(e, choice === "hub" ? c.acceptFailed : c.rejectFailed));
    }
  };
  const state = done ?? s.state;
  const outcome =
    state === "hub" || state === "taken"
      ? c.accepted
      : state === "mine"
        ? c.rejected
        : state === "closed"
          ? c.closed
          : null;
  return (
    <div
      data-testid="chat-suggestion"
      className={
        inPrd
          ? "flex flex-col gap-2.5"
          : "flex max-w-[600px] flex-col gap-2.5 border border-l-[3px] border-solid border-border-light border-l-primary-500 bg-white px-4 py-3"
      }
    >
      <span className="text-xs font-semibold text-primary-500">
        {inPrd ? c.fromChat(inPrd.by) : c.suggested(s.heading)}
      </span>
      <Diff before={s.before ?? ""} after={s.markdown} />
      {s.note && <p className="m-0 text-xs text-warning-700">{s.note}</p>}
      {outcome ? (
        <p data-testid="chat-suggestion-outcome" className="m-0 text-sm text-typography-700">
          {outcome}
        </p>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          {canEdit ? (
            <>
              <button
                type="button"
                disabled={isLoading}
                onClick={() => void choose("hub")}
                className="min-h-9 border-0 bg-success-500 px-4 text-sm text-white hover:bg-success-600 disabled:opacity-50"
              >
                {c.accept}
              </button>
              <button
                type="button"
                disabled={isLoading}
                onClick={() => void choose("mine")}
                className="min-h-9 border border-solid border-border-light bg-white px-4 text-sm text-typography-900 hover:bg-background-secondary disabled:opacity-50"
              >
                {c.reject}
              </button>
            </>
          ) : (
            <span className="text-sm text-typography-700">{c.waitingForEditor}</span>
          )}
          {!inPrd && (
            <Link
              to={`${hubPath.opportunity(code)}#prd-${code}-${s.section}`}
              className="px-2 text-sm text-primary-500 underline hover:text-primary-600"
            >
              {c.review}
            </Link>
          )}
        </div>
      )}
    </div>
  );
};

const Turn: React.FC<{ code: string; t: HubChatTurn }> = ({ code, t }) => (
  <>
    <div className={ownBubble}>
      <span className="sr-only">{t.mine ? c.you : (t.by.name ?? c.you)}: </span>
      {t.body}
    </div>
    {t.status === "working" ? (
      <p role="status" className="m-0 text-sm text-typography-700">
        {c.working}
      </p>
    ) : t.status === "failed" || !t.answer ? (
      <p className="m-0 text-sm text-warning-700">{c.failed}</p>
    ) : (
      <div className="flex max-w-[85%] flex-col gap-1">
        <p className="m-0 whitespace-pre-wrap text-md leading-normal text-typography-900">
          {t.answer}
        </p>
        {t.citations.length > 0 && (
          <span className="text-xs text-typography-700">
            {t.citations
              .map(x => x.label ?? x.id)
              .filter(Boolean)
              .join(" · ")}
          </span>
        )}
      </div>
    )}
    {t.suggestion && <SuggestionPointer code={code} s={t.suggestion} />}
  </>
);

/**
 * 12-15 (owner): in the chat, a suggested edit is one line from the Hub pointing at the PRD beside
 * it, where it waits highlighted with Accept edit and Reject. Once decided, the line says how.
 */
const SuggestionPointer: React.FC<{ code: string; s: HubChatSuggestion }> = ({ code, s }) => {
  const waiting = s.state === "waiting";
  const outcome = s.state === "taken" ? c.accepted : s.state === "closed" ? c.closed : null;
  const target = `prd-${code}-${s.section}`;
  return (
    <p
      data-testid="chat-suggestion-pointer"
      className="m-0 max-w-[85%] text-md leading-normal text-typography-900"
    >
      {waiting ? c.pointer(s.heading) : c.pointerDone(s.heading)}{" "}
      {waiting ? (
        <a
          href={`#${target}`}
          onClick={e => {
            const el = document.getElementById(target);
            if (!el) return;
            e.preventDefault();
            // 12-15: on a phone the PRD is behind its tab; show it, then scroll once it is drawn.
            window.dispatchEvent(new Event(SHOW_PRD_EVENT));
            setTimeout(() => el.scrollIntoView({ behavior: "smooth", block: "start" }), 0);
          }}
          className="text-primary-500 underline hover:text-primary-600"
        >
          {c.showInPrd}
        </a>
      ) : (
        outcome && <span className="text-typography-700">{outcome}</span>
      )}
    </p>
  );
};

/** The chat's turns, polled while the Hub is still answering one. */
/** Sent by a suggestion's "Show it": on a phone the workspace switches to the PRD before scrolling. */
export const SHOW_PRD_EVENT = "hub:show-prd";

export const useOpportunityChat = (code: string) => {
  const [poll, setPoll] = useState(0);
  const q = useGetHubOpportunityChatQuery(code, { pollingInterval: poll });
  const pace = q.data?.turns.some(t => t.status === "working") ? CHAT_POLL_MS : 0;
  if (pace !== poll) setPoll(pace);
  // Once the Hub has answered, Needs you may have a new edit to review: read it again.
  const store = React.useContext(ReactReduxContext)?.store;
  const wasWorking = React.useRef(false);
  React.useEffect(() => {
    if (wasWorking.current && !pace) store?.dispatch(hubChatAnswered());
    wasWorking.current = pace > 0;
  }, [pace, store]);
  return q;
};

/**
 * An Opportunity's chat, reopened (revamp R9): one green line for how it was decided, with the
 * earlier messages one click away, then what was said since. A message that changes the PRD gets
 * the Hub's suggested edit; taking it here is the same as taking it in the PRD's margin.
 */
export const OpportunityChat: React.FC<{
  code: string;
  interview?: HubInterview;
  /** How it was decided, replayed; null for someone who can't read the idea's interview. */
  earlier: React.ReactNode | null;
}> = ({ code, interview, earlier }) => {
  const { data } = useOpportunityChat(code);
  // Until anyone writes here, how it was decided is the latest thing (its leader, its link): shown.
  const [asked, setShowEarlier] = useState<boolean | null>(null);
  const showEarlier = asked ?? (!!data && data.turns.length === 0);
  const { data: opp } = useGetHubOpportunityQuery(code);
  const answered = (interview?.history ?? []).filter(k => k.status === "answered").length;
  const researched = (interview?.researchSteps?.lines.length ?? 0) > 0;
  const endRef = React.useRef<HTMLDivElement>(null);
  const last = `${data?.turns.length ?? 0}|${data?.turns[data.turns.length - 1]?.status ?? ""}`;
  React.useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: "nearest" });
  }, [last]);
  return (
    <section data-testid="opportunity-chat" className="flex flex-col gap-4">
      <p
        data-testid="opportunity-chat-summary"
        className="m-0 bg-success-50 px-3.5 py-2 text-sm text-success-600"
      >
        {c.summary(shortDate(opp?.becameAt) ?? "", researched, answered, code)}
        {earlier !== null && (
          <>
            {" · "}
            <button
              type="button"
              aria-expanded={showEarlier}
              onClick={() => setShowEarlier(v => !v)}
              className="border-0 bg-transparent p-0 text-sm text-primary-500 underline hover:text-primary-600"
            >
              {showEarlier ? c.hideEarlier : c.showEarlier}
            </button>
          </>
        )}
      </p>
      {showEarlier && earlier !== null && (
        <div data-testid="opportunity-chat-earlier">{earlier}</div>
      )}
      {(data?.turns ?? []).map(t => (
        <Turn key={t.id} code={code} t={t} />
      ))}
      <div ref={endRef} aria-hidden />
    </section>
  );
};

/** The box under an Opportunity's chat: ask about it, or tell the Hub what changed. */
export const OpportunityChatComposer: React.FC<{ code: string }> = ({ code }) => {
  const [text, setText] = useState("");
  const [say, { isLoading }] = useSayHubOpportunityChatMutation();
  const send = async () => {
    const words = text.trim();
    if (!words || isLoading) return;
    try {
      await say({ code, body: words }).unwrap();
      setText("");
    } catch (e) {
      toast.error(hubErrorMessage(e, c.sendFailed));
    }
  };
  return (
    <HubComposerBox
      id={`opportunity-chat-${code}`}
      label={c.label}
      value={text}
      onChange={setText}
      onSpoken={words => setText(prev => appendSpoken(prev, words))}
      onSend={() => void send()}
      placeholder={c.placeholder}
      busy={isLoading}
      sendLabel={homeCopy.send}
      busyNote={c.sending}
    />
  );
};
