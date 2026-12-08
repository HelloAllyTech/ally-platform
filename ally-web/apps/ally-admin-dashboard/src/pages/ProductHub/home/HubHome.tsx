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

import { homeCopy as c } from "../copy";
import { useHubSignedIn } from "../useHubSignedIn";
import { IdeaActions, IdeaFacts, SimilarIdeas } from "./IdeaParts";

interface Turn {
  words: string;
  result: HubCaptureResult;
}

/** One capture in the conversation: what was said, then what the Hub understood. */
const UnderstoodCard: React.FC<{ turn: Turn; onIdea: (idea: HubIdea) => void }> = ({
  turn,
  onIdea,
}) => {
  const { idea, understood, similar } = turn.result;
  const nothingUnderstood = understood.skipped !== null;
  return (
    <article
      data-testid="understood-card"
      className="flex max-w-full flex-col gap-3.5 border border-border-light bg-white p-4"
    >
      <div className="text-xs font-semibold uppercase tracking-wide text-typography-700">
        {c.understoodTitle}
      </div>
      <p className="m-0 text-[15px] leading-normal text-typography-900">
        {nothingUnderstood
          ? c.notUnderstood[understood.skipped ?? "failed"]
          : `${c.understoodLead} ${c.savedAsIdea}`}
      </p>
      <IdeaFacts idea={idea} onChange={onIdea} />
      <SimilarIdeas ideaId={idea.id} similar={similar} />
      <IdeaActions idea={idea} onChange={onIdea} justCaptured />
    </article>
  );
};

/**
 * Hub Home, the right pane of the Ideas workspace (chunk 04). Type or speak; the words are saved as
 * an idea at once, then the Hub says what it understood. The box sits at the top, so it is the
 * first thing in reach, and what was understood appears right under it, newest first. The
 * conversation lives on this page only; every capture is in My ideas beside it, Not started until
 * its interview starts. Blank input is ignored [FP-3138], and a failed send keeps the words in the
 * box.
 */
export const HubHome: React.FC = () => {
  const { name } = useHubSignedIn();
  const [text, setText] = useState("");
  const [source, setSource] = useState<HubCaptureSource>("typed");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [capture, { isLoading }] = useCaptureHubIdeaMutation();
  const [hubDictate] = useHubDictateMutation();
  const boxRef = useRef<HTMLTextAreaElement>(null);

  const transport = useCallback((form: FormData) => hubDictate(form).unwrap(), [hubDictate]);

  const onSpoken = useCallback((words: string) => {
    setText(prev => (prev && !/\s$/.test(prev) ? `${prev} ${words}` : `${prev}${words}`));
    setSource("spoken");
    boxRef.current?.focus();
  }, []);

  const send = async (event?: React.FormEvent) => {
    event?.preventDefault();
    const words = text.trim();
    if (!words || isLoading) return;
    try {
      const result = await capture({ words, source }).unwrap();
      setTurns(prev => [...prev, { words, result }]);
      setText("");
      setSource("typed");
    } catch (error) {
      toast.error(hubErrorMessage(error, c.sendFailed));
    }
  };

  const replaceIdea = (index: number) => (idea: HubIdea) =>
    setTurns(prev =>
      prev.map((turn, i) => (i === index ? { ...turn, result: { ...turn.result, idea } } : turn)),
    );

  return (
    <main
      data-testid="product-hub-home"
      className="flex w-full max-w-[920px] flex-col gap-4 px-4 py-5 md:px-6"
    >
      <section aria-label={c.hub} className="flex min-w-0 flex-col gap-4">
        <div>
          <h1 className="m-0 text-2xl font-light text-typography-900">{c.greeting(name)}</h1>
          <p className="m-0 mt-1 text-sm text-typography-700">{c.prompt}</p>
        </div>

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
            rows={3}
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

        {/* Newest first, right under the box. */}
        <ol className="m-0 flex list-none flex-col gap-4 p-0" aria-live="polite">
          {turns
            .map((turn, index) => ({ turn, index }))
            .reverse()
            .map(({ turn, index }) => (
              <li key={turn.result.idea.id} className="flex flex-col gap-3">
                <div className="max-w-[85%] self-end whitespace-pre-wrap bg-primary-500 px-4 py-3 text-[15px] leading-normal text-white">
                  <span className="sr-only">{c.you}: </span>
                  {turn.words}
                </div>
                <UnderstoodCard turn={turn} onIdea={replaceIdea(index)} />
              </li>
            ))}
        </ol>
      </section>
    </main>
  );
};
