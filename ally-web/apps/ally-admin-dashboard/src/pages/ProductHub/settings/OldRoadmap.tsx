import React, { useEffect, useState } from "react";

import { Link } from "react-router-dom";
import { toast } from "sonner";

import { InlineLoading } from "@ally-ui-mono/ui-shared";
import { hubErrorMessage } from "@api/productHub";
import {
  OLD_ROADMAP_LANDINGS,
  type OldRoadmapItemDetail,
  type OldRoadmapLanding,
  type OldRoadmapListItem,
  type OldRoadmapImportState,
  type OldRoadmapPiece,
  type OldRoadmapRunSummary,
  useGetOldRoadmapImportQuery,
  useGetOldRoadmapItemQuery,
  useGetOldRoadmapItemsQuery,
  useGetOldRoadmapRunQuery,
  useGetOldRoadmapRunsQuery,
  useReviewOldRoadmapItemMutation,
  useStartOldRoadmapImportMutation,
  useStartOldRoadmapRunMutation,
  useStopOldRoadmapImportMutation,
  useStopOldRoadmapRunMutation,
} from "@api/productHubOldRoadmap";
import { FeatureToggleKey, Permissions, ROUTES } from "@constants";
import { useRoadmapAccess } from "@pages/Roadmap/hooks/useRoadmapAccess";
import { hasFeature, hasPermissions } from "@utils";

import {
  oldPlanStageLabel,
  oldRoadmapCopy as c,
  oldStageLabel,
  personName,
  shortDate,
  usd,
  usdSmall,
} from "../copy";
import { Button } from "../HubButton";

/** How often a running check is re-read. Owner-only screen, one small read each. */
const POLL_MS = 4000;
const PAGE_SIZE = 100;

const landingTone: Record<OldRoadmapLanding, string> = {
  idea: "bg-primary-50 text-primary-600",
  opportunity: "bg-purple-200 text-purple-700",
  not_started: "border border-border-medium bg-white text-typography-700",
  closed: "border border-border-medium bg-background-secondary text-typography-700",
};
const landingBar: Record<OldRoadmapLanding, string> = {
  idea: "border-t-primary-500",
  opportunity: "border-t-purple-600",
  not_started: "border-t-border-medium",
  closed: "border-t-border-dark",
};

const Tag: React.FC<{ className: string; children: React.ReactNode }> = ({
  className,
  children,
}) => <span className={`whitespace-nowrap px-2 py-0.5 text-xs ${className}`}>{children}</span>;

const LandingTag: React.FC<{ landing: OldRoadmapLanding }> = ({ landing }) => (
  <Tag className={landingTone[landing]}>{c.landing[landing]}</Tag>
);

/** "was Prioritised · Building · Declined": what the old Roadmap last said about it. */
export const wasLine = (item: {
  oldStage: string;
  oldPlanStage: string | null;
  oldReviewState: string | null;
}): string =>
  c.was(
    [
      oldStageLabel[item.oldStage] ?? item.oldStage,
      item.oldPlanStage ? (oldPlanStageLabel[item.oldPlanStage] ?? item.oldPlanStage) : null,
      item.oldReviewState === "declined" ? "Declined" : null,
    ]
      .filter(Boolean)
      .join(" · "),
  );

/** The list row's second line: where it was, then what checking found. */
export const listDetail = (item: OldRoadmapListItem): string => {
  let found: string;
  if (!item.graded) found = c.notChecked[item.skipReason ?? "not_reached"];
  // Only an idea asks questions; one moved to an Opportunity, Not started or Closed asks none.
  else if (item.effectiveLanding === "idea" && item.questions > 0)
    found = c.questionsToAsk(item.questions);
  else found = c.metOf(item.met, item.criteria);
  return `${wasLine(item)} · ${found}`;
};

/** A piece's header tag: not started, every check met, or how many of how many. */
export const pieceStatus = (piece: OldRoadmapPiece): { text: string; tone: string } => {
  const total = piece.criteria.length;
  const met = piece.criteria.filter(x => x.verdict === "met").length;
  const touched = piece.criteria.some(x => x.verdict === "met" || x.verdict === "partly_met");
  if (!touched) return { text: c.piece.notStarted, tone: landingTone.closed };
  if (met === total) return { text: c.piece.allMet, tone: "bg-success-50 text-success-600" };
  return { text: c.piece.metOf(met, total), tone: landingTone.idea };
};

