import { FC, useMemo, useState } from "react";

import { useTranslation } from "react-i18next";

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

  return (
    <>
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
