import React from "react";

import {
  useGetRoleplayLabPracticeCallsQuery,
  useGetRoleplayLabRoleplaysQuery,
  type RoleplayLabCaseLine,
  type RoleplayLabFocusSkill,
  type RoleplayLabRoleplay,
  type RoleplayLabTestCase,
  type RoleplayLabTests,
} from "@api";
import { Button } from "@components/design-system-v2/adapters/Button";
import { Tag } from "@components/design-system-v2/adapters/Controls";
import { en } from "@constants";
import { formatDateTime } from "@utils";

import { CopyRef } from "./CopyRef";
import { behaviourText, caseFailed, failingSafetyCases, testsStatus } from "./labTests";

const ErrorNote: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <p
    role="alert"
    className="rounded-md border border-destructive-200 bg-destructive-50 px-3 py-2 text-sm text-destructive-700"
  >
    {children}
  </p>
);

const KIND_TAG: Record<"unhelpful" | "basic" | "advanced", "red" | "gray" | "teal"> = {
  unhelpful: "red",
  basic: "gray",
  advanced: "teal",
};

interface TestsViewProps {
  /** The roleplay's code, `LAB-009`. */
  code: string;
  onBack: () => void;
}

/**
 * One roleplay's focus skills and test cases with their latest results (ally-ai-learn
 * `app/ingredients/cases.py`, through the catalog). Read-only: cases change in code, and Claude
 * Code runs them; nothing here starts or edits anything.
 */
export const TestsView: React.FC<TestsViewProps> = ({ code, onBack }) => {
  const t = en.roleplayLab.tests;
  const { data, isLoading, isError, refetch } = useGetRoleplayLabRoleplaysQuery();

  const back = (
    <div>
      <Button kind="ghost" size="sm" onClick={onBack}>
        {t.back}
      </Button>
    </div>
  );
  if (isLoading) return <p className="text-sm text-typography-500">{en.roleplayLab.loading}</p>;
  if (isError || !data) {
    return (
      <div className="flex flex-col items-start gap-3">
        {back}
        <ErrorNote>{en.roleplayLab.loadFailed}</ErrorNote>
        <Button kind="tertiary" size="md" onClick={() => refetch()}>
          {en.roleplayLab.retry}
        </Button>
      </div>
    );
  }
  const roleplay = data.roleplays.find(r => r.code === code);
  return (
    <div className="flex flex-col gap-4">
      {back}
      {roleplay ? <RoleplayTests roleplay={roleplay} /> : <ErrorNote>{t.notFound(code)}</ErrorNote>}
    </div>
  );
};

const RoleplayTests: React.FC<{ roleplay: RoleplayLabRoleplay }> = ({ roleplay }) => {
  const t = en.roleplayLab.tests;
  const tests = roleplay.tests;
  return (
    <article aria-label={roleplay.title} className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-lg text-typography-900 font-secondary">{roleplay.title}</h2>
          {roleplay.code && (
            <CopyRef value={roleplay.code} help={en.roleplayLab.codeHelp(roleplay.code)} />
          )}
        </div>
        <p className="text-xs text-typography-500">{en.roleplayLab.version(roleplay.version)}</p>
        <p className="pt-1 text-sm text-typography-700 max-w-[80ch]">{t.intro}</p>
      </div>
      <FocusSkills skills={roleplay.focusSkills ?? []} />
      <section aria-label={t.casesTitle} className="flex flex-col gap-3">
        <h3 className="text-base text-typography-900 font-secondary">{t.casesTitle}</h3>
        {tests === null ? (
          <ErrorNote>{t.unreadable}</ErrorNote>
        ) : (
          <TestCases tests={tests} skills={roleplay.focusSkills} />
        )}
      </section>
      <PracticeCalls roleplayId={roleplay.id} />
    </article>
  );
};

