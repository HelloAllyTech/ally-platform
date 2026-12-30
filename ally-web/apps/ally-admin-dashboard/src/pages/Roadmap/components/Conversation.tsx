import React, { useMemo } from "react";

import { motion } from "framer-motion";
import { toast } from "sonner";

import { Skeleton } from "@ally-ui-mono/design-system";
import { ChatMessage } from "@components/builder";
import { en } from "@constants";
import type {
  BuilderBriefResponse,
  BuilderChatMessage,
  BuilderServerMessage,
  RoadmapItemDetail,
  RoadmapPersonRef,
} from "@types";

import { DockedColumn } from "./ComposerDock";
import { useSendRoadmapPlanMessageMutation } from "../../../api/roadmapPlanning";
import { mapServerMessagesToFeed } from "../../../hooks/useBuilderStream";
import { motionTransition, useReducedMotionPreference } from "../../../motion";
import { CodeText } from "../../Opportunity/components/CodeChip";
import { useRoadmapBreakpoint } from "../../Opportunity/hooks/useRoadmapBreakpoint";
import { CommentBox, CommentItem } from "../../Opportunity/session/CommentBox";
import { QuestionCard } from "../../Opportunity/session/QuestionCard";
import { useSessionAnswers } from "../../Opportunity/session/useSessionAnswers";
import { errorMessage, errorStatus } from "../../Opportunity/utils/apiErrors";
import {
  ideaStageWord,
  personLabel,
  shortDate,
  timelineAnchors,
  timelineLabel,
} from "../../Opportunity/utils/copy";
import { PlanComposer } from "../session/PlanComposer";
import { commentAnchors, isPlanPost, planStartFeedIndex } from "../session/sessionFeed";

const noop = () => undefined;

/** The agent's name follows the phase (§4.5): Idea agent → Plan agent → Builder. */
export const agentNameFor = (stage: RoadmapItemDetail["shownStage"]): string => {
  const names = en.roadmapV2.idea.agentNames;
  if (stage === "building" || stage === "shipped") return names.build;
  if (stage === "planning") return names.plan;
  return names.idea;
};

/**
 * The agent's name for one turn. The name follows the turn's own phase, not the idea's current stage,
 * so a Plan agent turn still reads "Plan agent" after the idea is Building: Idea agent before the plan
 * interview starts, Plan agent through it, Builder agent from the first build hand-off on. Without
 * the markers an older session carries, it falls back to the current stage's name.
 */
export const agentNameForTurn = (
  stage: RoadmapItemDetail["shownStage"],
  turn: { index: number; planStart: number; at?: string; buildStartedAt?: string },
): string => {
  const names = en.roadmapV2.idea.agentNames;
  const at = turn.at ? new Date(turn.at).getTime() : NaN;
  const built = turn.buildStartedAt ? new Date(turn.buildStartedAt).getTime() : NaN;
  if (!Number.isNaN(at) && !Number.isNaN(built) && at >= built) return names.build;
  if (turn.planStart >= 0) return turn.index >= turn.planStart ? names.plan : names.idea;
  return agentNameFor(stage);
};

/** A dated phase marker; the divider draws outward from its label (§4.18). */
const PhaseMarker: React.FC<{ label: string }> = ({ label }) => {
  const reduced = useReducedMotionPreference();
  const line = (side: "left" | "right") => (
    <motion.span
      className={`h-px flex-1 bg-border-light ${side === "left" ? "origin-right" : "origin-left"}`}
      initial={reduced ? { opacity: 0 } : { scaleX: 0 }}
      animate={reduced ? { opacity: 1 } : { scaleX: 1 }}
      transition={motionTransition("slow", "productive", reduced)}
      aria-hidden
    />
  );
  return (
    <li
      className="flex items-center gap-3 py-2 text-xs text-typography-secondary"
      role="separator"
      aria-label={label}
    >
      {line("left")}
      <span className="shrink-0">{label}</span>
      {line("right")}
    </li>
  );
};

