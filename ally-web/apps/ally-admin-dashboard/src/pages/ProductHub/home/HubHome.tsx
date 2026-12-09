import React, { useCallback, useEffect, useRef, useState } from "react";

import { toast } from "sonner";

import { hubErrorMessage } from "@api/productHub";
import {
  type HubCaptureResult,
  type HubCaptureSource,
  type HubIdea,
  useCaptureHubIdeaMutation,
  useHubDictateMutation,
} from "@api/productHubIdeas";
import { DictationButton } from "@pages/Roadmap/components/DictationButton";

import { homeCopy as c } from "../copy";
import { useHubSignedIn } from "../useHubSignedIn";
import { FirstReply } from "./FirstReply";
import { IdeaLink, useStartIdea } from "./IdeaParts";
import { SinceAway } from "./SinceAway";

interface Turn {
  words: string;
  result: HubCaptureResult;
}

/**
 * Hub Home, the right pane of the Ideas workspace (canvas: Home · right column fills to the
 * bottom). Home is a conversation: the greeting at the top, the thread anchored to the bottom
 * (earlier captures this visit fold to one line each, the latest reply last) and the composer at
 * the foot of the column; only the thread scrolls. Type or speak; the words are saved as an idea
 * at once and its interview starts, so the Hub's reply comes back researched (chunk 06). Every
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
  const [capture, { isLoading }] = useCaptureHubIdeaMutation();
  const [hubDictate] = useHubDictateMutation();
  const { start } = useStartIdea();
  const boxRef = useRef<HTMLTextAreaElement>(null);
  const threadRef = useRef<HTMLDivElement>(null);

  // A new exchange lands at the bottom of the thread: keep it in view.
  useEffect(() => {
    const el = threadRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [turns.length]);

  const transport = useCallback((form: FormData) => hubDictate(form).unwrap(), [hubDictate]);

  const onSpoken = useCallback((words: string) => {
    setText(prev => (prev && !/\s$/.test(prev) ? `${prev} ${words}` : `${prev}${words}`));
    setSource("spoken");
    boxRef.current?.focus();
  }, []);

  const replaceIdea = (id: string) => (idea: HubIdea) =>
    setTurns(prev =>
      prev.map(turn =>
        turn.result.idea.id === id ? { ...turn, result: { ...turn.result, idea } } : turn,
      ),
    );

  const send = async (event?: React.FormEvent) => {
    event?.preventDefault();
    const words = text.trim();
    if (!words || isLoading) return;
    try {
      const result = await capture({ words, source }).unwrap();
      setTurns(prev => [...prev, { words, result }]);
      setText("");
      setSource("typed");
      // Answering is the interview: research starts now, so the reply comes back researched.
      if (result.idea.state === "not_started") {
        const started = await start(result.idea);
        if (started) replaceIdea(result.idea.id)(started);
      }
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
          placeholder={c.placeholder}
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
                  <li key={turn.result.idea.id}>
                    <IdeaLink
                      idea={turn.result.idea}
                      className="flex items-center gap-3 border border-border-light bg-white px-4 py-2 text-sm text-typography-900 no-underline hover:bg-[#f4f4f4]"
                    >
                      <span className="whitespace-nowrap text-xs text-typography-700">
                        {c.earlierToday}
                      </span>
                      <strong className="min-w-0 flex-1 truncate font-semibold">
                        {turn.result.idea.title}
                      </strong>
                      <span className="text-primary-500">{c.open}</span>
                    </IdeaLink>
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
                <FirstReply
                  key={latest.result.idea.id}
                  result={latest.result}
                  onIdea={replaceIdea(latest.result.idea.id)}
                />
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
