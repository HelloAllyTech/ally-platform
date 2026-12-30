import React, { useEffect, useState } from "react";

import { Button, Field, InlineMessage, Textarea } from "@ally-ui-mono/design-system";
import { hubErrorMessage } from "@api/productHub";
import { type HubPrdTalk, useAskHubPrdMutation, useGetHubPrdTalkQuery } from "@api/productHubShelf";

import { eventWhen } from "../copy";
import { HubLoadingLine, HubQueryState, hubWatch } from "../hubLive";
import { useHubSignedIn } from "../useHubSignedIn";
import { talkCopy as c } from "./copy";

/** The box to ask in: a phone jumps to it from the actions. */
export const ASK_ID = "hub-prd-ask";
/** How often the thread is read while an answer is being worked out. */
const ANSWER_POLL_MS = 3_000;

const Turn: React.FC<{ t: HubPrdTalk; me: number | null; onAgain?: () => void; busy: boolean }> = ({
  t,
  me,
  onAgain,
  busy,
}) => {
  const who = t.userId !== null && t.userId === me ? c.you : (t.userName ?? c.someone);
  return (
    <li
      data-testid="hub-prd-turn"
      className="flex flex-col gap-2 border-0 border-t border-solid border-border-light py-3"
    >
      <span className="text-xs text-typography-700">
        {[who, eventWhen(t.createdAt)].filter(Boolean).join(" · ")}
      </span>
      <p
        className={`m-0 whitespace-pre-wrap break-words text-sm ${
          t.kind === "question" ? "font-semibold text-typography-900" : "text-typography-700"
        }`}
      >
        {t.body}
      </p>
      {t.kind === "question" && t.status === "working" && <HubLoadingLine label={c.working} />}
      {t.kind === "question" && t.status === "done" && (
        <p className="m-0 whitespace-pre-wrap break-words text-sm leading-relaxed text-typography-900">
          {t.reply}
        </p>
      )}
      {/* The question is still there, so asking again is one click [FP-2860]. */}
      {t.kind === "question" && t.status === "failed" && (
        <div role="alert" className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-destructive-600">{c.answerFailed}</span>
          {onAgain && (
            <Button variant="secondary" size="sm" disabled={busy} onClick={onAgain}>
              {c.again}
            </Button>
          )}
        </div>
      )}
    </li>
  );
};

/** The questions asked about a PRD and the changes made to it, and, for who decides, a box to ask. */
export const PrdTalk: React.FC<{ draftId: string; canAsk: boolean }> = ({ draftId, canAsk }) => {
  const { userId: me } = useHubSignedIn();
  const [working, setWorking] = useState(false);
  const query = useGetHubPrdTalkQuery(draftId, hubWatch(working, ANSWER_POLL_MS));
  // Newest first, under the box: what was just asked is in sight without scrolling.
  const talk = [...(query.data?.talk ?? [])].reverse();
  const waiting = talk.some(t => t.kind === "question" && t.status === "working");
  useEffect(() => setWorking(waiting), [waiting]);
  const [text, setText] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [ask, asking] = useAskHubPrdMutation();
  const send = async (question: string, typed: boolean) => {
    if (!question || asking.isLoading) return;
    setProblem(null);
    try {
      await ask({ id: draftId, question }).unwrap();
      if (typed) setText("");
    } catch (e) {
      setProblem(hubErrorMessage(e, c.failed));
    }
  };
  return (
    <section aria-label={c.title} data-testid="hub-prd-talk" className="flex flex-col gap-3">
      <h2 className="m-0 text-base font-semibold text-typography-900">{c.title}</h2>
      {canAsk && (
        <form
          className="flex flex-col items-start gap-2"
          onSubmit={e => {
            e.preventDefault();
            void send(text.trim(), true);
          }}
        >
          <div className="w-full">
            <Field id={ASK_ID} label={c.ask}>
              <Textarea
                value={text}
                rows={3}
                maxLength={2000}
                placeholder={c.placeholder}
                onChange={e => setText(e.target.value)}
              />
            </Field>
          </div>
          {problem && <InlineMessage tone="danger">{problem}</InlineMessage>}
          <Button
            type="submit"
            variant="secondary"
            size="sm"
            disabled={!text.trim()}
            loading={asking.isLoading}
          >
            {asking.isLoading ? c.sending : c.send}
          </Button>
        </form>
      )}
      <HubQueryState query={query} failed={c.loadFailed}>
        {talk.length ? (
          <ul aria-live="polite" className="m-0 flex list-none flex-col p-0">
            {talk.map(t => (
              <Turn
                key={t.id}
                t={t}
                me={me}
                busy={asking.isLoading}
                onAgain={canAsk ? () => void send(t.body, false) : undefined}
              />
            ))}
          </ul>
        ) : (
          <p className="m-0 text-sm text-typography-700">{c.empty}</p>
        )}
      </HubQueryState>
    </section>
  );
};
