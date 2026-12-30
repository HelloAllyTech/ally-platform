import { FC, useEffect, useMemo, useRef, useState } from "react";

import { useTranslation } from "react-i18next";

import { Button, Textarea } from "@ally-ui-mono/design-system";
import { useMarkArticleReadMutation } from "@api";
import { TrackItemStatus, TrackItemType } from "@types";

import { StepProps } from "./stepTypes";
import { useStartItem } from "./useStartItem";
import { ArticleProse } from "../../track-player/components/players/article/ArticleProse";
import { prepareArticleHtml } from "../../track-player/components/players/articleHtml";
import { ArticleQuestionCard } from "../../track-player/components/players/ArticleQuestionCard";
import { articlePieces } from "../articlePieces";
import {
  AllyBubble,
  AllyReaction,
  LearnerBubble,
  NextMove,
  ReplyChips,
  StepFailed,
  StepLoading,
} from "../Bubbles";
import { serverMessage } from "../serverMessage";
import { chipKeysFor, useTypingPause, variantFor } from "../voice";

/**
 * An article told as a conversation: its own text, a short message at a time, with its questions
 * where the author put them. Reading it here marks it read through the course's own route, so the
 * course's rules (every question answered, any minimum reading time) apply unchanged.
 */
export const ArticleStep: FC<StepProps> = ({
  item,
  initialStep,
  onStep,
  onNext,
  hasNext,
  askedAt,
  messages,
  askAlly,
}) => {
  const { t } = useTranslation();
  const { payload, failed, start } = useStartItem(item.id, true);
  const [markArticleRead, { isLoading: isMarking }] = useMarkArticleReadMutation();
  // Whether the reading was already finished when it was opened here. Kept as it was then: the
  // conversation the learner just had must not be redrawn as an old, finished reading the moment
  // it completes.
  const [wasDone] = useState(item.status === TrackItemStatus.COMPLETED);
  const [done, setDone] = useState(wasDone);
  const [shownOverride, setShownOverride] = useState<number | null>(null);
  const [answered, setAnswered] = useState<Set<string>>(new Set());
  const [refusal, setRefusal] = useState<string | null>(null);
  /** What the learner replied after each message, by its position (this visit only). */
  const [replies, setReplies] = useState<Record<number, string>>({});
  const { typing, after } = useTypingPause();

  // Ally's own questions around the reading, as saved: one before it, one after it.
  const thinkFirst = messages.find(m => m.kind === "think_first" && m.role === "ally");
  const checkIn = messages.find(m => m.kind === "check_in" && m.role === "ally");
  const checkAnswers = messages.filter(m => m.kind === "check_answer");
  /** A new reading opens with Ally's question; until it is here (or given up on), hold the text. */
  const fresh = !wasDone && initialStep < 1;
  const [thinking, setThinking] = useState<"asking" | "waiting" | "over">(
    fresh ? "asking" : "over",
  );
  const [busy, setBusy] = useState<null | "help" | "check_in" | "check_answer">(null);
  const [answerDraft, setAnswerDraft] = useState("");
  /** The check-in answer on its way, so it shows as the learner's message at once. */
  const [sentAnswer, setSentAnswer] = useState<string | null>(null);
  const askedThink = useRef(false);

  useEffect(() => {
    if (!fresh || askedThink.current) return undefined;
    askedThink.current = true;
    let live = true;
    // Ally is slow or silent: show the reading. A late question still appears above it.
    const giveUp = setTimeout(() => live && setThinking(s => (s === "asking" ? "over" : s)), 8000);
    void askAlly({ kind: "think_first", step: 0 }).then(message => {
      if (live) setThinking(s => (s === "asking" ? (message ? "waiting" : "over") : s));
    });
    return () => {
      live = false;
      clearTimeout(giveUp);
    };
    // Once, when the reading opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const article = payload?.type === TrackItemType.ARTICLE ? payload : null;
  const sayLabel = t("tracks2.article.callout.say");
  const infoLabel = t("tracks2.article.callout.info");
  const warnLabel = t("tracks2.article.callout.warn");
  const pieces = useMemo(() => {
    if (!article) return [];
    // Prepared exactly as the article player prepares it, so highlight boxes get their icon and
    // label and anything unsafe is removed before the text is cut into messages.
    const prepared = prepareArticleHtml(article.html, {
      labels: { say: sayLabel, info: infoLabel, warn: warnLabel },
      idPrefix: `chat-article-${item.id}`,
    });
    return articlePieces(prepared.html, article.questions ?? []);
  }, [article, item.id, sayLabel, infoLabel, warnLabel]);

  if (failed) return <StepFailed onRetry={() => void start()} />;
  if (!article) return <StepLoading />;

  const isAnswered = (id: string) =>
    answered.has(id) || Boolean(article.questions?.find(q => q.id === id)?.answered);
  // A finished article is shown whole; otherwise pick up where the conversation had got to.
  const shown = wasDone
    ? pieces.length
    : Math.min(pieces.length, Math.max(1, shownOverride ?? initialStep));
  const last = pieces.at(shown - 1);
  const waitingOnAnswer = last?.kind === "question" && !isAnswered(last.question.id);
  const atEnd = shown >= pieces.length;
  const takeaways = article.takeaways ?? [];
  const resources = article.resources ?? [];

  /** The two replies offered under the message at `index`, in the course's language. */
  const chipsFor = (index: number) => chipKeysFor(index).map(key => t(`courseChat.chips.${key}`));

  // The learner's reply goes up first, Ally "types" for a moment, then the next message shows.
  const showMore = (reply: string) => {
    const next = shown + 1;
    setReplies(prev => ({ ...prev, [shown - 1]: reply }));
    after(() => {
      setShownOverride(next);
      onStep(next);
    });
  };

  const markRead = async () => {
    setRefusal(null);
    try {
      await markArticleRead({ itemId: item.id }).unwrap();
      setDone(true);
    } catch (error) {
      // The course's own refusal, such as a minimum reading time not yet met.
      setRefusal(serverMessage(error) ?? t("courseChat.sendFailed"));
    }
  };

  /** The plain words of the message the learner is on, for "simpler" and "example". */
  const passageOf = (html: string) =>
    (new DOMParser().parseFromString(html, "text/html").body.textContent ?? "")
      .replace(/\s+/g, " ")
      .trim();
  const canHelp = !done && !typing && !waitingOnAnswer && last?.kind === "html";

  const help = async (kind: "simpler" | "example", label: string) => {
    if (last?.kind !== "html" || busy) return;
    setBusy("help");
    await askAlly({ kind, text: label, about: passageOf(last.html), step: shown });
    setBusy(null);
  };

  const startCheckIn = async () => {
    setBusy("check_in");
    await askAlly({ kind: "check_in", step: pieces.length });
    setBusy(null);
  };

  const sendAnswer = async () => {
    const text = answerDraft.trim();
    if (!text || busy) return;
    setBusy("check_answer");
    setSentAnswer(text);
    const reply = await askAlly({ kind: "check_answer", text, step: pieces.length });
    if (reply) setAnswerDraft("");
    setSentAnswer(null);
    setBusy(null);
  };

  const thinkBubble = thinkFirst && (
    <AllyBubble testId="think-first">
      <p className="text-xs font-medium uppercase tracking-wide text-typography-700">
        {t("courseChat.active.thinkLabel")}
      </p>
      <p className="mt-1 whitespace-pre-wrap">{thinkFirst.text}</p>
    </AllyBubble>
  );

  // Before the reading: Ally's question, and the text only once the learner has had a think.
  if (thinking !== "over") {
    return (
      <>
        {thinking === "asking" && (
          <StepLoading label={t("courseChat.typing")} testId="ally-typing" />
        )}
        {thinking === "waiting" && (
          <>
            {thinkBubble}
            <ReplyChips
              options={[t("courseChat.active.thinkIdea"), t("courseChat.active.thinkUnsure")]}
              onPick={reply => {
                setReplies(prev => ({ ...prev, [-1]: reply }));
                after(() => {
                  setThinking("over");
                  setShownOverride(1);
                  onStep(1);
                });
              }}
              disabled={typing}
              testId="think-chips"
            />
          </>
        )}
      </>
    );
  }

  return (
    <>
      {thinkBubble}
      {thinkFirst && replies[-1] && <LearnerBubble>{replies[-1]}</LearnerBubble>}
      {pieces.slice(0, shown).map((piece, index) => (
        <div key={piece.key} className="flex flex-col gap-3">
          <AllyBubble wide={piece.kind === "question"} testId={`article-piece-${index}`}>
            {piece.kind === "html" ? (
              <ArticleProse html={piece.html} />
            ) : (
              <ArticleQuestionCard
                bare
                itemId={item.id}
                question={piece.question}
                onAnswered={result => {
                  setAnswered(prev => new Set(prev).add(piece.question.id));
                  // The last answer can complete the article on the server.
                  if (result.completion?.completed) setDone(true);
                }}
              />
            )}
          </AllyBubble>
          {askedAt(index + 1, index + 1 === shown)}
          {/* The learner's side of the conversation: what they said to move on from this message. */}
          {!wasDone && (index < shown - 1 || typing) && (
            <LearnerBubble>{replies[index] ?? chipsFor(index)[0]}</LearnerBubble>
          )}
        </div>
      ))}

      {typing && <StepLoading label={t("courseChat.typing")} testId="ally-typing" />}

      {atEnd && !waitingOnAnswer && (takeaways.length > 0 || resources.length > 0) && (
        <AllyBubble testId="article-end">
          {takeaways.length > 0 && (
            <>
              <p className="font-medium">{t("courseChat.article.takeaways")}</p>
              <ul className="mt-2 list-disc space-y-1 pl-5">
                {takeaways.map(line => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </>
          )}
          {resources.length > 0 && (
            <div className={takeaways.length > 0 ? "mt-3" : ""}>
              <p className="font-medium">{t("courseChat.article.resources")}</p>
              <ul className="mt-2 space-y-1">
                {resources.map(resource => (
                  <li key={resource.id}>
                    <a
                      href={resource.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-primary-500 underline underline-offset-2"
                    >
                      {resource.title}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </AllyBubble>
      )}

      {done && !wasDone && (
        <AllyReaction testId="reaction">
          {t(`courseChat.react.articleDone${variantFor(item.id, 3)}`)}
        </AllyReaction>
      )}

      {/* After the reading: one question in the learner's own words, if they want it. Not scored. */}
      {done && checkIn && (
        <>
          <AllyBubble testId="check-in">
            <p className="text-xs font-medium uppercase tracking-wide text-typography-700">
              {t("courseChat.active.checkLabel")}
            </p>
            <p className="mt-1 whitespace-pre-wrap">{checkIn.text}</p>
          </AllyBubble>
          {checkAnswers.map(m =>
            m.role === "learner" ? (
              <LearnerBubble key={m.id}>{m.text}</LearnerBubble>
            ) : (
              <AllyBubble key={m.id} testId="check-reply">
                <p className="whitespace-pre-wrap">{m.text}</p>
              </AllyBubble>
            ),
          )}
          {sentAnswer && <LearnerBubble>{sentAnswer}</LearnerBubble>}
          {busy === "check_answer" && (
            <StepLoading label={t("courseChat.typing")} testId="ally-typing" />
          )}
          {checkAnswers.length === 0 && !sentAnswer && (
            <div className="ml-9 flex flex-col items-end gap-2" data-testid="check-answer">
              <Textarea
                value={answerDraft}
                onChange={event => setAnswerDraft(event.target.value)}
                placeholder={t("courseChat.active.checkPlaceholder")}
                aria-label={t("courseChat.active.checkPlaceholder")}
                rows={2}
                maxLength={1000}
              />
              <Button
                variant="secondary"
                onClick={() => void sendAnswer()}
                disabled={!answerDraft.trim() || busy !== null}
              >
                {t("courseChat.active.checkSend")}
              </Button>
            </div>
          )}
        </>
      )}
      {busy === "check_in" && <StepLoading label={t("courseChat.typing")} testId="ally-typing" />}
      {done && !wasDone && !checkIn && busy !== "check_in" && (
        <ReplyChips
          quiet
          options={[t("courseChat.active.checkOffer")]}
          onPick={() => void startCheckIn()}
          testId="check-offer"
        />
      )}

      {canHelp && (
        <ReplyChips
          quiet
          options={[t("courseChat.active.simpler"), t("courseChat.active.example")]}
          onPick={label =>
            void help(label === t("courseChat.active.simpler") ? "simpler" : "example", label)
          }
          disabled={busy !== null}
          testId="help-chips"
        />
      )}

      {typing ? null : done ? (
        hasNext && <NextMove label={t("courseChat.carryOn")} onClick={onNext} testId="carry-on" />
      ) : waitingOnAnswer ? (
        <p className="text-right text-sm text-typography-700">
          {t("courseChat.article.answerFirst")}
        </p>
      ) : atEnd ? (
        <NextMove
          label={t("courseChat.article.markRead")}
          onClick={() => void markRead()}
          disabled={isMarking}
          hint={refusal}
          testId="mark-read"
        />
      ) : (
        <ReplyChips options={chipsFor(shown - 1)} onPick={showMore} testId="continue" />
      )}
    </>
  );
};
