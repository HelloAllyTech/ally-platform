import React from "react";

import { Link } from "react-router-dom";
import { toast } from "sonner";

import { Button, Tag } from "@ally-ui-mono/design-system";
import { hubErrorMessage } from "@api/productHub";
import { useMoreHubPrdsMutation } from "@api/productHubOwnerDecisions";
import type { HubShelf, HubShelfItem } from "@api/productHubShelf";

import { shortDate } from "../copy";
import { hubPath } from "../hubRoutes";
import { ChangeCard } from "./ChangeCard";
import { checkLabel, effortLabel, shelfCopy as c } from "./copy";
import { betSentence, dayLabel, goalOf, plainReason, withUnit } from "./prdWords";

type AgentItem = Extract<HubShelfItem, { kind: "agent" }>;
type WithBet = Pick<AgentItem, "bet" | "metric" | "effort" | "check">;

type PrdItem = Exclude<HubShelfItem, { kind: "change" }>;

/** A person's PRD from before there was a metric has no bet. */
const betOf = ({ bet, metric, effort, check }: PrdItem): WithBet | null =>
  bet && metric && effort && check ? { bet, metric, effort, check } : null;

const Fact: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="flex flex-col gap-0.5">
    <dt className="text-xs text-typography-700">{label}</dt>
    <dd className="m-0 break-words text-sm text-typography-900">{children}</dd>
  </div>
);

const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const goalMove = ({ bet, metric }: WithBet) => {
  const g = goalOf(bet, metric);
  return g.from === null || g.to === null
    ? `${sentence(g.name)}: not measured yet, should go ${g.direction} by ${dayLabel(bet.by)}`
    : `${sentence(g.name)}: ${withUnit(g.from, g.unit)} → ${withUnit(g.to, g.unit)} by ${dayLabel(bet.by)}`;
};

const action =
  "inline-flex min-h-10 items-center border border-solid px-4 text-sm no-underline max-md:min-h-11";

/** One PRD on the shelf. It is decided on its page, once read, so the card only opens it. */
const ShelfCard: React.FC<{ item: PrdItem; canDecide: boolean }> = ({ item, canDecide }) => {
  const agent = item.kind === "agent";
  const b = betOf(item);
  // A person's PRD opens only for its author and the product owners (ally-be decides that).
  const to = agent
    ? hubPath.generatedDraft(item.draftId)
    : canDecide
      ? hubPath.ownerDecision(item.decisionId)
      : null;
  return (
    <li
      data-testid="hub-shelf-card"
      className="flex min-w-0 flex-col gap-4 border border-solid border-border-medium bg-white p-4 sm:p-5"
    >
      <div className="flex flex-col items-start gap-2">
        {agent && item.sentBackWith && <Tag tone="accent">{c.back}</Tag>}
        {!agent && <Tag tone="success">{c.fromPerson(item.from)}</Tag>}
        <h3 className="m-0 break-words text-lg font-semibold leading-snug text-typography-900">
          {item.title}
        </h3>
      </div>
      <p className="m-0 break-words text-base leading-relaxed text-typography-900">
        {b ? betSentence(b.bet, b.metric, true) : item.summary}
      </p>
      <dl className="m-0 mt-auto flex flex-col gap-3 border-0 border-t border-solid border-border-light pt-4">
        {b && (
          <>
            <Fact label={b.bet.result ? c.result : c.metric}>{goalMove(b)}</Fact>
            {b.bet.result && <Fact label={c.helps}>{b.metric.name}</Fact>}
            <div className="grid grid-cols-2 gap-3">
              <Fact label={c.effort}>{effortLabel[b.effort]}</Fact>
              <Fact label={c.check}>{checkLabel[b.check]}</Fact>
            </div>
          </>
        )}
        {agent && item.doubt && (
          <Fact label={c.doubt}>
            <span className="line-clamp-3">{item.doubt}</span>
          </Fact>
        )}
        {agent && !!item.openQuestions && (
          <Fact label={c.questions}>{c.questionsOpen(item.openQuestions)}</Fact>
        )}
        <Fact label={c.waiting}>{c.since(shortDate(item.since) ?? "")}</Fact>
      </dl>
      {to ? (
        <div>
          <Link
            to={to}
            aria-label={`${canDecide ? c.decide : c.read}: ${item.title}`}
            className={`${action} ${
              canDecide
                ? "border-transparent bg-primary-500 text-white hover:bg-primary-600"
                : "border-border-medium bg-white text-typography-900 hover:bg-gray-50"
            }`}
          >
            {canDecide ? c.decide : c.read}
          </Link>
        </div>
      ) : (
        <p className="m-0 text-sm text-typography-700">{c.personReader}</p>
      )}
    </li>
  );
};

/** The PRDs that were sent back and are not on the shelf: failed, or waiting for an answer. */
const SentBack: React.FC<{
  items: HubShelf["fellOut"];
  words: { title: string; about: string };
  testId: string;
}> = ({ items, words, testId }) => (
  <section
    aria-label={words.title}
    data-testid={testId}
    className="flex flex-col border border-solid border-border-light bg-white px-4 py-4 sm:px-5"
  >
    <h3 className="m-0 text-base font-semibold text-typography-900">{words.title}</h3>
    <p className="m-0 pt-1 text-sm text-typography-700">{words.about}</p>
    <ul className="m-0 flex list-none flex-col p-0">
      {items.map(x => (
        <li
          key={x.id}
          className="mt-3 flex flex-col gap-2 border-0 border-t border-solid border-border-light pt-3"
        >
          <span className="text-sm font-semibold text-typography-900">{x.title}</span>
          <dl className="m-0 flex flex-col gap-2">
            {!x.waiting && (
              <Fact label={c.fellOut.why}>{plainReason(x.reason) ?? c.fellOut.unknown}</Fact>
            )}
            <Fact label={c.fellOut.comment}>{x.comment}</Fact>
          </dl>
        </li>
      ))}
    </ul>
  </section>
);

