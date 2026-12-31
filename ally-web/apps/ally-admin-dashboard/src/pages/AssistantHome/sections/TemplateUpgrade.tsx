import React, { useState } from "react";

import { Button, RadioGroup } from "@ally-ui-mono/design-system";
import { useApplyTemplateUpgradeMutation, useGetTemplateUpgradeQuery } from "@api";
import type { TemplateUpgradeChange, TemplateUpgradeChoices, TemplateUpgradeResult } from "@types";

import { fill } from "../copy";
import { SS1_COPY } from "../copy/ss1";
import { Group } from "../fields";

const c = SS1_COPY.upgrade;

/** A part's value in words: texts as written, a script by its title, lists by how many. */
export function upgradeValue(change: TemplateUpgradeChange, value: unknown): string {
  if (value == null || value === "" || (Array.isArray(value) && !value.length)) return c.none;
  switch (change.part) {
    case "purpose":
      return value === "session" ? c.purposeSession : String(value);
    case "session": {
      const script = value as { title?: string; steps?: unknown[] };
      return fill(c.sessionValue, { title: script.title ?? "", n: script.steps?.length ?? 0 });
    }
    case "alwaysRead":
      return fill(c.documents, { n: (value as unknown[]).length });
    case "extraNever":
      return (value as string[]).join("\n");
    default:
      return String(value);
  }
}

/**
 * SS1 S10, on the Overview: an assistant set up from a single-session template before guided
 * sessions can take the guided version in one go. Each part it would change is listed beside the
 * new text; a part the owner changed is theirs to keep or replace (kept unless they choose). Drawn
 * only when the server offers an upgrade, so nothing shows for any other assistant.
 */
export const TemplateUpgrade: React.FC<{ botId: string; live: boolean }> = ({ botId, live }) => {
  const { data } = useGetTemplateUpgradeQuery(botId);
  const [apply, state] = useApplyTemplateUpgradeMutation();
  const [open, setOpen] = useState(false);
  const [choices, setChoices] = useState<TemplateUpgradeChoices>({});
  const [result, setResult] = useState<TemplateUpgradeResult | null>(null);
  const [error, setError] = useState(false);

  if (result) return <UpgradeDone result={result} live={live} />;
  if (!data?.available || !Array.isArray(data.changes)) return null;

  const upgrade = async () => {
    setError(false);
    try {
      setResult(await apply({ id: botId, choices }).unwrap());
    } catch {
      setError(true);
    }
  };

  return (
    <Group
      title={fill(c.title, { template: data.template.name })}
      testId="template-upgrade"
      block="template-upgrade"
    >
      <p className="ds-type-body text-ds-ink-2">{c.body}</p>
      {!open ? (
        <Button variant="secondary" type="button" onClick={() => setOpen(true)}>
          {c.see}
        </Button>
      ) : (
        <>
          <ul className="ally-home__upgrade" aria-label={c.willChange}>
            {data.changes.map(change => (
              <li key={change.part} data-testid={`upgrade-${change.part}`}>
                <p className="ds-type-body text-ds-ink-2 ally-home__strong">{change.label}</p>
                {change.edited ? (
                  <>
                    <span className="ds-type-label">{c.edited}</span>
                    <RadioGroup
                      label={c.edited}
                      value={choices[change.part] === "new" ? "new" : "keep"}
                      options={[
                        {
                          value: "keep",
                          label: c.keepMine,
                          description: upgradeValue(change, change.current),
                        },
                        {
                          value: "new",
                          label: c.useNew,
                          description: upgradeValue(change, change.next),
                        },
                      ]}
                      onValueChange={value =>
                        setChoices(now => ({
                          ...now,
                          [change.part]: value === "new" ? "new" : "keep",
                        }))
                      }
                    />
                  </>
                ) : (
                  <Before change={change} />
                )}
              </li>
            ))}
          </ul>
          {data.checkups.add > 0 && (
            <p className="ds-type-body-compact text-ds-muted">
              {fill(c.checkups, { add: data.checkups.add })}
              {data.checkups.pause > 0 && (
                <> {fill(c.checkupsPaused, { pause: data.checkups.pause })}</>
              )}
            </p>
          )}
          {data.notes.map(note => (
            <p key={note} className="ds-type-body-compact text-ds-muted">
              {note}
            </p>
          ))}
          <p className="ds-type-body-compact text-ds-muted">{live ? c.waits : c.undo}</p>
          {error && (
            <p className="ds-type-body-compact text-ds-muted" role="alert">
              {c.error}
            </p>
          )}
          <div className="ally-home__row">
            <Button
              variant="primary"
              type="button"
              disabled={state.isLoading}
              onClick={() => void upgrade()}
            >
              {state.isLoading ? c.applying : c.apply}
            </Button>
            <Button variant="secondary" type="button" onClick={() => setOpen(false)}>
              {c.cancel}
            </Button>
          </div>
        </>
      )}
    </Group>
  );
};

const Before: React.FC<{ change: TemplateUpgradeChange }> = ({ change }) => (
  <dl className="ds-type-body-compact text-ds-muted ally-home__upgrade-compare">
    <dt>{c.now}</dt>
    <dd>{upgradeValue(change, change.current)}</dd>
    <dt>{c.next}</dt>
    <dd>{upgradeValue(change, change.next)}</dd>
  </dl>
);

const UpgradeDone: React.FC<{ result: TemplateUpgradeResult; live: boolean }> = ({
  result,
  live,
}) => (
  <Group testId="template-upgrade-done">
    <p className="ds-type-body text-ds-ink-2" role="status">
      {live ? c.doneWaiting : c.done}
    </p>
    {result.failed.length > 0 && (
      <p className="ds-type-body-compact text-ds-muted" role="alert">
        {fill(c.failed, { parts: result.failed.map(f => f.label).join(", ") })}
      </p>
    )}
    {result.upgraded && (
      <p className="ds-type-body-compact text-ds-muted">
        {result.checkups.runId ? c.checkupRunning : c.checkupNotRun}
      </p>
    )}
  </Group>
);
