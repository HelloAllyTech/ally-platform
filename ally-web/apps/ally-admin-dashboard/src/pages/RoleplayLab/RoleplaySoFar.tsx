import React from "react";

import { Button as DsButton } from "@ally-ui-mono/design-system";
import { useGetRoleplayLabBuildPreviewQuery, type BuildPreview } from "@api";
import { TooltipIcon } from "@assets";
import { Tooltip } from "@components/design-system-v2/adapters/Controls";
import { en } from "@constants";

const Help: React.FC<{ label: string }> = ({ label }) => (
  <Tooltip label={label} align="top">
    <DsButton variant="ghost" size="sm" iconOnly aria-label={label} icon={<TooltipIcon />} />
  </Tooltip>
);

const Heading: React.FC<{ children: React.ReactNode; help?: string }> = ({ children, help }) => (
  <h4 className="flex items-center gap-1 text-xs font-semibold text-typography-500">
    {children}
    {help && <Help label={help} />}
  </h4>
);

type Test = NonNullable<BuildPreview["tests"]>[number];

const TestLine: React.FC<{ test: Test }> = ({ test }) => {
  const t = en.roleplayLab.build.soFar;
  const r = test.result;
  const mark = !r ? "○" : r.passed ? "✓" : "✕";
  const tone = !r ? "text-typography-400" : r.passed ? "text-success-700" : "text-destructive-700";
  return (
    <li className="flex items-start gap-2" data-passed={r ? String(r.passed) : "none"}>
      <span aria-hidden className={`w-3 font-semibold ${tone}`}>
        {mark}
      </span>
      <span className="flex flex-col">
        <span className="text-typography-900">{test.title}</span>
        <span className="text-xs text-typography-500">
          {r ? t.testPasses(r.passes, r.runs) : t.notRun}
        </span>
      </span>
    </li>
  );
};

/** What a build's roleplay looks like so far, beside the chat that shapes it. Read-only. */
export const RoleplaySoFarView: React.FC<{ preview: BuildPreview | undefined }> = ({ preview }) => {
  const t = en.roleplayLab.build.soFar;
  if (!preview?.title) {
    return <p className="text-typography-500">{preview?.problems?.[0] ?? t.notYet}</p>;
  }
  const tests = preview.tests ?? [];
  const own = tests.filter(test => !test.standard);
  const standard = tests.filter(test => test.standard);
  return (
    <div className="flex flex-col gap-4">
      {preview.stale && (
        <p role="status" className="text-xs text-typography-500">
          {t.updating}
        </p>
      )}
      <div className="flex items-start gap-3">
        {preview.portrait && (
          <img
            src={preview.portrait}
            alt=""
            className="h-14 w-14 shrink-0 rounded-full object-cover"
          />
        )}
        <div className="flex flex-col gap-1">
          <p className="font-semibold text-typography-900">{preview.title}</p>
          <p className="text-xs text-typography-500">
            <span className="font-mono">{preview.code}</span>
            {preview.version ? ` · ${preview.version}` : ""}
          </p>
        </div>
      </div>
      {preview.summary && <p className="text-typography-900">{preview.summary}</p>}

      {(preview.focusSkills ?? []).length > 0 && (
        <div className="flex flex-col gap-1">
          <Heading>{t.focusSkills}</Heading>
          <ul className="flex flex-wrap gap-1">
            {preview.focusSkills?.map(skill => (
              <li
                key={skill.code}
                title={skill.definition}
                className="rounded-full bg-neutral-100 px-2 py-0.5 text-xs"
              >
                <span className="font-mono">{skill.code}</span> · {skill.name}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex flex-col gap-1">
        <Heading help={t.secretsHelp}>{t.secrets}</Heading>
        {(preview.secrets ?? []).length === 0 ? (
          <p className="text-typography-500">{t.noSecrets}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {preview.secrets?.map(secret => (
              <li key={secret.title}>
                <details>
                  <summary className="cursor-pointer text-typography-900">{secret.title}</summary>
                  <p className="pt-1 text-xs text-typography-700 whitespace-pre-wrap">
                    {secret.content}
                  </p>
                </details>
                <span className="text-xs text-typography-500">{t.opensAt(secret.unlocksAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="flex flex-col gap-1">
        <Heading>{t.twists}</Heading>
        {(preview.twists ?? []).length === 0 ? (
          <p className="text-typography-500">{t.noTwists}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {preview.twists?.map(twist => (
              <li key={twist.title}>
                <details>
                  <summary className="cursor-pointer text-typography-900">{twist.title}</summary>
                  <p className="pt-1 text-xs text-typography-700 whitespace-pre-wrap">
                    {twist.thought}
                  </p>
                </details>
                <span className="text-xs text-typography-500">{t.twistAfter(twist.afterTurn)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {preview.story && (
        <details>
          <summary className="cursor-pointer text-xs font-semibold text-typography-500">
            {t.story}
          </summary>
          <p className="max-h-72 overflow-y-auto pt-1 text-xs text-typography-700 whitespace-pre-wrap">
            {preview.story}
          </p>
        </details>
      )}

      {(preview.cast ?? []).length > 0 && (
        <details>
          <summary className="cursor-pointer text-xs font-semibold text-typography-500">
            {t.agents}
          </summary>
          <ul className="flex flex-col gap-1 pt-1 text-xs">
            {preview.cast?.map(member => (
              <li key={member.name}>
                <span className="font-semibold text-typography-900">{member.name}</span>{" "}
                <span className="text-typography-700">{member.role}</span>
              </li>
            ))}
          </ul>
        </details>
      )}

      {tests.length > 0 && (
        <div className="flex flex-col gap-1">
          <Heading help={t.testsHelp}>{t.tests}</Heading>
          {preview.testsCurrent === false && own.some(test => test.result) && (
            <p className="text-xs text-typography-500">{t.resultsOld}</p>
          )}
          <ul className="flex flex-col gap-1.5">
            {own.map(test => (
              <TestLine key={test.id} test={test} />
            ))}
          </ul>
          {standard.length > 0 && (
            <details className="pt-1">
              <summary className="cursor-pointer text-xs text-typography-500">
                {t.standardChecks(
                  standard.filter(test => test.result?.passed).length,
                  standard.length,
                )}
              </summary>
              <ul className="flex flex-col gap-1.5 pt-1">
                {standard.map(test => (
                  <TestLine key={test.id} test={test} />
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
    </div>
  );
};

export const RoleplaySoFar: React.FC<{ id: string; sha: string | null | undefined }> = ({
  id,
  sha,
}) => {
  const t = en.roleplayLab.build.soFar;
  const { data } = useGetRoleplayLabBuildPreviewQuery({ id, sha: sha ?? "" }, { skip: !sha });
  return (
    <section aria-label={t.heading} className="flex flex-col gap-2">
      <h3 className="flex items-center gap-1 text-xs font-semibold text-typography-500">
        {t.heading} <Help label={t.help} />
      </h3>
      <RoleplaySoFarView preview={sha ? data : undefined} />
    </section>
  );
};