/** Nothing more can be written in these states, and the line beside it says why. */
const CANT_WRITE = ["off", "day_done", "budget_spent"];

const MorePrds: React.FC = () => {
  const [more, asking] = useMoreHubPrdsMutation();
  const ask = async () => {
    try {
      await more().unwrap();
      toast.success(c.moreAsked);
    } catch (e) {
      toast.error(hubErrorMessage(e, c.moreFailed));
    }
  };
  return (
    <Button variant="secondary" loading={asking.isLoading} onClick={() => void ask()}>
      {c.more}
    </Button>
  );
};

/** Two numbers, side by side and never blended: many yeses can hide PRDs that moved nothing. */
const ShelfRecord: React.FC<{ record: NonNullable<HubShelf["record"]> }> = ({ record: r }) => (
  <dl
    aria-label={c.record.label}
    data-testid="hub-shelf-record"
    className="m-0 grid grid-cols-2 gap-3 border border-solid border-border-light bg-white px-4 py-4 sm:px-5"
  >
    <Fact label={c.record.approved}>{c.record.of(r.approved, r.decided)}</Fact>
    <Fact label={c.record.paidOff}>
      {r.judged ? c.record.of(r.paidOff, r.judged) : c.record.none}
      {r.cantTell > 0 && (
        <span className="block text-xs text-typography-700">{c.record.cantTell(r.cantTell)}</span>
      )}
    </Fact>
  </dl>
);

const Items: React.FC<{ items: HubShelfItem[]; canDecide: boolean }> = ({ items, canDecide }) => (
  <ul className="m-0 grid list-none grid-cols-1 gap-4 p-0 sm:grid-cols-[repeat(auto-fit,minmax(260px,1fr))]">
    {items.map(item =>
      item.kind === "change" ? (
        <ChangeCard key={item.decisionId} item={item} canDecide={canDecide} />
      ) : (
        <ShelfCard key={item.decisionId} item={item} canDecide={canDecide} />
      ),
    )}
  </ul>
);

const needsWork = (x: HubShelfItem) => x.kind === "agent" && x.ready === false;

/**
 * 12-30 (owner): the PRDs waiting for a decision, up to ten, and more on request, under
 * Decisions › PRDs: the ready ones, then those with a doubt or an open question. Everyone in the Hub sees it; a product owner decides. Under it, one line on what
 * happens next, and the PRDs that were sent back and are not here again yet.
 */
export const Shelf: React.FC<{ shelf: HubShelf; action?: React.ReactNode }> = ({
  shelf,
  action,
}) => {
  const asked = shelf.fellOut.filter(x => x.waiting);
  const failed = shelf.fellOut.filter(x => !x.waiting);
  const weak = shelf.items.filter(needsWork);
  const ready = shelf.items.filter(x => !needsWork(x));
  return (
    <section
      aria-labelledby="hub-shelf-title"
      data-testid="hub-shelf"
      className="mx-auto flex w-full max-w-[1240px] flex-col gap-4 px-4 pt-4 md:px-6 md:pt-5"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2
            id="hub-shelf-title"
            className="m-0 font-serif text-xl font-normal text-typography-900"
          >
            {c.title}
          </h2>
          <p className="m-0 text-sm text-typography-700">{c.about(shelf.places)}</p>
        </div>
        {action}
      </div>
      {shelf.items.length ? (
        <>
          {ready.length > 0 && <Items items={ready} canDecide={shelf.canDecide} />}
          {weak.length > 0 && (
            <section
              aria-label={c.needsWork.title}
              data-testid="hub-shelf-needs-work"
              className="flex flex-col gap-4 pt-2"
            >
              <div className="flex flex-col gap-1">
                <h3 className="m-0 text-base font-semibold text-typography-900">
                  {c.needsWork.title}
                </h3>
                <p className="m-0 text-sm text-typography-700">{c.needsWork.about}</p>
              </div>
              <Items items={weak} canDecide={shelf.canDecide} />
            </section>
          )}
        </>
      ) : (
        <p className="m-0 border border-solid border-border-light bg-white px-4 py-5 text-base text-typography-900">
          {c.empty}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-3">
        {shelf.next && (
          <p role="status" data-testid="hub-shelf-next" className="m-0 text-sm text-typography-700">
            {c.next[shelf.next]}
          </p>
        )}
        {shelf.canDecide && shelf.next && !CANT_WRITE.includes(shelf.next) && <MorePrds />}
      </div>
      {!!shelf.record?.decided && <ShelfRecord record={shelf.record} />}
      {asked.length > 0 && (
        <SentBack items={asked} words={c.sentBackWaiting} testId="hub-shelf-sent-back-waiting" />
      )}
      {failed.length > 0 && (
        <SentBack items={failed} words={c.fellOut} testId="hub-shelf-fell-out" />
      )}
    </section>
  );
};
