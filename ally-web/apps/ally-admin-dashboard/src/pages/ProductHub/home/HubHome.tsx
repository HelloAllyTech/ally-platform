import React, { useCallback, useEffect, useRef, useState } from "react";

import { toast } from "sonner";

import { hubErrorMessage } from "@api/productHub";
import {
  type HubComposerResult,
  useKeepHubReadingMutation,
  useSendHubComposerMutation,
  useSwitchHubReadingMutation,
} from "@api/productHubFrontDoor";
import { type HubCaptureSource, type HubIdea, useHubDictateMutation } from "@api/productHubIdeas";
import { DictationButton } from "@pages/Roadmap/components/DictationButton";

import { homeCopy as c } from "../copy";
import { useHubSignedIn } from "../useHubSignedIn";
import { AgentReply } from "./AgentReply";
import { FirstReply } from "./FirstReply";
import { IdeaLink, useStartIdea } from "./IdeaParts";
import { SinceAway } from "./SinceAway";

interface Turn {
  words: string;
  source: HubCaptureSource;
  result: HubComposerResult;
}

const EXAMPLE_MS = 4000;

/**
 * Hub Home, the right pane of the Ideas workspace (canvas: Home · right column fills to the
 * bottom). Home is a conversation: the greeting at the top, the thread anchored to the bottom
 * (earlier captures this visit fold to one line each, the latest reply last) and the composer at
 * the foot of the column; only the thread scrolls. Type or speak; the Hub reads each message as an
 * idea (saved, its interview starts: chunk 06), a question (the Hub agent answers with sources) or
 * a request (done as you, with Undo), chunk 10c; every reading is one click to correct. Every
 * capture is in My ideas beside it. The right column runs the full height: what only you can
 * answer, then what moved without you. On a phone the column folds above the conversation and the
 * composer stays at the bottom. Blank input is ignored [FP-3138], and a failed send keeps the
 * words in the box.
 */
