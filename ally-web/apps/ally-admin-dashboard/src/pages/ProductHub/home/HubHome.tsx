import React, { useCallback, useRef, useState } from "react";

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

import { ComingSoonTag } from "../ComingSoon";
import { homeCopy as c, hubCopy } from "../copy";
import { useHubSignedIn } from "../useHubSignedIn";
import { FirstReply } from "./FirstReply";
import { IdeaLink, useStartIdea } from "./IdeaParts";
import { SinceAway } from "./SinceAway";

interface Turn {
  words: string;
  result: HubCaptureResult;
}

/**
 * Hub Home, the right pane of the Ideas workspace (canvas: Ideas · capture). Type or speak; the
 * words are saved as an idea at once and its interview starts, so the Hub's reply comes back
 * researched, with the one question it couldn't look up (chunk 06). Earlier captures in this visit
 * fold to one line each above the latest; every capture is in My ideas beside it. Beside the
 * conversation, what moved without you and what waits on you. Blank input is ignored [FP-3138], and
 * a failed send keeps the words in the box.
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

  return (
    <main
      data-testid="product-hub-home"
      className="flex min-h-full w-full flex-col gap-6 px-4 py-5 md:px-6 xl:flex-row"
    >
      {/* Canvas: greeting at the top, the conversation settling above the composer, which sits at
          the bottom of the column however little there is to show. */}
      <section aria-label={c.hub} className="flex min-w-0 flex-1 flex-col gap-3.5">
        <div>
          <h1 className="m-0 text-2xl font-light text-typography-900">{c.greeting(name)}</h1>
          <p className="m-0 mt-0.5 text-sm text-typography-700">{c.prompt}</p>
        </div>
        <div aria-hidden className="min-h-6 flex-1" />

        {earlier.length > 0 && (
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {earlier.map(turn => (
              <li key={turn.result.idea.id}>
                <IdeaLink
                  idea={turn.result.idea}
                  className="flex items-center gap-3 border border-border-light bg-white px-4 py-2.5 text-sm text-typography-900 no-underline hover:bg-[#f4f4f4]"
                >
                  <span className="text-xs text-typography-700">{c.earlierToday}</span>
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
            <div className="max-w-[85%] self-end whitespace-pre-wrap bg-primary-500 px-4 py-3 text-[15px] leading-normal text-white">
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
            className="min-h-11 min-w-0 flex-1 resize-y border-0 bg-transparent p-2 text-[15px] text-typography-900 outline-none"
          />
          {/* Attaching a file: no upload for ideas yet. In place, disabled. Not on the phone board. */}
          <span className="relative hidden shrink-0 flex-col items-center md:flex" title={c.attach}>
            <button
              type="button"
              disabled
              aria-label={`${c.attach} (${hubCopy.comingSoon})`}
              className="flex h-11 w-11 cursor-not-allowed items-center justify-center border-0 bg-transparent text-[#8d8d8d]"
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                aria-hidden
              >
                <path d="M21 11.5l-8.5 8.5a5 5 0 0 1-7-7l9-9a3.3 3.3 0 0 1 4.7 4.7l-9 9a1.7 1.7 0 0 1-2.4-2.4l8.3-8.3" />
              </svg>
            </button>
            <ComingSoonTag className="pointer-events-none absolute -top-4 whitespace-nowrap" />
          </span>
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
      </section>

      {/* On a phone, what moved comes first (canvas: Home · phone). */}
      <SinceAway className="order-first xl:order-none xl:w-[300px] xl:shrink-0 xl:self-start 2xl:w-[360px]" />
    </main>
  );
};
