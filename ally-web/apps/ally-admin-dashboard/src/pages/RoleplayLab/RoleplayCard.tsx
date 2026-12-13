import React from "react";

import { Button, Tag } from "@ally-ui-mono/ui-shared";
import type { RoleplayLabRoleplay } from "@api";
import { en } from "@constants";

import { CopyRef } from "./CopyRef";
import { humanize } from "./labProtocol";

interface RoleplayCardProps {
  roleplay: RoleplayLabRoleplay;
  disabled: boolean;
  onPlay: (roleplay: RoleplayLabRoleplay) => void;
  /** Open this roleplay's runs and feedback. */
  onSeeRuns: (code: string) => void;
  /** Open the shared ingredients it is built from. */
  onSeeIngredients: (code: string) => void;
}

/**
 * One roleplay in the catalog: its code, what it is, what it trains, its agents, the ingredients
 * it is built from, and Play.
 */
export const RoleplayCard: React.FC<RoleplayCardProps> = ({
  roleplay,
  disabled,
  onPlay,
  onSeeRuns,
  onSeeIngredients,
}) => {
  const t = en.roleplayLab;
  return (
    <article
      className="flex flex-col gap-3 rounded-lg border border-border-light p-4"
      aria-label={roleplay.title}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg text-typography-900 font-secondary">{roleplay.title}</h2>
            {roleplay.code && <CopyRef value={roleplay.code} help={t.codeHelp(roleplay.code)} />}
          </div>
          <p className="text-xs text-typography-500">{t.version(roleplay.version)}</p>
        </div>
        <Button kind="primary" size="md" disabled={disabled} onClick={() => onPlay(roleplay)}>
          {t.play}
        </Button>
      </div>
      <p className="text-sm text-typography-700 max-w-[80ch]">{roleplay.summary}</p>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-typography-500">{t.trains}</span>
        {roleplay.trains.map(skill => (
          <Tag key={skill} type="gray" size="sm">
            {humanize(skill)}
          </Tag>
        ))}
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
