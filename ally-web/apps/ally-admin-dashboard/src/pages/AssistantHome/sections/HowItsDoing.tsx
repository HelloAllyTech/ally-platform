import React, { useState } from "react";

import { Button, Tabs } from "@ally-ui-mono/design-system";
import {
  type HomeOverview,
  type OverviewRange,
  type SafeCount,
  useGetHomeOverviewQuery,
} from "@api";

import { Sparkline } from "../../Analytics/chartKit";
import { fill } from "../copy";
import { OVERVIEW_COPY as t } from "../copy/overview";
import { UX3_COPY } from "../copy/ux3";
import { Group } from "../fields";

const RANGES = [
  { id: "7", label: t.last7 },
  { id: "30", label: t.last30 },
  { id: "90", label: t.last90 },
] as const;

const isLess = (c: SafeCount): c is { lessThan: number } => typeof c !== "number";

/** A count as the owner reads it: the number, or "Fewer than 5" as the server decided. */
export const countText = (c: SafeCount): string =>
  isLess(c) ? t.lessThan : c.toLocaleString("en-IN");

/** A value for the chart: "fewer than 5" days sit at the bottom, never at a guessed height. */
const plotted = (c: SafeCount): number => (isLess(c) ? 0 : c);

const Stat: React.FC<{ label: string; value: string; note?: string; testId?: string }> = ({
  label,
  value,
  note,
  testId,
}) => (
  <div className="ally-home__stat ally-overview__stat" data-testid={testId}>
    <dt className="ds-type-body-compact text-ds-muted">{label}</dt>
    <dd>{value}</dd>
    {note && <dd className="ds-type-body-compact text-ds-muted ally-numbers__note">{note}</dd>}
  </div>
);

const Series: React.FC<{
  label: string;
  data: HomeOverview["days"];
  pick: "conversations" | "people";
}> = ({ label, data, pick }) => (
  <div className="ally-overview__series">
    <span className="ds-type-body-compact text-ds-muted">{label}</span>
    <div className="ally-overview__spark">
      <Sparkline
        values={data.map(d => plotted(d[pick]))}
        width={280}
        height={40}
        label={fill(t.overTimeLabel, { label, n: data.length })}
      />
    </div>
  </div>
);

/**
 * How it's doing (stage 7): counts only, as the server returns them. Groups under 5 arrive as
 * `{ lessThan: 5 }` and are shown as "Fewer than 5"; nothing here works one out from other numbers.
 * Stacked cards on a phone, two columns from 640px.
 */
export const HowItsDoing: React.FC<{
  botId: string;
  /** UX2 (§7): the empty state's one action, when the viewer can act on it. */
  onShare?: () => void;
  /** UX3 (U20): not on yet: the empty state's one action is finishing setup, not sharing. */
  onFinish?: () => void;
}> = ({ botId, onShare, onFinish }) => {
  const [range, setRange] = useState<OverviewRange>(30);
  const { data, isError, refetch } = useGetHomeOverviewQuery({ id: botId, range });

  const head = (
    <Tabs
      variant="segmented"
      label={t.period}
      items={RANGES.map(r => ({ value: r.id, label: r.label, content: null }))}
      value={String(range)}
      onValueChange={id => setRange(Number(id) as OverviewRange)}
    />
  );

  if (isError) {
    return (
      <Group title={t.title} testId="overview-doing">
        {head}
        <div className="ally-home__row" role="alert">
          <p className="ally-error-gap ds-type-caption text-ds-danger">{t.loadFailed}</p>
          <Button variant="secondary" type="button" onClick={() => void refetch()}>
            {t.retry}
          </Button>
        </div>
      </Group>
    );
  }
  if (!data) {
    return (
      <Group title={t.title} testId="overview-doing">
        {head}
        <div className="ally-overview__cards" aria-busy="true">
          <div className="ally-home__skeleton-card ally-overview__skeleton" aria-hidden="true" />
        </div>
      </Group>
    );
  }

  const silent = data.conversations === 0;
  const lowDay = data.days.some(d => isLess(d.conversations) || isLess(d.people));

  return (
    <Group title={t.title} testId="overview-doing">
      {head}
      {silent ? (
        <div className="ally-empty ds-type-body-compact" data-testid="overview-empty">
          <p>{onFinish ? UX3_COPY.notOnYet.empty : t.empty}</p>
          {onFinish ? (
            <Button variant="secondary" onClick={onFinish}>
              {UX3_COPY.notOnYet.action}
            </Button>
          ) : (
            onShare && (
              <Button variant="secondary" onClick={onShare}>
                {t.emptyAction}
              </Button>
            )
          )}
        </div>
      ) : (
        <div className="ally-overview__cards" data-testid="overview-cards">
          {/* FIX-14DEC 5 (UI8): this block is the trend with its 7/30/90 picker. Answered, handed
              over, ratings and unanswered were here too and again in This week below, and the two
              disagreed ("Fewer than 5" here, "3" there); the numbers live once, in This week. */}
          <section className="ally-overview__card" aria-label={t.overTime}>
            <dl className="ally-overview__pair">
              <Stat
                label={t.conversations}
                value={countText(data.conversations)}
                testId="ov-conversations"
              />
              <Stat label={t.people} value={countText(data.people)} testId="ov-people" />
            </dl>
            <Series label={t.conversations} data={data.days} pick="conversations" />
            <Series label={t.people} data={data.days} pick="people" />
            {lowDay && (
              <p className="ally-small ally-field__hint ds-type-body-compact">{t.lowDaysNote}</p>
            )}
          </section>
        </div>
      )}
    </Group>
  );
};
