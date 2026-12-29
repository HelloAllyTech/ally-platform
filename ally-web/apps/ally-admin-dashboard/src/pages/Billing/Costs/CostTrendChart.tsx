import React, { useMemo } from "react";

import { ColumnChart, pointsFromRows } from "@ally-ui-mono/design-system/charts";
import type { CostTrendPoint } from "@api";

import { BILLING } from "../copy";
import { formatUsd } from "../money";

const T = BILLING.costs.trend;

/** Cost per day, AI calls and WhatsApp fees stacked . */
export const CostTrendChart: React.FC<{ points: CostTrendPoint[] }> = ({ points }) => {
  const data = useMemo(
    () =>
      pointsFromRows(
        points.flatMap(p => [
          { group: T.ai, key: p.day.slice(5), value: p.ai },
          { group: T.whatsapp, key: p.day.slice(5), value: p.whatsapp },
        ]),
      ),
    [points],
  );
  const total = points.reduce((sum, p) => sum + p.ai + p.whatsapp, 0);
  if (!points.length || total === 0) {
    return <p className="text-sm text-typography-500 py-6">{T.empty}</p>;
  }
  return (
    <div className="min-w-0 overflow-hidden" data-testid="billing-cost-trend">
      <ColumnChart
        title={BILLING.costs.title}
        hideTitle
        mode="stacked"
        height={260}
        data={data}
        series={{ [T.ai]: { tone: "accent" }, [T.whatsapp]: { tone: 5 } }}
        yTitle={T.axis}
        formatY={v => formatUsd(v, 2)}
      />
    </div>
  );
};
