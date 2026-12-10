import React from "react";

import { Button } from "@ally-ui-mono/ui-shared";
import { type GoLiveChecklist, type GoLiveItem, useGetChatbotDocumentsQuery } from "@api";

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
                kind="ghost"
                size="sm"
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