/** Where the idea started: who, when, how, and the rough idea as its author first wrote it. */
const OriginCard: React.FC<{ origin: NonNullable<RoadmapItemDetail["origin"]> }> = ({ origin }) => {
  const w = en.roadmapV2.idea.timeline;
  const who = origin.startedBy ? personLabel(origin.startedBy) : en.roadmapV2.idea.unknownPerson;
  const how = origin.captureMode === "voice" ? w.byVoice : w.typed;
  return (
    <li className="flex flex-col gap-1 border-b border-border-light pb-3 pt-1">
      <span className="text-xs text-typography-secondary">
        {en.roadmapV2.idea.phaseMarker(w.started(who, how), shortDate(origin.startedAt))}
      </span>
      {origin.roughIdea && (
        <details className="text-sm">
          <summary className="cursor-pointer text-xs font-semibold text-typography-secondary">
            {w.roughIdea}
          </summary>
          <p className="m-0 whitespace-pre-wrap pt-1 text-typography-primary">
            <CodeText text={origin.roughIdea} />
          </p>
        </details>
      )}
    </li>
  );
};

interface ConversationProps {
  item: RoadmapItemDetail;
  /** The session's persisted transcript (GET /builder/sessions/:id). */
  messages?: BuilderServerMessage[];
  isLoading: boolean;
  isError: boolean;
  /** Above the feed, scrolling with it (the shipped card). */
  top?: React.ReactNode;
}

/**
 * The conversation (§4.5): the one session from first word to release, with phase markers, each
 * human turn's name and role, and every agent step in full (the "Show agent work" switch was
 * dropped 2026-12-03: it is always on). Built from Builder's own transcript pieces: the server rows go
 * through `mapServerMessagesToFeed` and agent turns render with `ChatMessage`.
 *
 * P3b (§4.5a): each agent question is a card with its own answer box, answers from several people
 * with "Use this answer" for the settler; comments to people sit in the feed by time, and the
 * comment box with @mentions sits under it (on a phone it's the 💬 sheet instead). Answers and
 * comments arrive in the transcript as `metadata.planPost` rows; they render as those cards, never
 * as the lead's own messages.
 *
 * Laid out like a chat (2026-12-03): the feed scrolls, and the planner's box and the comment box are
 * docked at the bottom and never move. A phone has no room for a dock; its page scrolls as a whole.
 */