export const HubHome: React.FC = () => {
  const { name } = useHubSignedIn();
  const [text, setText] = useState("");
  const [source, setSource] = useState<HubCaptureSource>("typed");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [sendComposer, { isLoading: sending }] = useSendHubComposerMutation();
  const [switchReading, { isLoading: switching }] = useSwitchHubReadingMutation();
  const [keepReading] = useKeepHubReadingMutation();
  const isLoading = sending || switching;
  const [example, setExample] = useState(0);
  const [hubDictate] = useHubDictateMutation();
  const { start } = useStartIdea();
  const boxRef = useRef<HTMLTextAreaElement>(null);
  const threadRef = useRef<HTMLDivElement>(null);

  // A new exchange lands at the bottom of the thread: keep it in view.
  useEffect(() => {
    const el = threadRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [turns.length]);

  // The grey examples rotate while the box is empty (an idea, a question, a request).
  useEffect(() => {
    if (text) return undefined;
    const id = window.setInterval(() => setExample(i => (i + 1) % c.examples.length), EXAMPLE_MS);
    return () => window.clearInterval(id);
  }, [text]);

  const transport = useCallback((form: FormData) => hubDictate(form).unwrap(), [hubDictate]);

  const onSpoken = useCallback((words: string) => {
    setText(prev => (prev && !/\s$/.test(prev) ? `${prev} ${words}` : `${prev}${words}`));
    setSource("spoken");
    boxRef.current?.focus();
  }, []);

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
    const idea = result.capture?.idea;
    if (idea?.state === "not_started") {
      const started = await start(idea);
      if (started) replaceIdea(idea.id)(started);
    }
  };

  /** One click: "This was a question" or "Save as an idea". The turn is replaced in place. */
  const switchTo = async (turn: Turn, to: "idea" | "question") => {
    try {
      const result = await switchReading({
        decisionId: turn.result.decisionId,
        to,
        words: turn.words,
        ideaId: turn.result.capture?.idea.id,
        source: turn.source,
      }).unwrap();
      setTurns(prev =>
        prev.map(t => (t.result.decisionId === turn.result.decisionId ? { ...t, result } : t)),
      );
      await startIfNew(result);
    } catch (error) {
      toast.error(hubErrorMessage(error, c.switchFailed));
    }
  };

  const send = async (event?: React.FormEvent) => {
    event?.preventDefault();
    const words = text.trim();
    if (!words || isLoading) return;
    try {
      const previous = turns[turns.length - 1];
      const result = await sendComposer({ words, source }).unwrap();
      // Moving on without undoing keeps the last reading (logged for the classifier's evals).
      if (previous)
        void keepReading(previous.result.decisionId)
          .unwrap()
          .catch(() => undefined);
      setTurns(prev => [...prev, { words, source, result }]);
      setText("");
      setSource("typed");
      await startIfNew(result);
    } catch (error) {
      toast.error(hubErrorMessage(error, c.sendFailed));
    }
  };

  const latest = turns[turns.length - 1];
  const earlier = turns.slice(0, -1);

  const composer = (
    <>
      <form
        onSubmit={send}
        className="flex items-end gap-1 border border-border-light border-b-primary-500 bg-white p-2 [border-bottom-width:2px]"
      >
        <label htmlFor="hub-capture" className="sr-only">
          {c.inputLabel}
        </label>
        <textarea
          id="hub-capture"
          ref={boxRef}
          rows={2}
          value={text}
          disabled={isLoading}
          placeholder={c.examples[example]}
          onChange={event => {
            setText(event.target.value);
            if (!event.target.value.trim()) setSource("typed");
          }}
          onKeyDown={event => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              void send();
            }
          }}
          className="min-h-11 min-w-0 flex-1 resize-none border-0 bg-transparent p-2 text-[15px] text-typography-900 outline-none"
        />
        <DictationButton
          onText={onSpoken}
          transport={transport}
          disabled={isLoading}
          large={false}
          boxLabel={c.inputLabel}
        />
        <button
          type="submit"
          aria-label={c.send}
          disabled={isLoading || !text.trim()}
          className="flex h-11 w-11 shrink-0 items-center justify-center border-0 bg-primary-500 text-white disabled:opacity-50"
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            aria-hidden
          >
            <path d="M5 12h14M13 6l6 6-6 6" />
          </svg>
        </button>
      </form>
      {isLoading && (
        <p role="status" className="m-0 -mt-2 text-sm text-typography-700">
          {c.sending}
        </p>
      )}
    </>
  );

  return (
    <main
      data-testid="product-hub-home"
      className="mx-auto flex h-full w-full max-w-[1400px] flex-col gap-4 px-4 py-4 md:px-6 md:py-5 lg:flex-row lg:gap-6"
    >
      <section
        aria-label={c.hub}
        className="flex min-h-[60vh] min-w-0 flex-1 flex-col gap-3.5 lg:min-h-0"
      >
        <div className="shrink-0">
          <h1 className="m-0 text-2xl font-light text-typography-900">{c.greeting(name)}</h1>
          <p className="m-0 mt-0.5 text-sm text-typography-700">{c.prompt}</p>
        </div>

        <div
          ref={threadRef}
          data-testid="hub-thread"
          className="flex min-h-0 flex-1 flex-col overflow-y-auto"
        >
          {/* `mt-auto` anchors the thread to the bottom, next to the composer. */}
          <div className="mt-auto flex flex-col gap-3.5">
            {earlier.length > 0 && (
              <ul className="m-0 flex list-none flex-col gap-2 p-0">
                {earlier.map(turn => (
                  <li key={turn.result.decisionId}>
                    {turn.result.capture ? (
                      <IdeaLink
                        idea={turn.result.capture.idea}
                        className="flex items-start gap-3 border border-border-light bg-white px-4 py-2 text-sm text-typography-900 no-underline hover:bg-[#f4f4f4]"
                      >
                        <span className="whitespace-nowrap text-xs text-typography-700">
                          {c.earlierToday}
                        </span>
                        <strong
                          className="line-clamp-3 min-w-0 flex-1 break-words font-semibold"
                          title={turn.result.capture.idea.title}
                        >
                          {turn.result.capture.idea.title}
                        </strong>
                        <span className="text-primary-500">{c.open}</span>
                      </IdeaLink>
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
                <div className="max-w-[80%] self-end whitespace-pre-wrap bg-primary-500 px-4 py-3 text-[15px] leading-normal text-white">
                  <span className="sr-only">{c.you}: </span>
                  {latest.words}
                </div>
                {latest.result.capture ? (
                  <>
                    <FirstReply
                      key={latest.result.capture.idea.id}
                      result={latest.result.capture}
                      onIdea={replaceIdea(latest.result.capture.idea.id)}
                    />
                    <button
                      type="button"
                      disabled={isLoading}
                      onClick={() => void switchTo(latest, "question")}
                      className="self-start border-0 bg-transparent p-0 text-sm text-primary-500 underline disabled:opacity-50"
                    >
                      {c.wasQuestion}
                    </button>
                  </>
                ) : latest.result.request ? (
                  <AgentReply key={latest.result.decisionId} reply={latest.result.request} />
                ) : latest.result.answer ? (
                  <AgentReply
                    key={latest.result.decisionId}
                    reply={latest.result.answer}
                    saving={isLoading}
                    onSaveAsIdea={() => void switchTo(latest, "idea")}
                  />
                ) : null}
              </div>
            )}
          </div>
        </div>

        <div className="flex shrink-0 flex-col gap-3">{composer}</div>
      </section>

      <SinceAway className="order-first shrink-0 lg:order-none lg:w-[320px] 2xl:w-[360px]" />
    </main>
  );
};
