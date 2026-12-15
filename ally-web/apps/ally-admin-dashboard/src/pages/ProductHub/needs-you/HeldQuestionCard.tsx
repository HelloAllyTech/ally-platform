import React, { useState } from "react";

import { Link } from "react-router-dom";
import { toast } from "sonner";

import { hubErrorMessage } from "@api/productHub";
import {
  type HubNeedsYouItem,
  useNotSureHeldQuestionMutation,
  useSendBackHubQuestionMutation,
} from "@api/productHubNeedsYou";

import {
  DecisionCard,
  type DecisionDraft,
  type DecisionOption,
  draftAnswer,
  draftSummary,
} from "../components/DecisionCard";
import { decisionCardCopy as dc, needsYouCopy as c } from "../copy";
import { hubPath } from "../hubRoutes";
import { needsCardId } from "./needsModel";
import { PassPanel } from "./PassPanels";

const waited = (iso: string | null) => c.ago(iso).replace(/ ago$/, "");

/** Who it came from, as the context line says it. */
const fromLine = (item: HubNeedsYouItem) => {
  const passer = item.from.name ?? c.someone;
  const chain = item.chain.filter(Boolean);
  if (item.sentBack) return dc.held.sentBackBy(passer);
  if (chain.length > 2) return dc.held.chain(chain.join(" → "));
  return dc.held.passedBy(passer);
};

/**
 * A question passed or sent back to me, as the shared card in Needs you (board B): who passed it
 * and their note, the options as asked, "Something else, or correct it", then Confirm, Pass on…,
 * Send back to … (the box is the reason) and Not sure (the box is the note). Confirm hands the
 * answer to `onAnswer`, which holds it a moment for Undo.
 */
export const HeldQuestionCard: React.FC<{
  item: HubNeedsYouItem;
  highlight?: boolean;
  onAnswer: (summary: string, answer: string) => void;
}> = ({ item, highlight, onAnswer }) => {
  const [passing, setPassing] = useState(false);
  const [draft, setDraft] = useState<DecisionDraft>({ picked: [], own: "" });
  const [notSure, ns] = useNotSureHeldQuestionMutation();
  const [sendBack, sb] = useSendBackHubQuestionMutation();
  const fail = (e: unknown) => toast.error(hubErrorMessage(e, c.failed));
  const passer = item.from.name ?? c.someone;
  const owner = item.owner.name ?? c.theIdeasOwner;
  const options: DecisionOption[] = item.question.options.map(o => ({
    key: o.label,
    label: o.label,
    description: o.consequence ?? null,
  }));
  const backTo = item.sendBackTo ? (item.sendBackTo.name ?? passer) : null;

  return (
    <DecisionCard
      kind="question"
      compact
      id={needsCardId(item.id)}
      testId="product-hub-held-question"
      highlight={highlight}
      context={
        <>
          {fromLine(item)} ·{" "}
          {/* 12-14: the idea it is about, for context, without leaving the question unanswered. */}
          <Link
            to={hubPath.idea(item.ideaId)}
            data-testid="held-question-idea"
            title={c.seeIdea}
            className="text-typography-900 underline decoration-gray-300 underline-offset-[3px] hover:decoration-current"
          >
            {item.ideaTitle}
          </Link>
          {item.piece ? ` · ${item.piece.name}` : ""}
        </>
      }
      age={waited(item.heldSince) || null}
      question={item.question.text}
      quote={item.from.note ? dc.quoteFrom(dc.firstName(passer), item.from.note) : null}
      hint={
        <>
          {item.question.why}
          {item.question.researchNote ? (
            <span className="block">{dc.held.found(item.question.researchNote)}</span>
          ) : null}
          <span className="block">{dc.held.whyYou(item.whyYou)}</span>
        </>
      }
      options={options}
      draft={draft}
      onDraft={setDraft}
      box={options.length ? dc.somethingElse : dc.freePlaceholder}
      boxMultiline={!options.length}
      busy={ns.isLoading || sb.isLoading}
      after={
        <>
          {passing && (
            <PassPanel questionId={item.id} passingOn onCancel={() => setPassing(false)} />
          )}
          <p className="m-0 text-xs text-typography-700">{dc.held.willSee(owner, item.credit)}</p>
        </>
      }
      primary={{
        label: dc.confirm,
        onConfirm: d => onAnswer(draftSummary(options, d), draftAnswer(options, d)),
      }}
      moves={[
        item.canPassOn &&
          !passing && { label: dc.passOn, tone: "link", onSelect: () => setPassing(true) },
        backTo && {
          label: dc.sendBack(backTo),
          onSelect: () =>
            void sendBack({ questionId: item.id, reason: draft.own.trim() || undefined })
              .unwrap()
              .then(() => toast.success(dc.held.sentBackNamed(backTo)))
              .catch(fail),
        },
        {
          label: dc.notSure,
          onSelect: () =>
            void notSure({ questionId: item.id, note: draft.own.trim() || undefined })
              .unwrap()
              .then(() => toast.success(c.notSureSent(passer)))
              .catch(fail),
        },
      ]}
    />
  );
};
