import React from "react";

import { Link } from "react-router-dom";

import type { HubNeedsYou, HubNeedsYouItem } from "@api/productHubNeedsYou";

import { ComingSoonTag } from "../ComingSoon";
import { BetDecisions } from "./BetDecisions";
import { needsYouCopy as c } from "../copy";
import { hubPath } from "../hubRoutes";
import { initialsOf } from "../useHubSignedIn";
import {
  NEEDS_DECISION_PARAM,
  NEEDS_QUESTION_PARAM,
  decisionCode,
  decisionTitle,
  isDecision,
} from "./NeedsQueue";

const age = (iso: string | null) => c.ago(iso).replace(" ago", "");

const card =
  "flex items-start gap-4 border-0 border-t border-solid border-border-light p-4 text-typography-900 no-underline first:border-t-0 hover:bg-[#f4f4f4]";
const greyChip =
  "whitespace-nowrap border border-solid border-[#c6c6c6] bg-[#f4f4f4] px-2 py-px text-xs text-typography-700";
const blueChip = "whitespace-nowrap bg-[#edf5ff] px-2 py-0.5 text-xs text-[#0043ce]";
const ageText = "whitespace-nowrap text-[13px] text-typography-700";

const Avatar: React.FC<{ name: string | null; tone: string; children?: React.ReactNode }> = ({
  name,
  tone,
  children,
}) => (
  <span
    aria-hidden
    className={`flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${tone}`}
  >
    {children ?? initialsOf(name ?? "?")}
  </span>
);

const QuestionCard: React.FC<{ item: HubNeedsYouItem; first: boolean }> = ({ item, first }) => {
  const passer = item.from.name ?? c.someone;
  const chain = item.chain.filter(Boolean);
  const who = item.sentBack
    ? c.overview.sentBackBy(passer)
    : chain.length > 2
      ? `${chain.join(" → ")} → ${c.overview.you}`
      : c.overview.passedBy(passer);
  const edge = item.sentBack ? "#9f1853" : chain.length > 2 ? "#b28600" : "#8a3ffc";
  return (
    <Link
      to={`${hubPath.needsYou()}?${NEEDS_QUESTION_PARAM}=${encodeURIComponent(item.id)}`}
      className={`${card} ${first ? "shadow-[inset_3px_0_0_#0f62fe]" : ""}`}
    >
      <Avatar
        name={item.from.name}
        tone={item.sentBack ? "bg-[#9f1853] text-white" : "bg-[#8a3ffc] text-white"}
      />
      <span className="flex min-w-0 flex-1 flex-col gap-1.5">
        <span className="truncate text-[13px] text-typography-700">
          <strong className="font-medium text-typography-900">{who}</strong> · {item.ideaTitle}
        </span>
        <span className="text-[16px] font-medium leading-6">{item.question.text}</span>
        {item.from.note && (
          <span
            className="truncate border-0 border-l-[3px] border-solid bg-[#f4f4f4] px-3 py-2 text-[14px] text-[#393939]"
            style={{ borderColor: edge }}
          >
            "{item.from.note}"
          </span>
        )}
        <span className="flex gap-1.5 overflow-hidden whitespace-nowrap">
          {item.sentBack ? (
            <span className="whitespace-nowrap bg-[#fcf4d6] px-2 py-0.5 text-xs text-[#684e00]">
              {c.overview.answerOrPass}
            </span>
          ) : (
            item.piece && (
              <span className={blueChip}>
                {item.piece.name} · {item.piece.met} of {item.piece.total}
              </span>
            )
          )}
          {item.checks.length > 0 && !item.sentBack && (
            <span className={greyChip}>
              {c.overview.settles(item.checks.map(k => k.label).join(", "))}
            </span>
          )}
          {item.passes > 1 && (
            <span className={greyChip}>{c.overview.passedTimes(item.passes)}</span>
          )}
        </span>
      </span>
      <span className={ageText}>{age(item.heldSince)}</span>
    </Link>
  );
};

const Section: React.FC<{ title: React.ReactNode; children: React.ReactNode }> = ({
  title,
  children,
}) => (
  <section>
    <h2 className="m-0 mb-2 text-[14px] font-semibold text-typography-700">{title}</h2>
    <div className="flex flex-col border border-solid border-border-light bg-white">{children}</div>
  </section>
);

/**
 * Needs you with nothing open (canvas: NeedsYouPriya): everything waiting on me, newest first,
 * grouped as the board groups it: questions passed to me, sent back to me, interviews for my
 * expertise (not built yet: shown, marked Coming soon), decisions that are mine, then what moved.
 */
