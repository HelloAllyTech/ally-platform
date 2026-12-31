import React from "react";

import { Link } from "react-router-dom";

import { en } from "@constants";
import type { AssistantCopilotAnalysis } from "@types";

const S = en.assistantCopilot.analysis;

/** A path the server wrote with `openLink`: this dashboard's bot screen, nothing else. */
const OPEN_PATH = /^\/assistants\/[0-9a-fA-F-]{36}\?section=[a-z]+(?:&(?:part|view)=[a-z_]+)?$/;

/** `waiting_for_person` → "Waiting for person"; the bots table's own title. */
export function labelOf(key: string): string {
  if (key === "your_bots") return S.yourBots;
  if (key === "needs_you") return S.needsYou;
  const words = key.replace(/_/g, " ").trim();
  return words ? words[0].toUpperCase() + words.slice(1) : key;
}

const cellOf = (value: unknown): string =>
  value === null || value === undefined
    ? "–"
    : typeof value === "number"
      ? value.toLocaleString("en-IN", { maximumFractionDigits: 2 })
      : String(value);

/**
 * AF3: a chart or table from an answer. The chart is the server's cleaned SVG shown as an image
 * (never put into the page, so nothing in it can run); the table is the rows the code gave; each
 * bot it shows has an Open link to that bot's screen.
 */
export const CopilotAnalysisCard: React.FC<{ analysis: AssistantCopilotAnalysis }> = ({
  analysis,
}) => {
  const title = labelOf(analysis.title || analysis.name);
  const opens = (analysis.opens ?? []).filter(o => OPEN_PATH.test(o.open));
  const total = analysis.total_rows ?? analysis.rows.length;
  return (
    <figure
      className="ds-type-body-compact ally-copilot__card ally-copilot__analysis"
      data-testid="copilot-analysis"
    >
      <figcaption className="ally-copilot__analysis-title">{title}</figcaption>
      {analysis.kind === "chart" && analysis.svg ? (
        <img
          className="ally-copilot__analysis-chart"
          src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(analysis.svg)}`}
          alt={S.chartAlt.replace("{title}", title)}
        />
      ) : null}
      {analysis.kind === "table" && analysis.rows.length > 0 ? (
        <div className="ally-copilot__analysis-scroll">
          <table className="ds-type-body-compact ally-copilot__analysis-table">
            <thead>
              <tr>
                {analysis.columns.map(c => (
                  <th key={c} scope="col">
                    {labelOf(c)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {analysis.rows.map((row, i) => (
                <tr key={i}>
                  {row.map((cell, j) => (
                    <td key={j}>{cellOf(cell)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      {analysis.kind === "table" && total > analysis.rows.length ? (
        <p className="ds-type-caption ally-copilot__analysis-note">
          {S.firstRows
            .replace("{shown}", String(analysis.rows.length))
            .replace("{total}", String(total))}
        </p>
      ) : null}
      {opens.length > 0 ? (
        <ul className="ds-type-caption ally-copilot__analysis-opens">
          {opens.map(o => (
            <li key={o.open}>
              <span>{o.bot}</span>{" "}
              <Link to={o.open} data-testid="copilot-analysis-open">
                {S.open}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </figure>
  );
};
