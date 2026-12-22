import React from "react";

import { useGetRoleplayLabWisdomQuery, type WisdomExperiment } from "@api";
import { Button } from "@components/design-system-v2/adapters/Button";
import { en } from "@constants";
import { formatDateTime } from "@utils";

const percent = (value: number | null) => (value === null ? "–" : `${Math.round(value * 100)}%`);

const Section: React.FC<{ title: string; help?: string; children: React.ReactNode }> = ({
  title,
  help,
  children,
}) => (
  <section className="flex flex-col gap-2" aria-label={title}>
    <h2 className="text-sm font-semibold text-typography-900">{title}</h2>
    {help && <p className="text-xs text-typography-500 max-w-[80ch]">{help}</p>}
    {children}
  </section>
);

const Empty: React.FC<{ text: string }> = ({ text }) => (
  <p className="text-sm text-typography-500">{text}</p>
);

const Experiments: React.FC<{ items: WisdomExperiment[]; empty: string }> = ({ items, empty }) => {
  const t = en.roleplayLab.wisdom;
  if (!items.length) return <Empty text={empty} />;
  return (
    <ul className="flex flex-col gap-2">
      {items.map(item => (
        <li key={item.ref} className="rounded-lg border border-border-light p-3 text-sm">
          <p className="text-xs text-typography-500">
            <span className="font-mono">{item.ref}</span> · {item.subject}
            {item.revision ? ` · ${item.revision}` : ""} ·{" "}
            {t.experimentMeta(item.runs, item.costUsd, item.at ? formatDateTime(item.at) : "")}
          </p>
          <p className="pt-1 text-typography-900 whitespace-pre-wrap">{item.verdict}</p>
        </li>
      ))}
    </ul>
  );
};

/**
 * The Lab's private wisdom store, read-only: lessons with their evidence and confidence, failures
 * by kind and the shared cases they propose, lines staff rated real, the skill observer's
 * agreement with staff labels, the judges' calibration, variants and benchmark rounds. Ratings
 * and labels are made in a run's conversation; Claude Code writes the rest.
 */
