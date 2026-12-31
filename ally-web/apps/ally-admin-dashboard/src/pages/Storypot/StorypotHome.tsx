import React from "react";

import { Plus } from "lucide-react";
import { useNavigate } from "react-router-dom";

import {
  Button,
  Card,
  EmptyState,
  LoadingRegion,
  RowButton,
  Skeleton,
  Tag,
} from "@ally-ui-mono/design-system";
import { useGetStorypotMeQuery, useGetStorypotVideosQuery } from "@api";
import { STORYPOT_COPY } from "@components/storypot/copy";
import { ROUTES } from "@constants";

import { PAGES_COPY } from "./copy";

const COPY = PAGES_COPY.home;
const VIDEOS = PAGES_COPY.videos;

const Step: React.FC<{
  number: number;
  title: string;
  body: string;
  done?: boolean;
  action?: React.ReactNode;
}> = ({ number, title, body, done, action }) => (
  <Card>
    <div className="flex items-center gap-ds-4">
      <span
        aria-hidden
        className="ds-type-h4 flex h-10 w-10 shrink-0 items-center justify-center rounded-ds-full bg-ds-accent-soft text-ds-accent"
      >
        {number}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-ds-1">
        <div className="flex flex-wrap items-center gap-ds-2">
          <h2 className="ds-type-h4 text-ds-ink">{title}</h2>
          {done && <Tag tone="success">{COPY.done}</Tag>}
        </div>
        <p className="ds-type-body-compact text-ds-muted">{body}</p>
      </div>
      {action}
    </div>
  </Card>
);

/** Storypot home: the three things a new Owner sets up, then the team's videos. */
export const StorypotHome: React.FC = () => {
  const navigate = useNavigate();
  // Already loaded by the shell; this reads the same answer.
  const { data: me } = useGetStorypotMeQuery();
  const videos = useGetStorypotVideosQuery();
  if (!me) return null;
  const role = STORYPOT_COPY.roles[me.role];

  return (
    <div className="flex flex-col gap-ds-6" data-testid="storypot-home">
      <div className="flex flex-col gap-ds-1">
        <h1 className="ds-type-h1 text-ds-ink">{COPY.welcome(me.user.name)}</h1>
        <p className="ds-type-body text-ds-muted">
          {me.can.manageTeam ? COPY.threeThings : COPY.yourRole(role.name, role.does)}
        </p>
      </div>

      <div className="grid gap-ds-3 lg:grid-cols-3">
        <Step
          number={1}
          title={COPY.steps.ingredients.title}
          body={COPY.steps.ingredients.body}
          done={me.setup.ingredients}
          action={
            <Button
              variant={me.setup.ingredients ? "secondary" : "primary"}
              onClick={() => navigate(ROUTES.STORYPOT_INGREDIENTS)}
            >
              {me.setup.ingredients || !me.can.editIngredients
                ? COPY.steps.ingredients.again
                : COPY.steps.ingredients.action}
            </Button>
          }
        />
        {me.can.manageTeam && (
          <Step
            number={2}
            title={COPY.steps.team.title}
            body={COPY.steps.team.body}
            done={me.setup.team}
            action={
              <Button variant="secondary" onClick={() => navigate(ROUTES.STORYPOT_TEAM)}>
                {me.setup.team ? COPY.steps.team.again : COPY.steps.team.action}
              </Button>
            }
          />
        )}
        {me.can.manageAccounts && (
          <Step
            number={3}
            title={COPY.steps.accounts.title}
            body={COPY.steps.accounts.body}
            done={me.setup.accounts}
            action={
              <Button variant="secondary" onClick={() => navigate(ROUTES.STORYPOT_ACCOUNTS)}>
                {me.setup.accounts ? COPY.steps.accounts.again : COPY.steps.accounts.action}
              </Button>
            }
          />
        )}
      </div>

      <section className="flex flex-col gap-ds-3" aria-labelledby="storypot-videos-title">
        <div className="flex flex-wrap items-center gap-ds-3">
          <h2 id="storypot-videos-title" className="ds-type-h3 flex-1 text-ds-ink">
            {COPY.videosTitle}
          </h2>
          {me.can.editVideos && (
            <Button
              variant="primary"
              icon={<Plus aria-hidden />}
              onClick={() => navigate(ROUTES.STORYPOT_NEW)}
            >
              {VIDEOS.newVideo}
            </Button>
          )}
        </div>
        {videos.isError ? (
          <EmptyState
            title={VIDEOS.loadError}
            action={
              <Button variant="secondary" onClick={() => void videos.refetch()}>
                {VIDEOS.tryAgain}
              </Button>
            }
          />
        ) : (
          <LoadingRegion loading={videos.isLoading} skeleton={<Skeleton lines={3} />}>
            {(videos.data ?? []).length === 0 ? (
              <EmptyState
                title={COPY.noVideos}
                description={me.can.editVideos ? VIDEOS.noVideosCanStart : COPY.noVideosBody}
              />
            ) : (
              <ul className="flex flex-col gap-ds-1" data-testid="storypot-video-list">
                {(videos.data ?? []).map(video => (
                  <li key={video.id}>
                    <RowButton
                      aria-label={VIDEOS.open(video.title)}
                      onClick={() => navigate(`${ROUTES.STORYPOT_VIDEOS}/${video.id}`)}
                    >
                      <span className="flex w-full items-center gap-ds-3">
                        <span className="flex min-w-0 flex-1 flex-col">
                          <span className="ds-type-label text-ds-ink">{video.title}</span>
                          <span className="ds-type-caption text-ds-muted">
                            {new Date(video.updatedAt).toLocaleString(undefined, {
                              dateStyle: "medium",
                              timeStyle: "short",
                            })}
                          </span>
                        </span>
                        <Tag tone={video.status === "approved" ? "success" : "neutral"}>
                          {VIDEOS.status[video.status]}
                        </Tag>
                      </span>
                    </RowButton>
                  </li>
                ))}
              </ul>
            )}
          </LoadingRegion>
        )}
      </section>
    </div>
  );
};
