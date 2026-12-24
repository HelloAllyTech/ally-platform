import React, { useState } from "react";

import { Button as DsButton } from "@ally-ui-mono/design-system";
import { useGetOnboardingMetricsQuery } from "@api";
import { SkeletonText } from "@components/design-system-v2/adapters/Feedback";

import { FLOW_COPY } from "../../Onboarding/flow/copy";

/** UX3 Part 2: the staff view of how setup goes. // COPY: needs approval */
const C = {
  title: "How setup goes",
  lede: "The new onboarding, over the last {days} days: where people stop, how long the first working answer and turning it on take, and how easy they said it was. Counts only.",
  started: "Setups started",
  firstAnswer: "Got a working answer in Try it",
  live: "Turned it on",
  toFirst: "Median minutes to a working answer",
  toLive: "Median minutes to on",
  ease: "How easy was that? (1–5)",
  easeOf: "{avg} from {n} answers",
  none: "Not yet",
  reached: "Reached each screen",
  failed: "Couldn't load the numbers. Refresh to try again.",
  days: { 7: "7 days", 30: "30 days", 90: "90 days" } as Record<number, string>,
} as const;

const fill = (text: string, values: Record<string, string | number>) =>
  text.replace(/\{(\w+)\}/g, (m, k: string) => (k in values ? String(values[k]) : m));

export const OnboardingMetricsPanel: React.FC = () => {
  const [days, setDays] = useState(30);
  const { data, isLoading, isError } = useGetOnboardingMetricsQuery(days);
  if (isLoading) return <SkeletonText paragraph lineCount={4} />;
  if (isError || !data) return <p className="aa__lede">{C.failed}</p>;
  const pct = (n: number) => (data.started ? `${Math.round((n / data.started) * 100)}%` : "–");
  const figure = (label: string, value: string, testId: string) => (
    <div className="aa-onboarding__figure" data-testid={testId}>
      <span className="aa-onboarding__value ds-type-h2">{value}</span>
      <span className="aa-onboarding__label ds-type-caption">{label}</span>
    </div>
  );
  return (
    <section className="aa-onboarding" data-testid="onboarding-metrics">
      <div className="aa-onboarding__head">
        <p className="aa__lede">{fill(C.lede, { days: data.days })}</p>
        <div role="group" aria-label={C.title} className="aa-onboarding__days">
          {[7, 30, 90].map(d => (
            <DsButton
              size="sm"
              variant={days === d ? "primary" : "secondary"}
              key={d}
              type="button"
              aria-pressed={days === d}
              onClick={() => setDays(d)}
            >
              {C.days[d]}
            </DsButton>
          ))}
        </div>
      </div>
      <div className="aa-onboarding__figures">
        {figure(C.started, String(data.started), "om-started")}
        {figure(C.firstAnswer, `${data.firstAnswer} · ${pct(data.firstAnswer)}`, "om-first")}
        {figure(C.live, `${data.live} · ${pct(data.live)}`, "om-live")}
        {figure(
          C.toFirst,
          data.minutesToFirstAnswer === null ? C.none : String(data.minutesToFirstAnswer),
          "om-to-first",
        )}
        {figure(
          C.toLive,
          data.minutesToLive === null ? C.none : String(data.minutesToLive),
          "om-to-live",
        )}
        {figure(
          C.ease,
          data.easeAverage === null
            ? C.none
            : fill(C.easeOf, { avg: data.easeAverage, n: data.easeAnswers }),
          "om-ease",
        )}
      </div>
      <h3 className="aa-onboarding__sub">{C.reached}</h3>
      <table className="aa-onboarding__table" data-testid="om-reached">
        <tbody>
          {data.reached.map((n, i) => (
            <tr key={i}>
              <th scope="row">
                {i + 1} · {FLOW_COPY.steps[i]}
              </th>
              <td>{n}</td>
              <td>{pct(n)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
};
