import React, { useEffect, useState } from "react";

import { useDispatch } from "react-redux";
import { toast } from "sonner";

import { baseAPI } from "@api/baseApi";
import { type HubOpportunity } from "@api/productHubRoadmap";
import { TAG_TYPES } from "@constants";
import type { RoadmapIdeaStage, RoadmapItemDetail } from "@types";

import { useGetRoadmapProductGoalsQuery } from "../../../api/productRoadmap";
import { usePatchRoadmapItemMutation } from "../../../api/roadmapV2";
import {
  useReviewRoadmapItemMutation,
  useSetRoadmapItemStageMutation,
} from "../../../api/roadmapV2Flow";
import { BuildMenu } from "../../Opportunity/components/BuildMenu";
import {
  LinkPrControl,
  RemoveBuilderButton,
  UnlinkPrButton,
} from "../../Opportunity/components/HandoverControls";
import { StageMenu } from "../../Opportunity/components/StageMenu";
import { TransferMenu } from "../../Opportunity/components/TransferControls";
import {
  CommentBox,
  CommentItem,
  OpenConversationButton,
} from "../../Opportunity/session/CommentBox";
import { useSessionAnswers } from "../../Opportunity/session/useSessionAnswers";
import { MarkReleasedButton } from "../../Opportunity/triage/ReviewActions";
import { statusLine } from "../../Opportunity/utils/copy";
import { decisionCardCopy as dc, liveCopy, parityCopy as p, shortDate } from "../copy";
import { NotPursuingDialog, OpportunityMenu, copyLink } from "./OpportunityHubBorn";
import { OpportunityOrder } from "./OpportunityOrder";
import { FoldedCard } from "./OpportunityParts";
import {
  DetailSelect,
  SIZES,
  StageStrip,
  card,
  cardHead,
  hubStageOfIdea,
  monthLabel,
  monthOptions,
} from "./OpportunityStage";

/**
 * An imported Opportunity's cards (chunk 10d). Its old Roadmap item is the one source of truth:
 * everything here reads `GET roadmap/items/:code` and changes it through the old Roadmap's own
 * components, hooks and `can` rules (HP6: reuse, don't rebuild). The Hub's list is refreshed after
 * each change so its tags agree.
 */

const errorText = (e: unknown, fallback: string) => {
  const m = (e as { data?: { message?: unknown } })?.data?.message;
  return typeof m === "string" ? m : fallback;
};

/** After an old-Roadmap change, the Hub's feed and page read the old item again. */
export const useRefreshHubOnChange = (item: RoadmapItemDetail | undefined) => {
  const dispatch = useDispatch();
  const key = item
    ? [item.title, item.ideaStage, item.lead?.id, item.goal?.id, item.plannedMonth, item.size].join(
        "|",
      )
    : "";
  const [seen, setSeen] = useState(key);
  useEffect(() => {
    if (!key || key === seen) return;
    setSeen(key);
    if (seen) dispatch(baseAPI.util.invalidateTags([TAG_TYPES.PRODUCT_HUB_IDEAS]));
  }, [key, seen, dispatch]);
};

export const ImportedStageCard: React.FC<{ item: RoadmapItemDetail; code: string }> = ({
  item,
  code,
}) => (
  <section className={`${card} flex flex-col gap-3 px-5 py-4`} data-testid="opportunity-stage">
    <div className="flex items-center justify-between gap-2">
      <h2 className={cardHead}>{p.stage.title}</h2>
      <StageMenu row={item} />
    </div>
    <StageStrip stage={hubStageOfIdea(item.ideaStage)} />
    <p className="m-0 text-sm leading-normal text-typography-700" data-testid="stage-why">
      {statusLine(item)}
    </p>
    {item.can?.markReleased && <MarkReleasedButton item={item} />}
    <OpportunityOrder code={code} />
  </section>
);

