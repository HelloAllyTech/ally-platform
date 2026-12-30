import React, { useMemo } from "react";

import { Accordion, Button, Skeleton } from "@ally-ui-mono/design-system";
import { useGetBuilderSessionQuery, useGetRoadmapItemQuery } from "@api";
import { ChatMessage, PrdDocPanel } from "@components/builder";
import { ErrorBoundary } from "@components/error-boundary";
import { en } from "@constants";
import type { BuilderServerMessage, RoadmapItemDetail } from "@types";

import { useGetRoadmapSessionAnswersQuery } from "../../../api/roadmapV2Flow";
import { mapServerMessagesToFeed } from "../../../hooks/useBuilderStream";
import { displayCode } from "../access/ideaCode";
import { CodeText } from "../components/CodeChip";
import { CommentItem } from "../session/CommentBox";
import { shortDate } from "../utils/copy";

const noop = () => undefined;
const noopSave = async () => undefined;

const Field: React.FC<{ label: string; text: string | null | undefined }> = ({ label, text }) =>
  text ? (
    <div className="flex flex-col gap-1">
      <h2 className="m-0 text-sm font-semibold text-typography-secondary">{label}</h2>
      <p className="m-0 whitespace-pre-wrap break-words text-base text-typography-primary">
        <CodeText text={text} />
      </p>
    </div>
  ) : null;

/** Answers and comments live in the transcript too; comments are listed on their own below it. */
const isPost = (message: BuilderServerMessage): boolean =>
  !!(message.metadata as { planPost?: unknown } | null | undefined)?.planPost;

/** The plan, its conversation and its comments, for an idea that got as far as having them. */
const OldPlan: React.FC<{ item: RoadmapItemDetail; sessionId: string }> = ({ item, sessionId }) => {
  const copy = en.roadmapV2Closed.oldIdea;
  const { data: session, isLoading, isError } = useGetBuilderSessionQuery(sessionId);
  const { data: posts } = useGetRoadmapSessionAnswersQuery(sessionId);
  const messages = session?.messages;
  const feed = useMemo(
    () => mapServerMessagesToFeed((messages ?? []).filter(m => !isPost(m))),
    [messages],
  );
  const comments = posts?.comments ?? [];
  const nameOf = useMemo(() => {
    const names = new Map((item.people ?? []).map(p => [p.id, p.name]));
    if (item.author) names.set(item.author.id, item.author.name);
    const writers = new Map(
      (messages ?? []).map(m => [m.id, (m as { createdBy?: number | null }).createdBy]),
    );
    return (feedId: string) => {
      const by = writers.get(feedId);
      return (by != null && names.get(by)) || copy.person;
    };
  }, [item, messages, copy.person]);

  if (isLoading) return <Skeleton lines={4} />;
  if (isError || !session)
    return <p className="m-0 text-sm text-typography-secondary">{copy.planFailed}</p>;

  const items = [
    ...(session.prd && session.readiness
      ? [
          {
            value: "plan",
            title: copy.plan,
            content: (
              <ErrorBoundary variant="panel">
                <PrdDocPanel
                  prd={session.prd}
                  readiness={session.readiness}
                  versionNumber={session.prdVersionNumber}
                  editable={false}
                  lockedReason=""
                  onSaveSection={noopSave}
                  sessionTitle={item.title}
                  repos={session.repos ?? []}
                  createdByName={session.createdByName}
                />
              </ErrorBoundary>
            ),
          },
        ]
      : []),
    ...(feed.length
      ? [
          {
            value: "conversation",
            title: copy.conversation,
            content: (
              <ol className="m-0 flex list-none flex-col gap-3 p-0">
                {feed.map((message, index) => (
                  <li key={message.id} className="flex flex-col gap-1">
                    <span className="text-xs font-semibold text-typography-secondary">
                      {message.role === "user" ? nameOf(message.id) : copy.agent}
                    </span>
                    {message.role === "user" ? (
                      <p className="m-0 whitespace-pre-wrap text-sm text-typography-primary">
                        <CodeText text={message.content ?? ""} />
                      </p>
                    ) : (
                      <ChatMessage
                        message={message}
                        index={index}
                        onAnswer={noop}
                        disabled
                        briefDisabled
                      />
                    )}
                  </li>
                ))}
              </ol>
            ),
          },
        ]
      : []),
    ...(comments.length
      ? [
          {
            value: "comments",
            title: copy.comments(comments.length),
            content: (
              <ul className="m-0 flex list-none flex-col gap-2 p-0">
                {comments.map(post => (
                  <CommentItem key={post.id} post={post} />
                ))}
              </ul>
            ),
          },
        ]
      : []),
  ];
  return items.length ? <Accordion items={items} /> : null;
};

/**
 * `/roadmap/i/:code` for an old idea that has no Opportunity in the Hub (it stayed behind when the
 * old Roadmap closed, 2026-12-30): what it said, read-only, so a note's "open old one" link and old
 * messages still lead somewhere. Nothing here changes anything.
 */
export const OldIdeaPage: React.FC<{ code: string }> = ({ code }) => {
  const copy = en.roadmapV2Closed.oldIdea;
  const { data: item, isLoading, isError, error, refetch } = useGetRoadmapItemQuery(code);

  if (isLoading)
    return (
      <div className="p-6" aria-busy="true">
        <Skeleton lines={6} />
      </div>
    );
  if (isError || !item) {
    const missing = (error as { status?: unknown } | undefined)?.status === 404;
    return (
      <div className="flex flex-col items-start gap-3 p-6" role="alert">
        <p className="m-0 max-w-prose text-base text-typography-primary">
          {missing ? copy.missing(displayCode(code)) : copy.failed}
        </p>
        {!missing && (
          <Button variant="secondary" size="sm" onClick={() => refetch()}>
            {copy.retry}
          </Button>
        )}
      </div>
    );
  }
  const summary = item.summary ?? {};
  return (
    <main className="h-full overflow-y-auto bg-white px-4 py-6 md:px-6" data-testid="old-idea-page">
      <article className="mx-auto flex w-full max-w-3xl flex-col gap-5">
        <header className="flex flex-col gap-1">
          <p className="m-0 text-sm text-typography-secondary">
            {copy.from(
              displayCode(item.code),
              item.author?.name ?? null,
              shortDate(item.createdAt),
            )}
          </p>
          <h1 className="m-0 break-words text-xl font-semibold text-typography-primary">
            {item.title}
          </h1>
          <p className="m-0 text-sm text-typography-secondary">{copy.readOnly}</p>
        </header>
        <Field label={copy.problem} text={summary.problem} />
        <Field label={copy.who} text={summary.who} />
        <Field label={copy.outcome} text={summary.outcome} />
        <Field label={copy.declined} text={item.declineReason} />
        {(summary.images ?? []).map((src, i) => (
          <a key={src} href={src} target="_blank" rel="noopener noreferrer">
            <img src={src} alt={copy.image(i + 1)} loading="lazy" className="max-w-full" />
          </a>
        ))}
        {item.sessionId && <OldPlan item={item} sessionId={item.sessionId} />}
      </article>
    </main>
  );
};
