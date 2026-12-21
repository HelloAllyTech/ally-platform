import React, { useState } from "react";

import type { RoleplayLabRoleplay } from "@api";
import { Button } from "@components/design-system-v2/adapters/Button";
import { Tag } from "@components/design-system-v2/adapters/Controls";
import { en } from "@constants";

import { CopyRef } from "./CopyRef";
import { LabPortrait } from "./LabPortrait";
import { failingSafetyCases, testsStatus } from "./labTests";
import { VoicePicker } from "./VoicePicker";

interface RoleplayCardProps {
  roleplay: RoleplayLabRoleplay;
  disabled: boolean;
  onPlay: (roleplay: RoleplayLabRoleplay) => void;
  /** Open this roleplay's runs and feedback. */
  onSeeRuns: (code: string) => void;
  /** Open the shared ingredients it is built from. */
  onSeeIngredients: (code: string) => void;
  /** Open its focus skills and test cases, read-only. */
  onSeeTests: (code: string) => void;
}

/** "Tests: 9 of 10 pass", "Tests not run yet" or "Tests out of date". */
const testsLine = (roleplay: RoleplayLabRoleplay): string => {
  const t = en.roleplayLab.tests;
  const status = testsStatus(roleplay.tests);
  if (status.kind === "notRun") return t.notRun;
  if (status.kind === "outOfDate") return t.outOfDate;
  return t.summary(status.passed, status.cases);
};

/**
 * One roleplay in the catalog: its portrait and code, what it is, the micro skills it focuses on
 * and how its test cases did, its agents, the ingredients it is built from, its voice (open to
 * change), and Play.
 */
export const RoleplayCard: React.FC<RoleplayCardProps> = ({
  roleplay,
  disabled,
  onPlay,
  onSeeRuns,
  onSeeIngredients,
  onSeeTests,
}) => {
  const t = en.roleplayLab;
  const [voiceOpen, setVoiceOpen] = useState(false);
  const status = testsStatus(roleplay.tests);
  const safetyFailing = failingSafetyCases(roleplay.tests).length;
  // An older worker names the skills only by code.
  const skills =
    roleplay.focusSkills?.map(skill => ({ code: skill.code, name: skill.name })) ??
    (roleplay.focus ?? []).map(focus => ({ code: focus.skill, name: "" }));
  return (
    <article
      className="flex flex-col gap-3 rounded-lg border border-border-light p-4"
      aria-label={roleplay.title}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <LabPortrait roleplay={roleplay} size="sm" decorative />
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg text-typography-900 font-secondary">{roleplay.title}</h2>
              {roleplay.code && <CopyRef value={roleplay.code} help={t.codeHelp(roleplay.code)} />}
            </div>
            <p className="text-xs text-typography-500">{t.version(roleplay.version)}</p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button
            kind="ghost"
            size="md"
            aria-label={t.voice.openLabel(roleplay.title)}
            onClick={() => setVoiceOpen(true)}
          >
            {t.voice.open}
          </Button>
          <Button kind="primary" size="md" disabled={disabled} onClick={() => onPlay(roleplay)}>
            {t.play}
          </Button>
        </div>
      </div>
      {voiceOpen && <VoicePicker roleplay={roleplay} onClose={() => setVoiceOpen(false)} />}
      <p className="text-sm text-typography-700 max-w-[80ch]">{roleplay.summary}</p>
      {skills.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-typography-500">{t.focus}</span>
          {skills.map(skill => (
            <Tag key={skill.code} type="gray" size="sm">
              <span className="font-mono">{skill.code}</span>
              {skill.name && ` · ${skill.name}`}
            </Tag>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <span
          className={
            status.kind === "ran" && status.passed === status.cases
              ? "text-sm text-green-700"
              : status.kind === "outOfDate"
                ? "text-sm text-amber-700"
                : "text-sm text-typography-700"
          }
        >
          {testsLine(roleplay)}
        </span>
        {safetyFailing > 0 && (
          <Tag type="red" size="sm" className="!m-0">
            {t.tests.safetyFailing(safetyFailing)}
          </Tag>
        )}
        {roleplay.code && (
          <Button kind="ghost" size="sm" onClick={() => onSeeTests(roleplay.code as string)}>
            {t.tests.see}
          </Button>
        )}
      </div>
      <div>
        <p className="text-xs text-typography-500 pb-1">{t.cast}</p>
        <ul className="flex flex-col gap-1">
          {roleplay.cast.map(member => (
            <li key={member.name} className="text-sm text-typography-700">
              <span className="text-typography-900">{member.name}</span>
              <span className="text-typography-500"> · {t.lanes[member.lane]}</span> — {member.role}
            </li>
          ))}
        </ul>
      </div>
      <p className="text-xs text-typography-500">
        {t.budget(
          roleplay.budgets.first_audio_p95_s,
          roleplay.budgets.model_calls_per_learner_turn,
        )}
      </p>
      {roleplay.code && (
        <div className="flex flex-wrap items-center gap-3 border-t border-border-light pt-3">
          <span className="text-xs text-typography-500">
            {t.counts(
              roleplay.runCount ?? 0,
              roleplay.feedbackCount ?? 0,
              roleplay.commentCount ?? 0,
            )}
          </span>
          <Button kind="ghost" size="sm" onClick={() => onSeeRuns(roleplay.code as string)}>
            {t.seeRuns}
          </Button>
          {roleplay.ingredients?.length ? (
            <>
              <span className="text-xs text-typography-500">
                {t.builtFrom(roleplay.ingredients.length)}
              </span>
              <Button
                kind="ghost"
                size="sm"
                onClick={() => onSeeIngredients(roleplay.code as string)}
              >
                {t.seeIngredients}
              </Button>
            </>
          ) : null}
        </div>
      )}
    </article>
  );
};