export const ImportedDetailsCard: React.FC<{
  item: RoadmapItemDetail;
  o: HubOpportunity;
  currentUserId: number | null;
}> = ({ item, o, currentUserId }) => {
  const [patch, patchState] = usePatchRoadmapItemMutation();
  const { data: goals } = useGetRoadmapProductGoalsQuery(undefined, {
    skip: !item.can?.editGoal,
  });
  const save = async (change: Parameters<typeof patch>[0]["patch"]) => {
    try {
      await patch({ code: item.code, patch: change }).unwrap();
      return true;
    } catch (e) {
      toast.error(errorText(e, p.details.failed));
      return false;
    }
  };
  const goalOptions = [
    { value: "", label: p.details.noGoal },
    ...(Array.isArray(goals) ? goals : []).map(g => ({ value: g.id, label: g.name })),
  ];
  if (item.goal && !goalOptions.some(x => x.value === item.goal!.id)) {
    goalOptions.push({ value: item.goal.id, label: item.goal.name });
  }
  const month = item.plannedMonth ?? null;
  // The builder, else (read-only) the old row's owner, as the Hub's own read names it.
  const leaderName = item.lead?.name ?? o.leader.current?.name ?? null;
  const fromOwner = !item.lead && !!o.leader.current;
  const stage = hubStageOfIdea(item.ideaStage);
  const settled = stage === "released" || stage === "not_pursuing" || stage === "archived";
  const raiser = o.shapedBy.people.find(x => x.raisedIt);
  const summary = [
    item.goal?.name ?? p.details.noGoal,
    month ? monthLabel(month) : dc.opportunity.notPlanned,
    item.size ? item.size.toUpperCase() : dc.opportunity.notSized,
  ].join(" · ");
  // Board F §4: the leader stays in view; goal, month, size and who raised it fold under one line.
  return (
    <>
      <section
        className={`${card} flex flex-col gap-1.5 px-5 py-4`}
        data-testid="opportunity-leader-card"
      >
        <h2 className={cardHead}>{p.details.leader}</h2>
        <span className="flex flex-wrap items-center gap-2 text-base text-typography-900">
          <span data-testid="opportunity-leader">
            {leaderName
              ? p.details.ledBy(leaderName)
              : settled
                ? p.details.notNeeded
                : p.details.noLeader}
          </span>
          {fromOwner && (
            <span className="text-xs text-typography-700">({p.details.fromOldOwner})</span>
          )}
          <TransferMenu
            subject="card"
            code={item.code}
            title={item.title}
            holderId={item.lead?.id ?? null}
            pending={item.pendingTransfer}
            currentUserId={currentUserId ?? undefined}
          />
          <RemoveBuilderButton item={item} />
        </span>
      </section>
      <FoldedCard title={dc.opportunity.details} summary={summary} testId="opportunity-details">
        <DetailSelect
          id={`${item.code}-goal`}
          label={p.details.goal}
          value={item.goal?.id ?? ""}
          options={goalOptions}
          readOnly={!item.can?.editGoal}
          disabled={patchState.isLoading}
          onChange={v => (v ? save({ goalId: v }) : false)}
        />
        <DetailSelect
          id={`${item.code}-month`}
          label={p.details.month}
          value={month ?? ""}
          options={[
            { value: "", label: p.details.noMonth },
            ...monthOptions(month).map(m => ({ value: m, label: monthLabel(m) })),
          ]}
          readOnly={!item.can?.editMonth}
          disabled={patchState.isLoading}
          onChange={v => save({ plannedMonth: v || null })}
        />
        <DetailSelect
          id={`${item.code}-size`}
          label={p.details.size}
          value={item.size ?? ""}
          options={[
            { value: "", label: p.details.noSize },
            ...SIZES.map(s => ({ value: s, label: s.toUpperCase() })),
          ]}
          readOnly={!item.can?.editSize}
          disabled={patchState.isLoading}
          onChange={v => save({ size: (v || null) as never })}
        />
        <div className="flex items-center justify-between gap-3 py-1.5 text-base">
          <span className="text-typography-700">{p.details.raisedBy}</span>
          <span className="text-typography-900">
            {item.author?.name ?? raiser?.name ?? "Someone"}{" "}
            <span className="text-typography-700">{p.details.idea}</span>
          </span>
        </div>
      </FoldedCard>
    </>
  );
};