export const Conversation: React.FC<ConversationProps> = ({
  item,
  messages,
  isLoading,
  isError,
  top,
}) => {
  const copy = en.roadmapV2.idea;

  const serverMessages = useMemo(
    () => (Array.isArray(messages) ? messages : []).filter(m => !isPlanPost(m)),
    [messages],
  );
  const session = useSessionAnswers(item);
  const [sendPlanMessage, { isLoading: isAnsweringBrief }] = useSendRoadmapPlanMessageMutation();
  const isPhone = useRoadmapBreakpoint() === "phone";
  const feed = useMemo(() => mapServerMessagesToFeed(serverMessages), [serverMessages]);
  // Who wrote each human turn (builder_messages.createdBy) and when, by server row id.
  const meta = useMemo(() => {
    const map = new Map<string, { createdBy?: number; createdAt?: string }>();
    serverMessages.forEach(m => {
      const createdBy = (m as unknown as { createdBy?: unknown }).createdBy;
      map.set(m.id, {
        createdBy: typeof createdBy === "number" ? createdBy : undefined,
        createdAt: m.createdAt,
      });
    });
    return map;
  }, [serverMessages]);

  const people: RoadmapPersonRef[] = Array.isArray(item.people) ? item.people : [];
  const personFor = (id?: number) => (id == null ? undefined : people.find(p => p.id === id));
  // The first build hand-off: from here on the agent's turns are the Builder agent's.
  const buildStartedAt = (Array.isArray(item.timeline) ? item.timeline : []).find(
    entry => entry.kind === "build_sent" || entry.kind === "external_build",
  )?.at;

  // Phase markers: Submitted at the top, then the current stage where its first turn lands.
  const stageSince = item.stageSince ? new Date(item.stageSince).getTime() : NaN;
  const markerIndex = useMemo(() => {
    if (Number.isNaN(stageSince) || item.shownStage === "submitted") return -1;
    return feed.findIndex(message => {
      const at = meta.get(message.id)?.createdAt;
      return at ? new Date(at).getTime() >= stageSince : false;
    });
  }, [feed, meta, stageSince, item.shownStage]);
  const currentMarker = copy.phaseMarker(ideaStageWord(item), shortDate(item.stageSince));
  const submittedMarker = copy.phases.submitted(item.author?.name ?? copy.unknownPerson);

  // The idea's one history (lifecycle 2026-11-18): each milestone is a dated marker placed by
  // time among the messages. An older server sends no timeline; the old markers stand in.
  const hasTimeline = Array.isArray(item.timeline);
  const milestones = useMemo(
    () => timelineAnchors(item.timeline, feed, id => meta.get(id)?.createdAt),
    [item.timeline, feed, meta],
  );
  const milestoneMarkers = (key: string | null) =>
    (milestones.get(key) ?? []).map((entry, i) => {
      const label = timelineLabel(entry);
      return label ? (
        <PhaseMarker
          key={`${entry.kind}-${entry.at}-${i}`}
          label={copy.phaseMarker(label, shortDate(entry.at))}
        />
      ) : null;
    });

  const anchors = useMemo(
    () => commentAnchors(feed, meta, session.comments),
    [feed, meta, session.comments],
  );
  const planStart = useMemo(() => planStartFeedIndex(feed, serverMessages), [feed, serverMessages]);
  const latestQuestionId = useMemo(() => {
    for (let i = feed.length - 1; i >= 0; i -= 1) if (feed[i].question) return feed[i].question!.id;
    return undefined;
  }, [feed]);

  // The plan agent's situation brief is answered here, to the plan agent (the same door as the
  // planner's box), by whoever works the plan. Anyone else reads it locked.
  const canAnswerBrief = Boolean(item.can?.workPlan && item.sessionId) && !isAnsweringBrief;
  const answerBrief = async (response: BuilderBriefResponse, summary: string) => {
    if (!item.sessionId) return;
    try {
      await sendPlanMessage({
        code: item.code,
        sessionId: item.sessionId,
        text: summary,
        briefResponse: response,
      }).unwrap();
    } catch (error) {
      const plan = en.roadmapV2.planGate;
      toast.error(
        errorStatus(error) === 409 ? plan.busy : (errorMessage(error) ?? plan.sendFailed),
      );
    }
  };

  // The same human is the same name all the way down: a turn whose writer isn't in `people` is still
  // the author or the builder when the id says so, and a turn with no writer in the idea interview is
  // the author's own words, never "Someone".
  const speakerFor = (id: number | undefined, index: number): RoadmapPersonRef | undefined => {
    const known = personFor(id);
    if (known) return known;
    if (id != null) {
      if (item.author?.id === id) return item.author;
      if (item.lead?.id === id) return item.lead;
      return undefined;
    }
    return planStart < 0 || index < planStart ? item.author : undefined;
  };

  const renderMessage = (message: BuilderChatMessage, index: number) => {
    const agentName = agentNameForTurn(item.shownStage, {
      index,
      planStart,
      at: meta.get(message.id)?.createdAt,
      buildStartedAt,
    });
    if (message.role === "user") {
      const person = speakerFor(meta.get(message.id)?.createdBy, index);
      return (
        <li key={message.id} className="flex flex-col gap-0.5 py-2">
          <span className="text-xs font-semibold text-typography-primary">
            {person ? personLabel(person) : copy.unknownPerson}
          </span>
          <p className="m-0 whitespace-pre-wrap text-sm text-typography-primary">
            <CodeText text={message.content ?? ""} />
          </p>
        </li>
      );
    }
    if (message.question) {
      return (
        <QuestionCard
          key={message.id}
          question={message.question}
          legacyAnswer={message.answeredWith}
          item={item}
          session={session}
          agentName={agentName}
          latest={message.question.id === latestQuestionId}
        />
      );
    }
    return (
      <li key={message.id} className="py-1.5">
        <div className="flex flex-col gap-1">
          <span className="text-xs font-semibold text-typography-secondary">{agentName}</span>
          <ChatMessage
            message={message}
            index={index}
            onAnswer={noop}
            onAnswerBrief={(response, summary) => void answerBrief(response, summary)}
            disabled
            briefDisabled={!canAnswerBrief}
          />
        </div>
      </li>
    );
  };

  const feedBlock = (
    <>
      <div className="flex items-center justify-between gap-2 pb-2">
        <h2 className="text-sm font-semibold text-typography-primary">{copy.conversation}</h2>
      </div>

      <ol className="m-0 list-none p-0" aria-live="polite">
        {item.origin && <OriginCard origin={item.origin} />}
        {!hasTimeline && (
          <PhaseMarker
            label={copy.phaseMarker(
              submittedMarker,
              shortDate(
                item.stageSince && item.shownStage === "submitted" ? item.stageSince : undefined,
              ),
            )}
          />
        )}
        {isLoading && (
          <li className="py-2" aria-busy="true">
            <Skeleton lines={4} />
          </li>
        )}
        {isError && (
          <li className="py-2 text-sm text-typography-secondary">{copy.conversationLoadError}</li>
        )}
        {!isLoading && !isError && !item.sessionId && (
          <li className="py-2 text-sm text-typography-secondary">{copy.noSession}</li>
        )}
        {!isLoading && !isError && item.sessionId && feed.length === 0 && (
          <li className="py-2 text-sm text-typography-secondary">{copy.noConversation}</li>
        )}
        {feed.map((message, index) => (
          <React.Fragment key={message.id}>
            {hasTimeline && milestoneMarkers(message.id)}
            {index === planStart && <PhaseMarker label={en.roadmapV2.session.phasePlan} />}
            {!hasTimeline && index === markerIndex && <PhaseMarker label={currentMarker} />}
            {(anchors.get(message.id) ?? []).map(post => (
              <CommentItem key={post.id} post={post} />
            ))}
            {renderMessage(message, index)}
          </React.Fragment>
        ))}
        {(anchors.get(null) ?? []).map(post => (
          <CommentItem key={post.id} post={post} />
        ))}
        {hasTimeline && !isLoading && milestoneMarkers(null)}
        {!hasTimeline && markerIndex === -1 && item.shownStage !== "submitted" && !isLoading && (
          <PhaseMarker label={currentMarker} />
        )}
      </ol>
    </>
  );

  // A phone has no room for a dock: its page scrolls as a whole and the planner's box follows the feed.
  if (isPhone) {
    return (
      <section aria-label={copy.conversation} className="flex min-h-0 flex-col">
        {top}
        {feedBlock}
        <div className="pt-3 empty:hidden">
          <PlanComposer item={item} messages={messages} />
        </div>
      </section>
    );
  }

  return (
    <section aria-label={copy.conversation} className="flex min-h-0 flex-1 flex-col">
      <DockedColumn
        className="px-4 py-3"
        // Both boxes render nothing for someone who can't use them; an empty dock is not drawn.
        dock={
          <>
            <PlanComposer item={item} messages={messages} />
            <CommentBox item={item} session={session} />
          </>
        }
        dockClassName="flex flex-col gap-3 empty:hidden"
      >
        {top}
        {feedBlock}
      </DockedColumn>
    </section>
  );
};