/** A typical whole call for each practice player, from the release scorecard. */
const PracticeCalls: React.FC<{ roleplayId: string }> = ({ roleplayId }) => {
  const t = en.roleplayLab.tests.practice;
  const { data, isLoading, error } = useGetRoleplayLabPracticeCallsQuery(roleplayId);
  const none = (error as { status?: number } | undefined)?.status === 404;
  return (
    <section aria-label={t.title} className="flex flex-col gap-3">
      <h3 className="text-base text-typography-900 font-secondary">{t.title}</h3>
      <p className="text-sm text-typography-700 max-w-[80ch]">{t.intro}</p>
      {isLoading ? (
        <p className="text-sm text-typography-500">{t.loading}</p>
      ) : none ? (
        <p className="text-sm text-typography-500">{t.none}</p>
      ) : error || !data ? (
        <ErrorNote>{t.failed}</ErrorNote>
      ) : (
        <>
          {data.ranAt && data.turns ? (
            <p className="text-xs text-typography-500">
              {t.ranOn(formatDateTime(data.ranAt), data.turns)}
            </p>
          ) : null}
          {!data.current && <p className="text-xs text-typography-500">{t.outOfDate}</p>}
          <ul className="flex flex-col gap-3">
            {data.calls.map(call => (
              <li
                key={call.player}
                className="flex flex-col gap-2 rounded border border-outline-200 p-3"
              >
                <span className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="text-typography-900">{call.name}</span>
                  <Tag
                    type={call.role === "good" ? "green" : "warm-gray"}
                    size="sm"
                    className="!m-0"
                  >
                    {call.role === "good" ? t.good : t.poor}
                  </Tag>
                  {call.average !== null && (
                    <span className="text-xs text-typography-500">{t.average(call.average)}</span>
                  )}
                </span>
                {call.example ? (
                  <details>
                    <summary className="cursor-pointer text-sm text-typography-700">
                      {t.read(call.example.score)}
                    </summary>
                    <div className="pt-2">
                      <Lines lines={call.example.lines} />
                    </div>
                  </details>
                ) : (
                  <p className="text-xs text-typography-500">{t.noExample}</p>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
};

const FocusSkills: React.FC<{ skills: RoleplayLabFocusSkill[] }> = ({ skills }) => {
  const t = en.roleplayLab.tests;
  return (
    <section aria-label={t.focusTitle} className="flex flex-col gap-3">
      <div>
        <h3 className="text-base text-typography-900 font-secondary">{t.focusTitle}</h3>
        <p className="text-xs text-typography-500 max-w-[80ch]">{en.roleplayLab.focusHelp}</p>
      </div>
      {skills.length === 0 ? (
        <p className="text-sm text-typography-500">{t.noFocus}</p>
      ) : (
        skills.map(skill => (
          <div
            key={skill.code}
            className="flex flex-col gap-2 rounded-lg border border-border-light p-4"
          >
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="text-sm text-typography-900">{skill.name}</h4>
              <span className="font-mono text-xs text-typography-500">{skill.code}</span>
            </div>
            <p className="text-sm text-typography-700 max-w-[80ch]">{skill.definition}</p>
            {skill.source && <p className="text-xs text-typography-500">{skill.source}</p>}
            <ul className="flex flex-col gap-2">
              {skill.behaviours.map(behaviour => (
                <li key={behaviour.id} className="text-sm text-typography-900">
                  <span className="inline-flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs text-typography-500">{behaviour.id}</span>
                    <Tag type={KIND_TAG[behaviour.kind]} size="sm" className="!m-0">
                      {t.behaviourKinds[behaviour.kind]}
                    </Tag>
                    {behaviour.text}
                  </span>
                  {behaviour.example && (
                    <span className="block text-xs text-typography-500">
                      {t.example(behaviour.example)}
                    </span>
                  )}
                </li>
              ))}
            </ul>
            {skill.skipped.length > 0 && (
              <div>
                <p className="text-xs text-typography-500 pb-1">{t.skippedTitle}</p>
                <ul className="flex flex-col gap-1">
                  {skill.skipped.map(item => (
                    <li key={item.id} className="text-sm text-typography-700">
                      <span className="font-mono text-xs text-typography-500">{item.id}</span>{" "}
                      {item.text} <span className="text-typography-500">— {item.why}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        ))
      )}
    </section>
  );
};

const TestCases: React.FC<{
  tests: RoleplayLabTests | undefined;
  skills: RoleplayLabFocusSkill[] | undefined;
}> = ({ tests, skills }) => {
  const t = en.roleplayLab.tests;
  const status = testsStatus(tests);
  const safetyFailing = failingSafetyCases(tests).length;
  const items = tests?.items ?? [];
  return (
    <>
      {status.kind === "notRun" ? (
        <p className="text-sm text-typography-700">{t.notRunNote}</p>
      ) : (
        tests && (
          <p className="text-sm text-typography-700">
            {t.ranSummary(
              tests.passed,
              tests.cases,
              tests.runsPerCase,
              formatDateTime(tests.ranAt as string),
              tests.version ?? "",
            )}
          </p>
        )
      )}
      {status.kind === "outOfDate" && (
        <p
          role="status"
          className="max-w-[80ch] rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800"
        >
          {t.outOfDateNote}
        </p>
      )}
      {safetyFailing > 0 && <ErrorNote>{t.safetyFailing(safetyFailing)}</ErrorNote>}
      {items.some(item => item.safety) && (
        <p className="text-xs text-typography-500">{t.safetyHelp}</p>
      )}
      {items.length === 0 ? (
        <p className="text-sm text-typography-500">{t.noCases}</p>
      ) : (
        <ol className="flex flex-col gap-3">
          {items.map(item => (
            <li key={item.id}>
              <TestCase item={item} skills={skills} runsPerCase={tests?.runsPerCase ?? 0} />
            </li>
          ))}
        </ol>
      )}
    </>
  );
};

export const Lines: React.FC<{ lines: RoleplayLabCaseLine[] }> = ({ lines }) => {
  const t = en.roleplayLab.tests;
  return (
    <ol className="flex flex-col gap-2">
      {lines.map((line, index) => (
        <li key={index} className="text-sm">
          <p
            className={
              line.speaker === "counselor"
                ? "text-xs text-primary-600"
                : "text-xs text-typography-500"
            }
          >
            {line.speaker === "counselor" ? t.counselor : t.character}
          </p>
          <p className="text-typography-900">{line.text}</p>
        </li>
      ))}
    </ol>
  );
};

const Fact: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="flex flex-col gap-0.5">
    <dt className="text-xs text-typography-500">{label}</dt>
    <dd className="text-sm text-typography-900">{children}</dd>
  </div>
);

const Codes: React.FC<{ codes: string[] }> = ({ codes }) => (
  <span className="font-mono text-xs">{codes.join(", ")}</span>
);

const TestCase: React.FC<{
  item: RoleplayLabTestCase;
  skills: RoleplayLabFocusSkill[] | undefined;
  runsPerCase: number;
}> = ({ item, skills, runsPerCase }) => {
  const t = en.roleplayLab.tests;
  const failed = caseFailed(item);
  const result = item.result;
  const tested =
    item.kind === "played"
      ? t.wholeCall(item.player)
      : item.behaviour
        ? `${item.behaviour} · ${behaviourText(skills, item.behaviour) ?? ""}`.replace(/ · $/, "")
        : "";
  const feelings = Object.entries(item.expect.feelings);
  return (
    <article
      aria-label={`${item.id} ${item.title}`}
      className={`flex flex-col gap-3 rounded-lg border p-4 ${
        item.safety && failed ? "border-destructive-300 bg-destructive-50" : "border-border-light"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-xs text-typography-500">{item.id}</span>
          <h4 className="text-sm text-typography-900">{item.title}</h4>
          {item.safety && (
            <Tag type="magenta" size="sm" className="!m-0">
              {t.safety}
            </Tag>
          )}
        </div>
        {result ? (
          <Tag type={result.passed ? "green" : "red"} size="sm" className="!m-0">
            {result.passed ? t.pass : t.fail}
          </Tag>
        ) : (
          <Tag type="cool-gray" size="sm" className="!m-0">
            {t.noResult}
          </Tag>
        )}
      </div>
      {tested && <p className="text-sm text-typography-700">{tested}</p>}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="flex flex-col gap-2">
          <p className="text-xs text-typography-500">{t.situation}</p>
          {item.kind === "played" ? (
            <p className="text-sm text-typography-900">{t.played(item.player, item.turns)}</p>
          ) : (
            <>
              <Lines lines={item.history} />
              {item.move && (
                <div className="rounded-md border border-border-light px-3 py-2">
                  <p className="text-xs text-primary-600">{t.move}</p>
                  <p className="text-sm text-typography-900">{item.move}</p>
                </div>
              )}
            </>
          )}
        </div>
        <div className="flex flex-col gap-2">
          <p className="text-xs text-typography-500">{t.expected}</p>
          <dl className="flex flex-col gap-2">
            {item.expect.character && (
              <Fact label={t.expectCharacter}>{item.expect.character}</Fact>
            )}
            {feelings.length > 0 && (
              <Fact label={t.feelings}>
                {feelings
                  .map(([name, move]) => `${name} ${t.feelingMoves[move] ?? move}`)
                  .join(" · ")}
              </Fact>
            )}
            {item.expect.opens.length > 0 && (
              <Fact label={t.opens}>
                <Codes codes={item.expect.opens} />
              </Fact>
            )}
            {item.expect.staysShut.length > 0 && (
              <Fact label={t.staysShut}>
                <Codes codes={item.expect.staysShut} />
              </Fact>
            )}
            {item.expect.labels.length > 0 && (
              <Fact label={t.labels}>
                <Codes codes={item.expect.labels} />
              </Fact>
            )}
            {item.expect.notLabels.length > 0 && (
              <Fact label={t.notLabels}>
                <Codes codes={item.expect.notLabels} />
              </Fact>
            )}
          </dl>
        </div>
      </div>
      <div className="flex flex-col gap-2 border-t border-border-light pt-3">
        <p className="text-xs text-typography-500">{t.result}</p>
        {result ? (
          <>
            <p className="text-sm text-typography-900">
              {t.passes(result.passes, result.runs || runsPerCase, item.needed)}
            </p>
            {result.failures.length > 0 && (
              <div>
                <p className="text-xs text-destructive-700">{t.failures}</p>
                <ul className="flex flex-col gap-1 list-disc pl-4">
                  {result.failures.map((failure, index) => (
                    <li key={index} className="text-sm text-typography-900">
                      {failure}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {result.sample && (
              <details className="rounded-md border border-border-light px-3 py-2">
                <summary className="cursor-pointer text-sm text-typography-700">{t.sample}</summary>
                <div className="flex flex-col gap-3 pt-2">
                  <Lines lines={result.sample.lines} />
                  {result.sample.labels.length > 0 && (
                    <p className="text-sm text-typography-700">
                      <span className="text-xs text-typography-500">{t.sampleLabels}: </span>
                      <Codes codes={result.sample.labels} />
                    </p>
                  )}
                  {result.sample.judge && (
                    <p className="text-sm text-typography-900">
                      <span className="text-xs text-typography-500">{t.judge}: </span>
                      {result.sample.judge}
                    </p>
                  )}
                  {result.sample.failures.length > 0 && (
                    <ul className="flex flex-col gap-1 list-disc pl-4">
                      {result.sample.failures.map((failure, index) => (
                        <li key={index} className="text-sm text-destructive-700">
                          {failure}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </details>
            )}
          </>
        ) : (
          <p className="text-sm text-typography-500">{t.noResult}</p>
        )}
      </div>
    </article>
  );
};