export const ImportedBuildCard: React.FC<{ item: RoadmapItemDetail }> = ({ item }) => {
  const parts = item.statusParts as { building?: { workLive?: boolean } } | undefined;
  const workLive = !!parts?.building?.workLive;
  const controls = (
    <>
      <BuildMenu item={item} fullWidth />
      {item.prs?.length ? (
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-sm">
          {item.prs.map(pr => (
            <li key={`${pr.repo}#${pr.number}`} className="flex items-center gap-2">
              <span
                aria-hidden
                className={`inline-block size-2 rounded-full ${
                  pr.state === "merged"
                    ? "bg-purple-600"
                    : pr.state === "open"
                      ? "bg-success-400"
                      : "bg-neutral-400"
                }`}
              />
              <a href={pr.url} target="_blank" rel="noreferrer" className="text-primary-500">
                {p.build.pr(pr.number, pr.repo, pr.state)}
              </a>
              <span className="ml-auto">
                <UnlinkPrButton item={item} pr={pr} />
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="m-0 text-sm text-typography-700">{p.build.noPrs}</p>
      )}
      {item.releases?.length ? (
        <ul className="m-0 flex list-none flex-col gap-1 p-0 text-sm text-typography-900">
          {item.releases.map(r => (
            <li key={`${r.service}-${r.tag ?? r.prNumber}`}>
              {p.build.release(r.service, r.tag ?? null, r.state, shortDate(r.releasedAt))}
            </li>
          ))}
        </ul>
      ) : null}
      {workLive && (
        <p
          className="m-0 border-0 border-l-4 border-solid border-warning-200 bg-warning-50 px-3 py-2 text-sm text-typography-900"
          data-testid="work-live"
        >
          {p.build.liveNotMarked}
        </p>
      )}
      <LinkPrControl item={item} />
    </>
  );
  // Board F §4: Build & ship shows once there is a pull request or release; until then it folds to
  // one line, still holding Builder's controls.
  if (!item.prs?.length && !item.releases?.length && !workLive)
    return (
      <FoldedCard
        title={p.build.title}
        summary={dc.opportunity.buildNone}
        testId="opportunity-build"
      >
        <div className="flex flex-col gap-3">{controls}</div>
      </FoldedCard>
    );
  return (
    <section className={`${card} flex flex-col gap-3 px-5 py-4`} data-testid="opportunity-build">
      <div className="flex items-center justify-between">
        <h2 className={cardHead}>{p.build.title}</h2>
        <span className="text-xs text-typography-700">{p.build.agent}</span>
      </div>
      {controls}
    </section>
  );
};

/** The header ⋯ for an imported Opportunity: each action is the old Roadmap's own route. */
export const ImportedMenu: React.FC<{ item: RoadmapItemDetail }> = ({ item }) => {
  const [setStage] = useSetRoadmapItemStageMutation();
  const [review] = useReviewRoadmapItemMutation();
  const [dialog, setDialog] = useState<"notPursuing" | null>(null);
  const [doing, setDoing] = useState<string | null>(null);
  const stage: RoadmapIdeaStage | undefined = item.ideaStage;
  const archived = stage === "archived";
  const run = async (fn: () => Promise<unknown>, done: string, busy: string | null = null) => {
    setDoing(busy);
    try {
      await fn();
      toast.success(done);
      return true;
    } catch (e) {
      toast.error(errorText(e, p.stage.failed));
      return false;
    } finally {
      setDoing(null);
    }
  };
  const items: React.ComponentProps<typeof OpportunityMenu>["items"] = [
    { label: p.menu.copyLink, onSelect: () => void copyLink() },
    "divider",
  ];
  if (item.can?.reopen) {
    items.push({
      label: p.menu.reopen,
      onSelect: () =>
        void run(
          () => review({ code: item.code, decision: "reopen" }).unwrap(),
          p.notPursuing.reopened,
          liveCopy.doing.reopen,
        ),
    });
  } else if (item.can?.decline) {
    items.push({
      label: p.menu.notPursuing,
      onSelect: () => setDialog("notPursuing"),
      danger: true,
    });
  }
  items.push(
    archived
      ? {
          label: p.menu.unarchive,
          onSelect: () =>
            void run(
              () => setStage({ code: item.code, stage: null }).unwrap(),
              p.notPursuing.unarchived,
              liveCopy.doing.unarchive,
            ),
        }
      : {
          label: p.menu.archive,
          onSelect: () =>
            void run(
              () => setStage({ code: item.code, stage: "archived" }).unwrap(),
              p.notPursuing.archived,
              liveCopy.doing.archive,
            ),
        },
  );
  return (
    <>
      <OpportunityMenu items={items} busy={doing} />
      <NotPursuingDialog
        open={dialog === "notPursuing"}
        onClose={() => setDialog(null)}
        onConfirm={reason =>
          run(
            () => review({ code: item.code, decision: "decline", reason }).unwrap(),
            p.notPursuing.done,
          )
        }
      />
    </>
  );
};

/** Comments: the old Roadmap's plan conversation, with its @mentions (CommentBox). */
export const ImportedComments: React.FC<{ item: RoadmapItemDetail }> = ({ item }) => {
  const session = useSessionAnswers(item);
  return (
    <section className={`${card} flex flex-col gap-3 px-5 py-4`} data-testid="opportunity-comments">
      <h2 className={cardHead}>{p.comments.title}</h2>
      {!item.sessionId ? (
        item.can?.comment ? (
          <OpenConversationButton code={item.code} />
        ) : (
          <p className="m-0 text-base text-typography-700">{p.comments.none}</p>
        )
      ) : (
        <>
          {session.comments.length === 0 ? (
            <p className="m-0 text-base text-typography-700">{p.comments.none}</p>
          ) : (
            <ul className="m-0 flex list-none flex-col gap-1 p-0">
              {session.comments.map(post => (
                <CommentItem key={post.id} post={post} />
              ))}
            </ul>
          )}
          {item.can?.comment && <CommentBox item={item} session={session} />}
        </>
      )}
    </section>
  );
};