export const NeedsOverview: React.FC<{ data: HubNeedsYou }> = ({ data }) => {
  const passed = data.items.filter(i => !i.sentBack);
  const back = data.items.filter(i => i.sentBack);
  const decisions = data.updates.filter(isDecision);
  const updates = data.updates.filter(u => !isDecision(u));
  const bets = data.betDecisions ?? [];
  const waiting = data.items.length + decisions.length + bets.length;

  return (
    <div data-testid="needs-overview" className="flex max-w-[1240px] flex-col gap-7">
      <div className="flex flex-wrap items-baseline justify-between gap-4">
        <h1 className="m-0 text-[20px] font-medium leading-7 text-typography-900">{c.title}</h1>
        <span className="text-[14px] text-typography-700">
          {waiting ? c.overview.waiting(waiting) : c.allClearWhat}
        </span>
      </div>
      {passed.length > 0 && (
        <Section title={c.overview.passedToYou}>
          {passed.map((i, n) => (
            <QuestionCard key={i.id} item={i} first={n === 0} />
          ))}
        </Section>
      )}
      {back.length > 0 && (
        <Section title={c.overview.sentBackToYou}>
          {back.map(i => (
            <QuestionCard key={i.id} item={i} first={false} />
          ))}
        </Section>
      )}
      {bets.length > 0 && (
        <Section title={c.bet.title}>
          <BetDecisions decisions={bets} />
        </Section>
      )}
      {decisions.length > 0 && (
        <Section title={c.overview.decisions}>
          {decisions.map(u => {
            const code = decisionCode(u);
            return (
              <Link
                key={u.id}
                to={`${hubPath.needsYou()}?${NEEDS_DECISION_PARAM}=${encodeURIComponent(u.id)}`}
                className={card}
              >
                <Avatar name={null} tone="bg-[#defbe6] text-[#0e6027]">
                  ✓
                </Avatar>
                <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <span className="truncate text-[13px] text-typography-700">
                    {[c.overview.locked, decisionTitle(u)].filter(Boolean).join(" · ")}
                  </span>
                  <span className="text-[16px] font-medium leading-6">
                    {code ? c.decision.title(code) : u.text}
                  </span>
                </span>
                <span className={ageText}>{age(u.createdAt)}</span>
              </Link>
            );
          })}
        </Section>
      )}
      <Section
        title={
          <>
            {c.overview.interviews} <ComingSoonTag className="ml-1" />
          </>
        }
      >
        <div
          aria-disabled
          data-testid="needs-interviews-coming-soon"
          className="flex items-center gap-4 p-4 text-typography-700"
        >
          <Avatar name={null} tone="bg-[#e0e0e0] text-typography-900">
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              aria-hidden
            >
              <path d="M21 12a8 8 0 0 1-11.6 7.1L4 21l1.9-5.4A8 8 0 1 1 21 12z" />
            </svg>
          </Avatar>
          <span className="min-w-0 flex-1 truncate text-[15px]">{c.overview.interviewsWhat}</span>
        </div>
      </Section>
      <Section title={c.updates}>
        {updates.length === 0 ? (
          <p className="m-0 px-4 py-3.5 text-[14px] text-typography-700">{c.noUpdates}</p>
        ) : (
          updates.map(u => {
            const body = (
              <>
                <span
                  aria-hidden
                  className={`size-2 shrink-0 rounded-full ${u.unread ? "bg-primary-500" : "bg-[#c6c6c6]"}`}
                />
                <span
                  className={`min-w-0 flex-1 truncate text-[14px] ${
                    u.unread ? "font-medium text-typography-900" : "text-typography-700"
                  }`}
                >
                  {u.text}
                </span>
                <span className={ageText}>{age(u.createdAt)}</span>
              </>
            );
            const row =
              "flex items-center gap-4 border-0 border-t border-solid border-border-light px-4 py-3.5 text-typography-900 no-underline first:border-t-0";
            const to = u.opportunityCode
              ? hubPath.opportunity(u.opportunityCode)
              : u.ideaId
                ? hubPath.idea(u.ideaId)
                : null;
            return to ? (
              <Link key={u.id} to={to} className={`${row} hover:bg-[#f4f4f4]`}>
                {body}
              </Link>
            ) : (
              <div key={u.id} className={row}>
                {body}
              </div>
            );
          })
        )}
      </Section>
    </div>
  );
};