const VerdictMark: React.FC<{ verdict: string | null }> = ({ verdict }) => {
  if (verdict === "met")
    return (
      <span
        aria-label={c.verdict.met}
        role="img"
        className="w-4 shrink-0 font-semibold text-success-500"
      >
        ✓
      </span>
    );
  if (verdict === "partly_met")
    return (
      <span
        aria-label={c.verdict.partly_met}
        role="img"
        className="w-4 shrink-0 font-semibold text-warning-500"
      >
        ◐
      </span>
    );
  return (
    <span aria-label={c.verdict.missing} role="img" className="w-4 shrink-0 text-neutral-400">
      ○
    </span>
  );
};

const PieceSection: React.FC<{ piece: OldRoadmapPiece }> = ({ piece }) => {
  const status = pieceStatus(piece);
  return (
    <section
      aria-label={piece.name}
      className="border border-border-light px-4 py-3"
      data-testid={`old-roadmap-piece-${piece.key}`}
    >
      <div className="flex flex-wrap items-center gap-2.5">
        <span className="min-w-0 flex-auto text-md font-medium">{piece.name}</span>
        <span className="text-xs text-typography-700">
          {c.piece.requirement[piece.requirement] ?? ""}
        </span>
        <Tag className={status.tone}>{status.text}</Tag>
      </div>
      <ul className="m-0 mt-2 list-none p-0">
        {piece.criteria.map(criterion => {
          const quote = criterion.evidence[0];
          const detail = quote
            ? `“${quote.quote}” · ${quote.label}${
                criterion.evidence.length > 1 ? ` +${criterion.evidence.length - 1}` : ""
              }`
            : (criterion.reason ?? c.noEvidence);
          return (
            <li key={criterion.key} className="flex gap-2.5 border-t border-border-light py-2.5">
              <VerdictMark verdict={criterion.verdict} />
              <div className="min-w-0 flex-auto">
                <div className="text-base">{criterion.label}</div>
                {/* Up to three lines in the list; the full text is a hover away. */}
                <div
                  className="line-clamp-3 break-words text-xs text-typography-700"
                  title={detail}
                >
                  {detail}
                </div>
                {criterion.note && <div className="text-xs text-warning-500">{criterion.note}</div>}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
};

/** Who an item's questions would go to, in one sentence. */
export const questionsLine = (item: OldRoadmapItemDetail): string | null => {
  const qs = item.pendingQuestions;
  if (!qs.length || item.effectiveLanding !== "idea") return null;
  const people = new Set(
    qs.map(q => (q.to.kind === "person" ? (q.to.name ?? "the idea owner") : null)),
  );
  if (people.size === 1 && !people.has(null)) {
    return c.questionsTo(qs.length, [...people][0] as string);
  }
  return c.questionsToSeveral(qs.length);
};

const ItemDetail: React.FC<{ runId: string; itemId: string }> = ({ runId, itemId }) => {
  const {
    data: item,
    isLoading,
    isError,
    refetch,
  } = useGetOldRoadmapItemQuery({
    runId,
    itemId,
  });
  const [review, { isLoading: saving }] = useReviewOldRoadmapItemMutation();

  if (isLoading) return <InlineLoading description={c.loading} />;
  if (isError || !item) {
    return (
      <div role="alert" className="flex flex-col items-start gap-3">
        <p className="m-0 text-base">{c.itemLoadFailed}</p>
        <Button kind="tertiary" size="sm" onClick={() => refetch()}>
          {c.retry}
        </Button>
      </div>
    );
  }

  const save = async (change: {
    landsAs?: OldRoadmapLanding | null;
    leftOut?: boolean;
    looksRight?: boolean;
  }) => {
    try {
      await review({ runId, itemId, ...change }).unwrap();
    } catch (error) {
      toast.error(hubErrorMessage(error, c.reviewFailed));
    }
  };

  const owner = item.owner ? personName(item.owner) : null;
  const heading = [
    wasLine(item).replace(/^was/, "Was"),
    c.type[item.oldType] ?? item.oldType,
    owner ? c.from(owner) : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const questions = questionsLine(item);

  return (
    <section
      aria-label={item.title}
      className="flex min-w-0 flex-[999_1_420px] flex-col gap-3.5 p-5"
      data-testid="old-roadmap-detail"
    >
      <div>
        <div className="text-sm text-typography-700">{heading}</div>
        <h3 className="m-0 mt-1 text-xl font-medium">{item.title}</h3>
      </div>

      <div className="flex flex-wrap items-center gap-3 bg-background-secondary px-3 py-2.5 text-base">
        <div className="min-w-0 flex-[1_1_240px]">
          <div>{c.landsSentence[item.effectiveLanding](owner)}</div>
          <div className="text-xs text-typography-700">
            {item.overrideLanding ? c.landsAsChanged : c.reason[item.landingReason]}
          </div>
        </div>
        <label className="flex min-w-0 max-w-full items-center gap-2">
          <span className="shrink-0">{c.landsAs}</span>
          <select
            aria-label={c.landsAs}
            value={item.overrideLanding ?? ""}
            disabled={saving}
            onChange={e => save({ landsAs: (e.target.value || null) as OldRoadmapLanding | null })}
            className="min-h-9 min-w-0 max-w-full border border-border-medium bg-white px-3 text-base"
          >
            <option value="">{c.landsAsAuto(c.landing[item.landing])}</option>
            {OLD_ROADMAP_LANDINGS.filter(l => l !== item.landing).map(l => (
              <option key={l} value={l}>
                {c.landing[l]}
              </option>
            ))}
          </select>
        </label>
      </div>

      {item.alsoMatched.length > 0 && (
        <p className="m-0 text-xs text-typography-700">
          {c.alsoMatched(item.alsoMatched.map(r => c.reason[r]).join(" "))}
        </p>
      )}

      {item.skipReason && !item.graded ? (
        <p className="m-0 text-base text-typography-700">{c.skipped[item.skipReason]}</p>
      ) : (
        item.pieces.map(piece => <PieceSection key={piece.key} piece={piece} />)
      )}

      {questions && (
        <div className="border-l-[3px] border-primary-500 px-3 py-1 text-sm leading-normal text-typography-700">
          {questions}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-4">
        {item.looksRight ? (
          <span className="flex items-center gap-2 text-base text-success-500">
            {c.looksRightDone}
            <button
              type="button"
              disabled={saving}
              onClick={() => save({ looksRight: false })}
              className="min-h-10 text-base text-primary-500"
            >
              {c.undoLooksRight}
            </button>
          </span>
        ) : (
          <button
            type="button"
            disabled={saving}
            onClick={() => save({ looksRight: true })}
            className="min-h-10 text-base text-primary-500"
          >
            {c.looksRight}
          </button>
        )}
        {item.leftOut ? (
          <span className="flex items-center gap-2 text-base text-typography-700">
            {c.leftOut}
            <button
              type="button"
              disabled={saving}
              onClick={() => save({ leftOut: false })}
              className="min-h-10 text-base text-primary-500"
            >
              {c.putBack}
            </button>
          </span>
        ) : (
          <button
            type="button"
            disabled={saving}
            onClick={() => save({ leftOut: true })}
            className="min-h-10 text-base text-typography-700"
          >
            {c.leaveOut}
          </button>
        )}
      </div>
    </section>
  );
};

const RunHeader: React.FC<{ run: OldRoadmapRunSummary }> = ({ run }) => {
  const [start, { isLoading: starting }] = useStartOldRoadmapRunMutation();
  const [stop, { isLoading: stopping }] = useStopOldRoadmapRunMutation();
  const running = run.status === "running";
  const detail = c.statusDetail[run.status];
  const when = shortDate(run.finishedAt ?? run.createdAt);

  const onStart = async () => {
    try {
      await start().unwrap();
    } catch (error) {
      toast.error(hubErrorMessage(error, c.startFailed));
    }
  };
  const onStop = async () => {
    try {
      await stop(run.id).unwrap();
    } catch (error) {
      toast.error(hubErrorMessage(error, c.stopFailed));
    }
  };

  return (
    <div
      role="status"
      data-testid="old-roadmap-run"
      className="flex flex-wrap items-center gap-3 border border-border-light bg-white px-4 py-3 text-base"
    >
      <div className="min-w-0 flex-[1_1_320px]">
        <div className="font-medium">
          {c.status[run.status] ?? run.status}
          {!running && when ? ` · ${c.checkedOn(when)}` : ""}
        </div>
        {run.resumedFrom && (
          <div data-testid="old-roadmap-resumed">{c.resumed(run.resumedFrom.graded)}</div>
        )}
        {running ? (
          <>
            <div>{c.progress(run.gradedCount, run.toGradeCount, usd(run.costUsd))}</div>
            <div className="text-xs text-typography-700">{c.progressHint}</div>
          </>
        ) : (
          <>
            {detail && <div className="text-xs text-typography-700">{detail}</div>}
            {run.resumable && (
              <div className="text-xs text-typography-700" data-testid="old-roadmap-resumable">
                {c.resumable(run.resumableCount)}
              </div>
            )}
          </>
        )}
      </div>
      {running ? (
        <>
          <InlineLoading description="" />
          <Button kind="tertiary" size="sm" onClick={onStop} disabled={stopping}>
            {stopping ? c.stopping : c.stop}
          </Button>
        </>
      ) : (
        <Button
          kind="tertiary"
          size="sm"
          onClick={onStart}
          disabled={starting}
          title={c.startAgainHint}
        >
          {starting ? c.starting : c.startAgain}
        </Button>
      )}
    </div>
  );
};

const RunView: React.FC<{ runId: string; bring?: React.ReactNode }> = ({ runId, bring }) => {
  const [filter, setFilter] = useState<OldRoadmapLanding | null>(null);
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);

  const summaryQuery = useGetOldRoadmapRunQuery(runId);
  const running = summaryQuery.data?.status === "running";
  // Re-read while the check runs; stop as soon as it doesn't.
  const {
    data: run,
    isError,
    refetch,
  } = useGetOldRoadmapRunQuery(runId, {
    pollingInterval: running ? POLL_MS : 0,
  });
  const { data: page } = useGetOldRoadmapItemsQuery(
    { runId, landing: filter, offset },
    { pollingInterval: running ? POLL_MS : 0 },
  );

  // A new check, or a new filter or page, starts with its first item picked.
  useEffect(() => setSelected(null), [runId, filter, offset]);
  const firstId = page?.items[0]?.id ?? null;
  const itemId = selected ?? firstId;

  if (isError) {
    return (
      <div
        role="alert"
        className="flex flex-col items-start gap-3 border border-border-light bg-white p-6"
      >
        <p className="m-0 text-base">{c.loadFailed}</p>
        <Button kind="tertiary" size="sm" onClick={() => refetch()}>
          {c.retry}
        </Button>
      </div>
    );
  }
  if (!run) return <InlineLoading description={c.loading} />;

  const count = (l: OldRoadmapLanding) => run.byLanding[l]?.items ?? 0;
  const leftOut = OLD_ROADMAP_LANDINGS.reduce((n, l) => n + (run.byLanding[l]?.leftOut ?? 0), 0);
  const toBring = run.itemCount - leftOut;
  const total = page?.total ?? 0;

  const filters: { key: OldRoadmapLanding | null; label: string }[] = [
    { key: null, label: c.filters.all(run.itemCount) },
    { key: "idea", label: c.filters.idea(count("idea")) },
    { key: "opportunity", label: c.filters.opportunity(count("opportunity")) },
    { key: "not_started", label: c.filters.not_started(count("not_started")) },
    { key: "closed", label: c.filters.closed(count("closed")) },
  ];

  return (
    <>
      <RunHeader run={run} />

      <div className="flex flex-wrap gap-3" data-testid="old-roadmap-counts">
        <div className="flex-[1_1_140px] border border-t-[3px] border-border-light border-t-gray-900 bg-white px-4 py-3">
          <div className="text-3xl font-light">{run.itemCount}</div>
          <div className="text-sm text-typography-700">{c.counts.checked}</div>
        </div>
        {OLD_ROADMAP_LANDINGS.map(l => (
          <div
            key={l}
            className={`flex-[1_1_140px] border border-t-[3px] border-border-light bg-white px-4 py-3 ${landingBar[l]}`}
          >
            <div className="text-3xl font-light">{count(l)}</div>
            <div className="text-sm text-typography-700">{c.counts[l]}</div>
            {(run.byLanding[l]?.leftOut ?? 0) > 0 && (
              <div className="text-xs text-typography-700">
                {c.counts.leftOut(run.byLanding[l].leftOut)}
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="flex flex-wrap border border-border-light bg-white">
        <div className="flex min-w-0 flex-[1_1_300px] flex-col border-border-light md:max-w-[360px] md:border-r">
          <div
            role="toolbar"
            aria-label={c.filter}
            className="flex gap-1.5 overflow-x-auto whitespace-nowrap px-4 py-3 max-md:flex-wrap max-md:overflow-visible"
          >
            {filters.map(f => {
              const active = filter === f.key;
              return (
                <button
                  key={f.label}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setFilter(f.key);
                    setOffset(0);
                  }}
                  className={`px-2.5 py-1.5 text-sm ${
                    active
                      ? "bg-gray-900 text-white"
                      : "border border-border-medium bg-background-secondary"
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>
          <ul aria-label={c.list} className="m-0 list-none p-0">
            {page?.items.map(item => {
              const current = item.id === itemId;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    aria-current={current ? "true" : undefined}
                    onClick={() => setSelected(item.id)}
                    className={`flex w-full flex-col gap-1 border-t border-border-light px-4 py-3 text-left ${
                      current
                        ? "bg-primary-50 shadow-[inset_3px_0_0_theme(colors.primary.500)]"
                        : "hover:bg-gray-100"
                    }`}
                  >
                    <span className="flex w-full items-start gap-2">
                      <span
                        className={`line-clamp-3 min-w-0 flex-auto break-words text-base ${current ? "font-medium" : ""}`}
                        title={item.title}
                      >
                        {item.title}
                      </span>
                      {item.leftOut && <Tag className={landingTone.closed}>{c.leftOutTag}</Tag>}
                      <LandingTag landing={item.effectiveLanding} />
                    </span>
                    <span
                      className="line-clamp-3 break-words text-xs text-typography-700"
                      title={listDetail(item)}
                    >
                      {listDetail(item)}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {page && page.items.length === 0 && (
            <p className="m-0 border-t border-border-light px-4 py-3 text-base text-typography-700">
              {c.listEmpty}
            </p>
          )}
          {total > PAGE_SIZE && (
            <div className="flex items-center gap-3 border-t border-border-light px-4 py-3 text-sm">
              <span className="flex-auto">
                {c.showing(offset + 1, Math.min(offset + PAGE_SIZE, total), total)}
              </span>
              <button
                type="button"
                disabled={offset === 0}
                onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
                className="text-primary-500 disabled:text-neutral-400"
              >
                {c.previous}
              </button>
              <button
                type="button"
                disabled={offset + PAGE_SIZE >= total}
                onClick={() => setOffset(offset + PAGE_SIZE)}
                className="text-primary-500 disabled:text-neutral-400"
              >
                {c.next}
              </button>
            </div>
          )}
        </div>
        {itemId ? (
          <ItemDetail key={itemId} runId={runId} itemId={itemId} />
        ) : (
          <p className="m-0 flex-[999_1_420px] p-5 text-base text-typography-700">{c.pick}</p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-4 border border-border-light bg-white px-5 py-4">
        <div className="min-w-0 flex-[999_1_360px]">
          <div className="text-md font-medium">{c.bringOver(toBring)}</div>
          <div className="text-sm text-typography-700">
            {c.bringOverHint(usd(run.costUsd), run.itemCount)}
          </div>
        </div>
        {bring}
      </div>
    </>
  );
};

/** Items processed so far in a refresh: every outcome except the closing pass. */
const processed = (n: OldRoadmapImportState["latest"]) =>
  n
    ? n.counts.added +
      n.counts.updated +
      n.counts.unchanged +
      n.counts.kept +
      n.counts.leftOut +
      n.counts.failed
    : 0;

/**
 * The copy into the Hub (chunk 10a): bring the old Roadmap over once, then refresh it. One-way and
 * quiet; the old Roadmap is only read. Shows when it last ran and what changed.
 */
const ImportPanel: React.FC<{
  state: OldRoadmapImportState;
  onStart: () => void;
  starting: boolean;
}> = ({ state, onStart, starting }) => {
  const k = c.copy;
  const [stop, { isLoading: stopping }] = useStopOldRoadmapImportMutation();
  const latest = state.latest;
  const running = latest?.status === "running";
  const onStop = async () => {
    if (!latest) return;
    try {
      await stop(latest.id).unwrap();
    } catch (error) {
      toast.error(hubErrorMessage(error, k.stopFailed));
    }
  };
  const when = shortDate(state.lastRefreshedAt);
  const counts = latest?.counts;
  const extras = counts
    ? [
        counts.reused ? k.reused(counts.reused) : null,
        counts.kept ? k.kept(counts.kept) : null,
        counts.leftOut ? k.leftOut(counts.leftOut) : null,
        counts.notReached ? k.notReached(counts.notReached) : null,
        counts.failed ? k.failed(counts.failed) : null,
      ].filter((x): x is string => !!x)
    : [];

  return (
    <section
      aria-label={k.title}
      data-testid="old-roadmap-import"
      className="flex flex-col gap-3 border border-border-light bg-white px-5 py-4"
    >
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-[999_1_360px]">
          <h3 className="m-0 text-md font-medium">
            {state.imported ? k.inHub(state.imported) : k.notYet}
          </h3>
          <p className="m-0 text-sm text-typography-700">
            {running
              ? k.running(processed(latest), latest?.itemCount ?? 0)
              : when
                ? `${k.lastRefreshed(when)}${latest ? ` · ${k.status[latest.status] ?? latest.status}` : ""}`
                : k.notYetBody}
          </p>
        </div>
        {running ? (
          <Button kind="secondary" size="md" onClick={onStop} disabled={stopping}>
            {k.stop}
          </Button>
        ) : (
          <Button kind="primary" size="md" onClick={onStart} disabled={starting}>
            {state.imported ? k.refresh : k.bring}
          </Button>
        )}
      </div>
      {counts && (
        <dl
          className="m-0 flex flex-wrap gap-x-6 gap-y-1 text-base"
          data-testid="old-roadmap-import-counts"
        >
          {(["added", "updated", "closed", "regraded"] as const).map(key => (
            <div key={key} className="flex gap-1">
              <dt className="text-typography-700">{k.counts[key]}</dt>
              <dd className="m-0 font-medium">{counts[key]}</dd>
            </div>
          ))}
          <div className="flex gap-1">
            <dt className="text-typography-700">{k.counts.cost}</dt>
            <dd className="m-0 font-medium">{usdSmall(latest?.costUsd ?? 0)}</dd>
          </div>
        </dl>
      )}
      {extras.length > 0 && <p className="m-0 text-xs text-typography-700">{extras.join(" · ")}</p>}
      <p className="m-0 text-xs text-typography-700">
        {k.oneWay} {state.dailyRefresh ? k.daily : k.manualOnly} {k.limit(usd(state.capUsd))}
      </p>
    </section>
  );
};

/**
 * Settings › Old Roadmap (chunk 03; design board "OldRoadmap"): start a dry run by hand, watch it,
 * and review how each old Roadmap item would come across. Reads and reviews only the dry run's own
 * records; nothing on the old Roadmap changes. "Bring them over" (chunk 10a) copies the items into
 * the Hub, one-way, and Refresh brings later changes across.
 * Every route needs Settings access, so someone without it sees one line and nothing is read.
 */
export const OldRoadmap: React.FC<{ canEdit: boolean; cap?: number }> = ({ canEdit, cap = 10 }) => {
  const {
    data: runs,
    isLoading,
    isError,
    refetch,
  } = useGetOldRoadmapRunsQuery(undefined, {
    skip: !canEdit,
  });
  const [start, { isLoading: starting }] = useStartOldRoadmapRunMutation();
  // The copy into the Hub. Polled only while a refresh runs.
  const importQuery = useGetOldRoadmapImportQuery(undefined, { skip: !canEdit });
  const importRunning = importQuery.data?.latest?.status === "running";
  const importState = useGetOldRoadmapImportQuery(undefined, {
    skip: !canEdit,
    pollingInterval: importRunning ? POLL_MS : 0,
  }).data;
  const [startImport, { isLoading: importing }] = useStartOldRoadmapImportMutation();
  const onImport = async () => {
    try {
      await startImport().unwrap();
    } catch (error) {
      toast.error(hubErrorMessage(error, c.copy.startFailed));
    }
  };
  const { permissions, features } = useRoadmapAccess();
  // Offer the old Roadmap only to someone who can open it.
  const canOpenOld =
    hasPermissions(permissions, [Permissions.VIEW_PRODUCT_ROADMAP]) &&
    hasFeature(features, FeatureToggleKey.PRODUCT_ROADMAP);

  const onStart = async () => {
    try {
      await start().unwrap();
    } catch (error) {
      toast.error(hubErrorMessage(error, c.startFailed));
    }
  };

  // A dry run to review comes before any copy (audit #8): until one has finished, "Bring them
  // over" isn't offered and its panel's "Review the dry run below" has nothing to point at. Once
  // anything was brought over, the panel stays so it can be refreshed.
  const reviewable = (runs ?? []).some(run => run.status !== "running" && run.status !== "failed");
  const showImport =
    !!importState && (!!importState.imported || !!importState.latest || reviewable);

  let body: React.ReactNode;
  if (!canEdit) {
    body = (
      <p className="m-0 text-base text-typography-700" data-testid="old-roadmap-editors-only">
        {c.editorsOnly}
      </p>
    );
  } else if (isLoading) {
    body = <InlineLoading description={c.loading} />;
  } else if (isError || !runs) {
    body = (
      <div
        role="alert"
        className="flex flex-col items-start gap-3 border border-border-light bg-white p-6"
      >
        <p className="m-0 text-base">{c.loadFailed}</p>
        <Button kind="tertiary" size="sm" onClick={() => refetch()}>
          {c.retry}
        </Button>
      </div>
    );
  } else if (!runs.length) {
    body = (
      <section className="flex flex-col items-start gap-3 border border-border-light bg-white p-6">
        <h3 className="m-0 text-base font-medium">{c.empty.title}</h3>
        <p className="m-0 max-w-[60ch] text-base text-typography-700">{c.empty.body(cap)}</p>
        <Button kind="primary" size="md" onClick={onStart} disabled={starting}>
          {starting ? c.starting : c.start}
        </Button>
      </section>
    );
  } else {
    // Before the first copy, the dry run's own bar carries "Bring them over"; after, the panel's
    // Refresh does.
    const firstBring =
      importState &&
      !importState.imported &&
      importState.latest?.status !== "running" &&
      runs[0].status !== "running" &&
      runs[0].status !== "failed" ? (
        <Button kind="primary" onClick={onImport} disabled={importing}>
          {c.bringOverButton}
        </Button>
      ) : null;
    body = <RunView key={runs[0].id} runId={runs[0].id} bring={firstBring} />;
  }

  return (
    <section aria-label={c.title} className="flex min-w-0 flex-col gap-4" data-testid="old-roadmap">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="m-0 flex-auto text-xl font-medium">{c.title}</h2>
        <Tag className="bg-warning-50 text-warning-600">{c.dryRun}</Tag>
        {canOpenOld && (
          <Link to={ROUTES.ROADMAP} className="text-base text-primary-500">
            {c.openOld}
          </Link>
        )}
      </div>
      <p className="m-0 text-base leading-normal text-typography-700">{c.intro}</p>
      {canEdit && showImport && importState && (
        <ImportPanel state={importState} onStart={onImport} starting={importing} />
      )}
      {body}
    </section>
  );
};