export const WisdomView: React.FC = () => {
  const t = en.roleplayLab.wisdom;
  const { data, isLoading, isError, refetch } = useGetRoleplayLabWisdomQuery();

  if (isLoading) return <p className="text-sm text-typography-500">{t.loading}</p>;
  if (isError || !data) {
    return (
      <div className="flex flex-col items-start gap-2">
        <p role="alert" className="text-sm text-destructive-700">
          {t.loadFailed}
        </p>
        <Button kind="tertiary" size="sm" onClick={() => void refetch()}>
          {en.roleplayLab.retry}
        </Button>
      </div>
    );
  }

  const kinds = Object.entries(data.failures.kinds);
  const gold = Object.entries(data.goldSet.behaviours);
  const judges = Object.entries(data.calibration.judges);
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <p className="text-sm text-typography-700 max-w-[80ch]">{t.intro}</p>
        <p className="text-xs text-typography-500">
          {t.counts(data.counts.ratings, data.counts.labels, data.revisions, data.briefs)}
        </p>
      </div>

      <Section title={t.lessonsTitle}>
        {data.lessons.length === 0 ? (
          <Empty text={t.lessonsEmpty} />
        ) : (
          <ul className="flex flex-col gap-2">
            {data.lessons.map(lesson => (
              <li key={lesson.ref} className="rounded-lg border border-border-light p-3">
                <p className="text-xs text-typography-500">
                  <span className="font-mono">{lesson.ref}</span> ·{" "}
                  {t.confidence(lesson.confidence)} ·{" "}
                  {t.evidence(lesson.evidence.for, lesson.evidence.against)}
                </p>
                <p className="pt-1 text-sm font-semibold text-typography-900">{lesson.title}</p>
                {lesson.fields.Do && (
                  <p className="text-sm text-typography-900">{lesson.fields.Do}</p>
                )}
                {lesson.recheck && (
                  <p className="pt-1 text-xs text-amber-700">{t.recheck(lesson.recheck)}</p>
                )}
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section
        title={t.failuresTitle}
        help={t.failuresWindow(data.failures.window.sinceDays, data.failures.window.failures)}
      >
        {kinds.length === 0 ? (
          <Empty text={t.failuresEmpty} />
        ) : (
          <ul className="flex flex-col gap-1 text-sm">
            {kinds.map(([kind, row]) => (
              <li key={kind}>
                <span className="font-semibold">{row.total}</span> ·{" "}
                {data.failureKinds[kind] ?? kind}{" "}
                <span className="text-xs text-typography-500">
                  (
                  {Object.entries(row.roleplays)
                    .map(([code, n]) => `${code} ${n}`)
                    .join(", ")}
                  )
                </span>
              </li>
            ))}
          </ul>
        )}
        {data.failures.sharedCaseProposals.length > 0 && (
          <div className="flex flex-col gap-1 pt-2">
            <h3 className="text-xs font-semibold text-typography-900">{t.proposalsTitle}</h3>
            <p className="text-xs text-typography-500">{t.proposalsHelp}</p>
            <ul className="text-sm">
              {data.failures.sharedCaseProposals.map(item => (
                <li key={item.suggestedId}>
                  {t.proposal(item.ingredient, item.kind, item.failures, item.roleplays.join(", "))}
                </li>
              ))}
            </ul>
          </div>
        )}
      </Section>

      <Section title={t.goldenTitle}>
        {data.goldenLines.length === 0 ? (
          <Empty text={t.goldenEmpty} />
        ) : (
          <ul className="flex flex-col gap-2">
            {data.goldenLines.map(line => (
              <li key={`${line.run}-${line.seq}`} className="text-sm">
                <p className="text-typography-900">“{line.text}”</p>
                <p className="text-xs text-typography-500">
                  <span className="font-mono">{line.run}</span>
                  {line.situation?.landed ? ` · ${line.situation.landed}` : ""}
                  {line.situation?.stage ? ` · ${line.situation.stage}` : ""}
                  {line.situation?.behaviours.length
                    ? ` · ${line.situation.behaviours.join(", ")}`
                    : ""}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title={t.goldTitle}>
        {gold.length === 0 ? (
          <Empty text={t.goldEmpty} />
        ) : (
          <table className="w-full max-w-[80ch] text-left text-sm">
            <thead className="text-xs text-typography-500">
              <tr>
                <th className="py-1 pr-3">{t.goldColumns.behaviour}</th>
                <th className="py-1 pr-3">{t.goldColumns.agreement}</th>
                <th className="py-1 pr-3">{t.goldColumns.kappa}</th>
                <th className="py-1 pr-3">{t.goldColumns.staffOnly}</th>
                <th className="py-1 pr-3">{t.goldColumns.observerOnly}</th>
              </tr>
            </thead>
            <tbody>
              {gold.map(([id, row]) => (
                <tr key={id} className="border-t border-border-light">
                  <td className="py-1 pr-3 font-mono">{id}</td>
                  <td className="py-1 pr-3">{row.tooFew ? t.tooFew : percent(row.agreement)}</td>
                  <td className="py-1 pr-3">{row.kappa === null ? "–" : row.kappa}</td>
                  <td className="py-1 pr-3">{row.staffOnly}</td>
                  <td className="py-1 pr-3">{row.otherOnly}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Section>

      <Section title={t.calibrationTitle}>
        {judges.length === 0 ? (
          <Empty text={t.calibrationEmpty} />
        ) : (
          <ul className="flex flex-col gap-1 text-sm">
            {judges.map(([judge, row]) => (
              <li key={judge}>
                <p>
                  {t.calibration(t.judgeNames[judge] ?? judge, row.status, row.lines, row.needed)}
                </p>
                <p className="text-xs text-typography-500">
                  {t.calibrationNumbers(row.agreement, row.catchesNotReal)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title={t.variantsTitle}>
        <Experiments items={data.variants} empty={t.variantsEmpty} />
      </Section>
      <Section title={t.benchmarksTitle}>
        <Experiments items={data.benchmarks} empty={t.benchmarksEmpty} />
      </Section>
    </div>
  );
};
