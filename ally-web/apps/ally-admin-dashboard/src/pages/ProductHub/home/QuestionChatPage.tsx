import React, { useEffect, useRef, useState } from "react";

import { Link, Navigate, useNavigate, useParams } from "react-router-dom";

import {
  type HubAgentReply,
  type HubQuestionChatTurn,
  useGetHubQuestionChatQuery,
} from "@api/productHubFrontDoor";
import type { HubCaptureSource } from "@api/productHubIdeas";

import { homeCopy, questionChatCopy as c } from "../copy";
import { HubLoadingLine } from "../hubLive";
import { hubPath } from "../hubRoutes";
import { AgentReply } from "./AgentReply";
import { useSendFromComposer } from "./composerSend";
import { appendSpoken, HubComposerBox } from "./HubComposerBox";

const ownBubble =
  "max-w-[85%] self-end whitespace-pre-wrap break-words bg-primary-500 px-4 py-3 text-md leading-normal text-white";

/** One saved answer, read back in the same card Home shows it in (its actions are not replayed). */
const asReply = (t: HubQuestionChatTurn): HubAgentReply => ({
  runId: t.runId,
  status: t.status === "running" ? "finished" : t.status,
  text: t.text ?? "",
  citations: t.citations,
  actions: [],
});

/**
 * 12-15 (owner): a question asked on Home, as a chat of its own. Recent chats opens it, tagged
 * Question. Asking again here carries the same chat on (the Hub reads the chat so far); a message
 * the Hub reads as an idea makes the chat that idea, and the idea's page opens.
 */
export const QuestionChatPage: React.FC = () => {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const { data, isLoading, isError } = useGetHubQuestionChatQuery(id, { skip: !id });
  const { sendFromComposer, sending } = useSendFromComposer();
  const [text, setText] = useState("");
  const [source, setSource] = useState<HubCaptureSource>("typed");
  const [pending, setPending] = useState<string | null>(null);
  const [bugPath, setBugPath] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const turns = data?.turns.length ?? 0;

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [turns, pending]);

  if (data?.ideaId) return <Navigate to={hubPath.idea(data.ideaId)} replace />;
  if (isLoading) return <HubLoadingLine label={homeCopy.sending} />;
  if (isError || !data)
    return (
      <div className="flex flex-col gap-2 p-6">
        <p className="m-0 text-md text-typography-900">{c.notFound}</p>
        <Link to={hubPath.home()} className="text-primary-500">
          {c.backHome}
        </Link>
      </div>
    );

  const send = async () => {
    const words = text.trim();
    if (!words || sending) return;
    setPending(words);
    setBugPath(null);
    const out = await sendFromComposer({ chatId: data.id, text: words, source });
    setPending(null);
    if (out.kind === "failed") return;
    setText("");
    setSource("typed");
    if (out.kind !== "captured") return;
    const idea = out.result.capture?.idea;
    if (idea) navigate(hubPath.idea(idea.id));
    else if (out.result.bug) setBugPath(out.result.bug.path);
  };

  return (
    <main data-testid="question-chat" className="flex h-full min-h-0 w-full flex-col">
      <div
        ref={scrollRef}
        className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-5 md:px-8"
      >
        <h1 className="m-0 break-words text-xl font-normal leading-[1.3] text-typography-900">
          {data.title}
        </h1>
        {data.turns.map(t => (
          <div key={t.runId} className="flex flex-col gap-3" data-testid="question-chat-turn">
            <div className={ownBubble}>
              <span className="sr-only">{homeCopy.you}: </span>
              {t.words}
            </div>
            {t.status === "running" ? (
              <p role="status" className="m-0 text-sm text-typography-700">
                {c.working}
              </p>
            ) : t.text ? (
              <AgentReply reply={asReply(t)} />
            ) : (
              <p className="m-0 text-sm text-typography-700">{c.noAnswer}</p>
            )}
          </div>
        ))}
        {pending && (
          <div className="flex flex-col gap-3">
            <div className={ownBubble}>{pending}</div>
            <p role="status" className="m-0 text-sm text-typography-700">
              {c.working}
            </p>
          </div>
        )}
        {bugPath && (
          <p className="m-0 text-sm text-typography-900" role="status">
            {c.filedBug}{" "}
            <Link to={bugPath} className="text-primary-500">
              {c.openBug}
            </Link>
          </p>
        )}
      </div>
      <div className="shrink-0 border-0 border-t border-solid border-border-light bg-white px-4 pb-4 pt-3 md:px-8">
        <HubComposerBox
          id="hub-question-chat"
          label={c.label}
          value={text}
          onChange={value => {
            setText(value);
            if (!value.trim()) setSource("typed");
          }}
          onSpoken={words => {
            setText(prev => appendSpoken(prev, words));
            setSource("spoken");
          }}
          onSend={() => void send()}
          placeholder={c.placeholder}
          busy={sending}
          sendLabel={homeCopy.send}
          busyNote={homeCopy.sending}
        />
      </div>
    </main>
  );
};
