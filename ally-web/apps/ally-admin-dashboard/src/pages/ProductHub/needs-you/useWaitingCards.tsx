import React, { useState } from "react";

import { toast } from "sonner";

import { hubErrorMessage } from "@api/productHub";
import { type HubNeedsYou, useAnswerHeldQuestionMutation } from "@api/productHubNeedsYou";

import { AnsweredLine, useUndoableSend } from "../components/DecisionCard";
import { needsYouCopy as c } from "../copy";
import { BetDecision } from "./BetDecisions";
import { DecisionView } from "./DecisionView";
import { HeldQuestionCard } from "./HeldQuestionCard";
import { decisionTitle, splitNeeds } from "./needsModel";

const without = <T,>(m: Record<string, T>, id: string) => {
  const next = { ...m };
  delete next[id];
  return next;
};

export interface Answered {
  text: string;
  title: string;
}

/** One waiting item, in the order it is drawn: the shared card, answerable in place. */
export interface WaitingCard {
  type: "question" | "decision";
  id: string;
  at: string | null;
  node: (lit: boolean) => React.ReactNode;
}

/** Newest first (Needs you, board B) or oldest first (Home, board G). No date goes last. */
const byAge = (order: "newest" | "oldest") => (x: WaitingCard, y: WaitingCard) =>
  order === "newest"
    ? (y.at ?? "").localeCompare(x.at ?? "")
    : (x.at ?? "￿").localeCompare(y.at ?? "￿");

/**
 * What waits on me as the shared cards (boards A, B, G), for Needs you and Home alike: questions
 * passed or sent back to me (`HeldQuestionCard`), "outside the bets" decisions (`BetDecision`) and
 * leader choices (`DecisionView` → `LeaderDecisionCard`). Updates are never cards. An answered
 * card folds to "✓ Answered: … · Undo" and its send waits `UNDO_MS` [FP-1425]; a send that fails
 * brings the card back [BL-0062]. The folded lines last as long as the component that holds this.
 */
export const useWaitingCards = (
  data: HubNeedsYou,
  order: "newest" | "oldest",
  /** Called as a card is answered (before its send), e.g. to move on to the next one. */
  onAnswered?: (id: string) => void,
) => {
  const [answer] = useAnswerHeldQuestionMutation();
  const { schedule, undo, waiting } = useUndoableSend();
  const [answered, setAnswered] = useState<Record<string, Answered>>({});
  const { decisions } = splitNeeds(data);
  const bets = data.betDecisions ?? [];

  const fold = (id: string, a: Answered, run: () => Promise<boolean>) => {
    onAnswered?.(id);
    setAnswered(m => ({ ...m, [id]: a }));
    schedule(id, async () => {
      const ok = await run();
      if (!ok) setAnswered(m => without(m, id));
    });
  };
  const unfold = (id: string) => {
    undo(id);
    setAnswered(m => without(m, id));
  };

  const items: WaitingCard[] = [
    ...data.items.map(
      (i): WaitingCard => ({
        type: "question",
        id: i.id,
        at: i.heldSince,
        node: on => (
          <HeldQuestionCard
            item={i}
            highlight={on}
            onAnswer={(summary, words) =>
              fold(i.id, { text: summary, title: i.question.text }, () =>
                answer({ questionId: i.id, answer: words })
                  .unwrap()
                  .then(() => {
                    toast.success(c.thanks);
                    return true;
                  })
                  .catch(e => {
                    toast.error(hubErrorMessage(e, c.failed));
                    return false;
                  }),
              )
            }
          />
        ),
      }),
    ),
    ...bets.map(
      (b): WaitingCard => ({
        type: "decision",
        id: b.id,
        at: b.createdAt,
        node: on => (
          <BetDecision
            d={b}
            highlight={on}
            onDecide={(accept, run) =>
              fold(
                b.id,
                {
                  text: `${accept ? c.bet.accept : c.bet.decline} · ${b.ideaTitle}`,
                  title: c.bet.question(b.ideaTitle),
                },
                run,
              )
            }
          />
        ),
      }),
    ),
    ...decisions.map(
      (u): WaitingCard => ({
        type: "decision",
        id: u.id,
        at: u.createdAt,
        node: on => (
          <DecisionView
            update={u}
            highlight={on}
            onChoose={(person, run) =>
              fold(
                u.id,
                {
                  text: `${person.name} · ${decisionTitle(u) ?? ""}`.replace(/ · $/, ""),
                  title: u.text,
                },
                run,
              )
            }
          />
        ),
      }),
    ),
  ].sort(byAge(order));

  /** The answered lines, each with Undo while its send still waits. */
  const answeredLines = Object.entries(answered).map(([id, a]) => (
    <AnsweredLine
      key={`answered-${id}`}
      text={a.text}
      title={a.title}
      onUndo={waiting.has(id) ? () => unfold(id) : undefined}
    />
  ));

  return {
    items,
    /** Still to answer here. */
    open: items.filter(i => !answered[i.id]),
    isAnswered: (id: string) => !!answered[id],
    answeredLines,
  };
};
