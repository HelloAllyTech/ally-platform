import React, { useEffect, useState } from "react";

import { Button, Card, Input, Spinner } from "@ally-ui-mono/design-system";
import {
  useGetFirstWinStatusQuery,
  useLazyGetCopilotPassageQuery,
  useTestBotDraftMutation,
  useWriteFirstWinQuestionsMutation,
} from "@api";
import type { CopilotPassage, FirstWinView } from "@types";

import { IV } from "./copy";

const F = IV.firstWin;

/** How often the card asks whether the new source is readable yet, while it is being read. */
export const FIRST_WIN_POLL_MS = 6_000;

interface Answer {
  question: string;
  reply: string | null;
  passage: CopilotPassage | null;
  /** The cited source's title when its passage text could not be read. */
  sourceTitle: string | null;
  failed: boolean;
}

/**
 * The first win during setup (story B10): right after a source is added, "I've read your
 * <document>. Try asking it something." with three questions taken from it. Tapping one shows the
 * assistant's real answer beside the interview, with the passage it came from; "That's not right"
 * hands the problem to the copilot. While the source is still being read it says so and offers
 * only what is ready. The card says each question uses a little credit before anything runs, and
 * writing the three questions waits for a tap ("Show me three questions") for the same reason.
 */
export const FirstWinCard: React.FC<{
  chatbotId: string;
  draftId: string;
  onWrong: (message: string) => void;
  onSkip: () => void;
  onCreditsOut?: () => void;
}> = ({ chatbotId, draftId, onWrong, onSkip, onCreditsOut }) => {
  const [poll, setPoll] = useState(FIRST_WIN_POLL_MS);
  const status = useGetFirstWinStatusQuery(chatbotId, { pollingInterval: poll });
  const [write, writing] = useWriteFirstWinQuestionsMutation();
  const [test] = useTestBotDraftMutation();
  const [readPassage] = useLazyGetCopilotPassageQuery();
  const [questions, setQuestions] = useState<FirstWinView["questions"] | null>(null);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [asking, setAsking] = useState(false);
  const [own, setOwn] = useState("");

  const source = status.data?.source ?? null;
  const progress = status.data?.progress ?? null;
  const readyAll = Boolean(progress && progress.total > 0 && progress.ready >= progress.total);
  const anyReady = Boolean(progress && progress.ready > 0);

  // Stop asking once everything is read.
  useEffect(() => setPoll(readyAll ? 0 : FIRST_WIN_POLL_MS), [readyAll]);

  if (!source) return null;

  const getQuestions = async () => {
    try {
      const view = await write(chatbotId).unwrap();
      setQuestions(view.questions);
    } catch (error) {
      if ((error as { status?: number })?.status === 402) onCreditsOut?.();
      setQuestions([]);
    }
  };

  const ask = async (question: string) => {
    setAsking(true);
    setAnswer({ question, reply: null, passage: null, sourceTitle: null, failed: false });
    try {
      const result = await test({ id: draftId, message: question }).unwrap();
      const citation = (result.citations ?? [])[0] as
        | { chunk_id?: string; document_title?: string }
        | undefined;
      let passage: CopilotPassage | null = null;
      if (citation?.chunk_id) {
        try {
          passage =
            (await readPassage({ chatbotId, chunkId: citation.chunk_id }).unwrap()).passage ?? null;
        } catch {
          passage = null;
        }
      }
      setAnswer({
        question,
        reply: result.reply,
        passage,
        sourceTitle: citation?.document_title ?? null,
        failed: false,
      });
    } catch (error) {
      if ((error as { status?: number })?.status === 402) onCreditsOut?.();
      setAnswer({ question, reply: null, passage: null, sourceTitle: null, failed: true });
    } finally {
      setAsking(false);
    }
  };

  return (
    <Card>
      <div className="ally-iv__firstwin" data-testid="first-win">
        <h3 className="ally-iv__firstwin-title">{F.card(source.title)}</h3>
        <p className="ds-type-body-compact text-ds-muted" id="first-win-cost">
          {F.cost}
        </p>
        {progress && !readyAll && progress.total > 0 && (
          <p className="ds-type-body-compact text-ds-muted" role="status">
            {F.stillReading(progress.ready, progress.total)}
          </p>
        )}
        {!anyReady ? (
          <p className="ds-type-body-compact text-ds-muted" role="status">
            {F.waiting}
          </p>
        ) : questions === null ? (
          <Button
            variant="secondary"
            disabled={writing.isLoading}
            aria-describedby="first-win-cost"
            onClick={() => void getQuestions()}
            data-testid="first-win-get"
          >
            {writing.isLoading ? <Spinner label={F.writing} size="sm" showLabel /> : F.getQuestions}
          </Button>
        ) : (
          <>
            {questions.length === 0 && (
              <p className="ds-type-body-compact text-ds-muted">{F.none}</p>
            )}
            <ul className="ally-iv__firstwin-list">
              {questions.map(q => (
                <li key={q.question}>
                  <Button
                    variant="ghost"
                    disabled={asking}
                    aria-describedby="first-win-cost"
                    onClick={() => void ask(q.question)}
                  >
                    {q.question}
                  </Button>
                </li>
              ))}
            </ul>
            <form
              className="ally-iv__firstwin-own"
              onSubmit={event => {
                event.preventDefault();
                if (own.trim()) void ask(own.trim());
              }}
            >
              <div className="ally-field">
                <label className="ally-field__label ds-type-label" htmlFor="first-win-own">
                  {F.ownLabel}
                </label>
                <Input
                  id="first-win-own"
                  value={own}
                  onChange={event => setOwn(event.target.value)}
                />
              </div>
              <Button variant="secondary" type="submit" disabled={asking || !own.trim()}>
                {F.ask}
              </Button>
            </form>
          </>
        )}

        {answer && (
          <section
            className="ally-iv__answer"
            aria-label={F.answerHeading}
            aria-live="polite"
            aria-busy={asking}
            data-testid="first-win-answer"
          >
            <p className="ds-type-body-compact text-ds-muted ally-iv__answer-q">
              {answer.question}
            </p>
            {asking ? (
              <Spinner label={F.asking} size="sm" showLabel />
            ) : answer.failed ? (
              <p className="ds-type-body-compact text-ds-muted">{F.answerFailed}</p>
            ) : (
              <>
                <p>{answer.reply}</p>
                {answer.passage ? (
                  <blockquote className="ally-iv__passage" data-testid="first-win-passage">
                    <p className="ds-type-body-compact text-ds-muted">
                      {F.from}: {answer.passage.sourceTitle}
                      {answer.passage.section ? ` › ${answer.passage.section}` : ""}
                    </p>
                    <p className="ally-iv__passage-text">{answer.passage.text}</p>
                  </blockquote>
                ) : answer.sourceTitle ? (
                  <p className="ds-type-body-compact text-ds-muted">
                    {F.from}: {answer.sourceTitle}
                  </p>
                ) : (
                  <p className="ds-type-body-compact text-ds-muted">{F.noSource}</p>
                )}
                <Button
                  variant="ghost"
                  onClick={() =>
                    onWrong(
                      `${F.wrong}: I asked "${answer.question}" and it said "${(answer.reply ?? "").slice(0, 300)}"`,
                    )
                  }
                >
                  {F.wrong}
                </Button>
              </>
            )}
          </section>
        )}

        <div>
          <Button variant="ghost" onClick={onSkip}>
            {F.skip}
          </Button>
        </div>
      </div>
    </Card>
  );
};
