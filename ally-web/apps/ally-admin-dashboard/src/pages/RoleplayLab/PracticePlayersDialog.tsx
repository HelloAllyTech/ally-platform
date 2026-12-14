import React, { useState } from "react";

import { Checkbox, CheckboxGroup, Modal, Select, SelectItem } from "@ally-ui-mono/ui-shared";
import {
  useStartRoleplayLabPracticeRunsMutation,
  type RoleplayLabPracticePlayer,
  type RoleplayLabRoleplay,
} from "@api";
import { en } from "@constants";

import { defaultPracticeTicks, practiceRunsPayload, practiceStartError } from "./labRuns";

const RUNS_EACH = [1, 2, 3];

interface PracticePlayersDialogProps {
  roleplay: RoleplayLabRoleplay;
  /** The catalog's practice players, in its order. */
  players: RoleplayLabPracticePlayer[];
  onClose: () => void;
}

/**
 * Start practice players on one roleplay: AI counselors that play it by text, each in a set style.
 * ally-be records one run per player per "runs each" and the worker plays them in the background;
 * each appears under Runs, marked Practice, once its log arrives.
 */
export const PracticePlayersDialog: React.FC<PracticePlayersDialogProps> = ({
  roleplay,
  players,
  onClose,
}) => {
  const t = en.roleplayLab.practice;
  const [startPractice, { isLoading }] = useStartRoleplayLabPracticeRunsMutation();
  const [ticked, setTicked] = useState(() => defaultPracticeTicks(players));
  const [runsEach, setRunsEach] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [startedRefs, setStartedRefs] = useState<string[] | null>(null);

  const start = async () => {
    const body = practiceRunsPayload({ roleplayId: roleplay.id, players, ticked, runsEach });
    if (!body) {
      setError(t.needsPlayer);
      return;
    }
    try {
      const result = await startPractice(body).unwrap();
      setStartedRefs(result.runs.map(run => run.runRef));
      setError(null);
    } catch (caught) {
      setError(practiceStartError(caught, t.failed));
    }
  };

  const toggle = (key: string, checked: boolean) => {
    setTicked(prev => (checked ? [...prev, key] : prev.filter(k => k !== key)));
    setError(null);
  };

  return (
    <Modal
      open
      size="sm"
      modalHeading={t.title}
      primaryButtonText={startedRefs ? t.done : isLoading ? t.starting : t.start}
      secondaryButtonText={startedRefs ? undefined : t.cancel}
      primaryButtonDisabled={isLoading}
      onRequestClose={onClose}
      onSecondarySubmit={onClose}
      onRequestSubmit={startedRefs ? onClose : () => void start()}
    >
      <div className="flex flex-col gap-4">
        <p className="text-sm text-typography-700">{t.intro}</p>
        {startedRefs ? (
          <p
            role="status"
            className="rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800"
          >
            {t.started(startedRefs)}
          </p>
        ) : (
          <>
            <CheckboxGroup legendText={t.players}>
              {players.map(player => (
                <Checkbox
                  key={player.key}
                  id={`lab-practice-${roleplay.id}-${player.key}`}
                  labelText={player.name}
                  helperText={player.style}
                  checked={ticked.includes(player.key)}
                  onChange={(_event: unknown, { checked }: { checked: boolean }) =>
                    toggle(player.key, checked)
                  }
                />
              ))}
            </CheckboxGroup>
            <div className="w-32">
              <Select
                id={`lab-practice-${roleplay.id}-runs-each`}
                labelText={t.runsEach}
                value={String(runsEach)}
                onChange={(event: React.ChangeEvent<HTMLSelectElement>) =>
                  setRunsEach(Number(event.target.value))
                }
              >
                {RUNS_EACH.map(n => (
                  <SelectItem key={n} value={String(n)} text={String(n)} />
                ))}
              </Select>
            </div>
            {error && (
              <p role="alert" className="text-sm text-destructive-700">
                {error}
              </p>
            )}
          </>
        )}
      </div>
    </Modal>
  );
};
