import React from "react";

import { type GoLiveChecklist, type GoLiveItem, useGetChatbotDocumentsQuery } from "@api";
import { Button } from "@components/v2";

import { WS } from "./copy";

import type { WorkspaceSectionId } from "./sections";

export type StripStepId =
  | "purpose"
  | "people"
  | "knowledge"
  | "answers"
  | "safety"
  | "sessions"
  | "testing"
  | "goLive";

/** A bot built from scratch; a template brings its own steps (phase 4). */
export const DEFAULT_STRIP: readonly StripStepId[] = [
  "purpose",
  "knowledge",
  "answers",
  "safety",
  "testing",
  "goLive",
];

/** Where each step opens, and the go-live items that say whether it is done. */
export const STRIP_STEPS: Record<
  StripStepId,
  { section: WorkspaceSectionId | "test"; target?: string; checklist: GoLiveItem[] }
> = {
  purpose: { section: "answers", checklist: ["purpose"] },
  people: { section: "safety_privacy", checklist: ["audience_age"] },
  knowledge: { section: "knowledge", checklist: ["clinical_approval"] },
  answers: { section: "answers", checklist: [] },
  safety: {
    section: "safety_privacy",
    checklist: ["safety_terms", "pack_checks", "human_contact", "organisation_only"],
  },
  sessions: { section: "conversations", checklist: ["session_consent"] },
  testing: { section: "test", checklist: ["crisis_check"] },
  goLive: { section: "running", target: "goLive", checklist: [] },
};

export type StripState = "done" | "blocks" | "todo" | "live";

/**
 * A step is done when its go-live items are; it blocks going live while one is not. Knowledge is
 * done once there is a source, testing once a language passed its check-ups, and go live once
 * live. Pure; exported for tests.
 */
export const stripState = (
  id: StripStepId,
  facts: { checklist?: GoLiveChecklist | null; sources: number; live: boolean },
): StripState => {
  const items = facts.checklist?.items ?? [];
  const own = items.filter(i => STRIP_STEPS[id].checklist.includes(i.item));
  if (own.some(i => !i.done)) return "blocks";
  switch (id) {
    case "goLive":
      if (facts.live) return "live";
      return facts.checklist && !facts.checklist.ok ? "blocks" : "todo";
    case "knowledge":
      return facts.sources > 0 ? "done" : "todo";
    case "testing":
      return (facts.checklist?.languages ?? []).some(l => l.status === "pass") ? "done" : "todo";
    default:
      return own.length ? "done" : "todo";
  }
};

const MARK: Record<StripState, string> = { done: "✓", live: "✓", blocks: "!", todo: "○" };

/**
 * The progress strip (Good Bots phase 3): the bot's steps across the top, each marked done, next
 * or needed before going live, and a tap jumps to it. It reads what is already known (the go-live
 * checklist, the sources) and asks the copilot nothing.
 */
export const ProgressStrip: React.FC<{
  chatbotId: string;
  live: boolean;
  checklist: GoLiveChecklist | null | undefined;
  steps?: readonly StripStepId[];
  onJump: (id: StripStepId) => void;
}> = ({ chatbotId, live, checklist, steps = DEFAULT_STRIP, onJump }) => {
  const sources = useGetChatbotDocumentsQuery(chatbotId).data?.length ?? 0;
  const states = steps.map(id => stripState(id, { checklist, sources, live }));
  const next = states.findIndex(s => s !== "done" && s !== "live");
  const S = WS.progress;
  return (
    <nav className="ally-ws-strip" aria-label={S.label} data-testid="progress-strip">
      <ol className="ally-ws-strip__list">
        {steps.map((id, i) => {
          const state = states[i];
          const label = S.steps[id];
          const said = i === next ? `${S.state[state]}, ${S.state.next}` : S.state[state];
          return (
            <li key={id} className={`ally-ws-strip__step ally-ws-strip__step--${state}`}>
              <Button
                variant="ghost"
                aria-current={i === next ? "step" : undefined}
                title={S.jump(label)}
                onClick={() => onJump(id)}
                data-testid={`strip-${id}`}
              >
                <span className="ally-ws-strip__mark" aria-hidden="true">
                  {MARK[state]}
                </span>
                <span>{label}</span>
                <span className="sr-only">{`: ${said}`}</span>
              </Button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
};

/**
 * The step the header line names. A step that stops the bot going live comes first; once nothing
 * does, the line says the bot is ready and no longer points at a step that was only optional
 * (it said "Step: Knowledge" on a bot whose every go-live item was in). Pure; exported for tests.
 */
export const lineNext = (
  steps: readonly StripStepId[],
  states: readonly StripState[],
  ready: boolean,
): StripStepId | null => {
  const blocking = states.findIndex(s => s === "blocks");
  if (blocking >= 0) return steps[blocking];
  if (ready) return null;
  const open = states.findIndex(s => s !== "done" && s !== "live");
  return open >= 0 ? steps[open] : null;
};

/**
 * TE1 UI: the progress strip's steps as one compact line for a page header ("Step: Knowledge ·
 * 2 of 6 done"), instead of a second full-width strip. It reads the same facts; pressing it opens
 * the next step, and its tooltip lists every step with its state.
 */
export const ProgressLine: React.FC<{
  chatbotId: string;
  live: boolean;
  checklist: GoLiveChecklist | null | undefined;
  steps?: readonly StripStepId[];
  onJump: (id: StripStepId) => void;
}> = ({ chatbotId, live, checklist, steps = DEFAULT_STRIP, onJump }) => {
  const sources = useGetChatbotDocumentsQuery(chatbotId).data?.length ?? 0;
  const states = steps.map(id => stripState(id, { checklist, sources, live }));
  const S = WS.progress;
  const done = states.filter(s => s === "done" || s === "live").length;
  const next = lineNext(steps, states, Boolean(checklist?.ok));
  const blocks = states.some(s => s === "blocks");
  const text = live ? S.compact.live : next ? S.compact.step(S.steps[next]) : S.compact.ready;
  const details = steps.map((id, i) => `${S.steps[id]}: ${S.state[states[i]]}`).join(", ");
  return (
    <Button
      variant="ghost"
      className="ally-ws-progress"
      title={S.compact.details(details)}
      onClick={() => onJump(next ?? "goLive")}
      data-testid="progress-line"
      data-next={next ?? undefined}
    >
      {blocks && (
        <span className="ally-ws-progress__dot">
          <span className="ally-sr-only">{`${S.state.blocks}: `}</span>
        </span>
      )}
      <span className="ally-ws-progress__step">{text}</span>
      {!live && next && (
        <span className="ally-ws-progress__count">{S.compact.count(done, steps.length)}</span>
      )}
    </Button>
  );
};
