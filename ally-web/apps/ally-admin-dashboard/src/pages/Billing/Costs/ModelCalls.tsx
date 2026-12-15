import React, { useState } from "react";

import { CostPeriod, ModelCallDimension, ModelCallRow, useGetModelCallsQuery } from "@api";

import { BILLING, labelOf } from "../copy";
import { formatCost, formatCount } from "../money";
import { inputClass } from "../SidePanel";

const M = BILLING.costs.modelCalls;
const DIMENSIONS: ModelCallDimension[] = ["job", "model", "provider", "privacy", "route"];

const seconds = (ms: number | null) => (ms === null ? "—" : `${(ms / 1000).toFixed(1)} s`);

export const rowName = (by: ModelCallDimension, key: string) => {
  if (by === "route") return labelOf(M.routes, key);
  if (by === "privacy") return labelOf(M.privacy, key);
  return key;
};

/**
 * MESH1: the good bots' model-call log on the Costs page, by job, model, provider, privacy level
 * or route, for the breakdown's period. Ally admin only; nothing here reaches a builder.
 */
export const ModelCalls: React.FC<{ period: CostPeriod }> = ({ period }) => {
  const [by, setBy] = useState<ModelCallDimension>("job");
  const { data: rows = [], isFetching, isError } = useGetModelCallsQuery({ by, ...period });

  return (
    <section className="space-y-3" data-testid="billing-model-calls">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-medium">{M.title}</h2>
          <p className="text-xs text-typography-500">{M.caption}</p>
        </div>
        <label className="text-sm text-typography-700">
          {M.by}
          <select
            className={`${inputClass} mt-1`}
            value={by}
            onChange={event => setBy(event.target.value as ModelCallDimension)}
          >
            {DIMENSIONS.map(d => (
              <option key={d} value={d}>
                {M.dimensions[d]}
              </option>
            ))}
          </select>
        </label>
      </div>
      {isError && (
        <p role="alert" className="text-sm text-destructive-500">
          {M.loadFailed}
        </p>
      )}
      <div className="overflow-x-auto border border-border-light rounded-md">
        <table className="min-w-full text-sm">
          <thead className="bg-background-secondary text-left text-typography-700">
            <tr>
              <th className="px-3 py-2 font-medium">{M.columns.name}</th>
              <th className="px-3 py-2 font-medium text-right">{M.columns.cost}</th>
              <th className="px-3 py-2 font-medium text-right">{M.columns.calls}</th>
              <th className="px-3 py-2 font-medium text-right">{M.columns.failed}</th>
              <th className="px-3 py-2 font-medium text-right">{M.columns.fallbacks}</th>
              <th className="px-3 py-2 font-medium text-right">{M.columns.p50}</th>
              <th className="px-3 py-2 font-medium text-right">{M.columns.p95}</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="px-3 py-4 text-typography-500">
                  {isFetching ? BILLING.models.loading : M.empty}
                </td>
              </tr>
            )}
            {rows.map((row: ModelCallRow) => (
              <tr key={row.key} className="border-t border-border-light">
                <td className="px-3 py-2 min-w-[160px] break-words">{rowName(by, row.key)}</td>
                <td className="px-3 py-2 text-right tabular-nums whitespace-nowrap">
                  {formatCost(row.cost)}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">{formatCount(row.calls)}</td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {row.failed ? formatCount(row.failed) : "—"}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {row.fallbacks ? formatCount(row.fallbacks) : "—"}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">{seconds(row.p50Ms)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{seconds(row.p95Ms)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
};
