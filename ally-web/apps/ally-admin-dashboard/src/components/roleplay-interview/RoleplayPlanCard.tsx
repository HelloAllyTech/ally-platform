import React, { useState } from "react";

import { en } from "@constants";
import { RoleplayInterviewPlan, RoleplayInterviewPlanStateEdit } from "@types";

import { Button } from "../button";
import { ButtonVariant } from "../types";
import { RoleplayPlanStatesEditor } from "./RoleplayPlanStatesEditor";

interface RoleplayPlanCardProps {
  plan: RoleplayInterviewPlan;
  /** Absent once approved: the card is then a record. */
  onApprove?: () => void;
  approving?: boolean;
  approved?: boolean;
  /** The brief changed after this plan was drafted: shown, but it can't be approved as is. */
  outOfDate?: boolean;
  /** Edit the states on the card; resolves with the server's problems, or null once saved. */
  onSaveStates?: (states: RoleplayInterviewPlanStateEdit[]) => Promise<string[] | null>;
}

/**
 * The roleplay plan the trainer approves before anything is written (Course Copilot's blueprint,
 * for one roleplay): the character, the moments they must create, the states, what a pass looks
 * like and the supports for the mode. Changes are asked for in the chat.
 */
export const RoleplayPlanCard: React.FC<RoleplayPlanCardProps> = ({
  plan,
  onApprove,
  approving,
  approved,
  outOfDate,
  onSaveStates,
}) => {
  const s = en.roleplayInterview.plan;
  const [editingStates, setEditingStates] = useState(false);
  // Plans made before 2026-12-01 have no score ranges to edit.
  const canEditStates =
    Boolean(onSaveStates) &&
    !approved &&
    plan.states.every(st => st.scoreLower !== undefined && st.scoreUpper !== undefined);
  const supports = [
    plan.supports?.remindersEnabled && en.agentBuilderMode.supports.reminders,
    plan.supports?.currentState && en.agentBuilderMode.supports.stateVisible,
    plan.supports?.supervisorNotesEnabled && en.agentBuilderMode.supports.supervisorNotes,
  ].filter(Boolean) as string[];
  return (
    <section
      className="w-full rounded-md border border-primary-200 bg-white p-4 text-sm"
      data-testid="roleplay-plan"
    >
      <p className="text-xs uppercase tracking-wide text-typography-500">
        {s.heading(plan.version)}
      </p>
      <h3 className="mt-1 text-base font-medium text-typography-900">{plan.title}</h3>
      {plan.scenario && (
        <p className="mt-1 text-typography-800" data-testid="plan-scenario">
          {plan.scenario}
        </p>
      )}

      <div className="mt-3 flex flex-col gap-3">
        <div>
          <h4 className="font-medium text-typography-900">
            {plan.characterSheet.name}
            {(plan.characterSheet.age || plan.characterSheet.gender) && (
              <span className="font-normal text-typography-500">
                {" "}
                · {s.identity(plan.characterSheet.age, plan.characterSheet.gender)}
              </span>
            )}
          </h4>
          <p className="text-typography-800">{plan.characterSheet.summary}</p>
          <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
            <dt className="text-typography-500">{s.hides}</dt>
            <dd className="text-typography-800">{plan.characterSheet.hides}</dd>
            <dt className="text-typography-500">{s.opensUpWhen}</dt>
            <dd className="text-typography-800">{plan.characterSheet.opensUpWhen}</dd>
            <dt className="text-typography-500">{s.speaks}</dt>
            <dd className="text-typography-800">{plan.characterSheet.speaks}</dd>
          </dl>
        </div>

        {plan.roleplayType && (
          <p className="text-typography-800" data-testid="plan-type">
            <span className="font-medium">{s.type(plan.roleplayType.name)}</span>
            <span className="text-typography-600"> — {plan.roleplayType.reason}</span>
          </p>
        )}

        <div>
          <div className="flex items-center justify-between gap-2">
            <h4 className="font-medium text-typography-900">{s.states}</h4>
            {canEditStates && !editingStates && (
              <button
                type="button"
                onClick={() => setEditingStates(true)}
                className="text-sm text-primary-700 hover:underline"
              >
                {s.editStatesButton}
              </button>
            )}
          </div>
          {editingStates && onSaveStates ? (
            <RoleplayPlanStatesEditor
              states={plan.states}
              onCancel={() => setEditingStates(false)}
              onSave={async states => {
                const refused = await onSaveStates(states);
                if (!refused) setEditingStates(false);
                return refused;
              }}
            />
          ) : (
            <ol className="flex flex-col gap-0.5 text-typography-800" data-testid="plan-states">
              {plan.states.map((state, index) => (
                <li key={`${state.name}-${index}`}>
                  <span className="font-medium">{state.name}</span>
                  {state.scoreLower !== undefined && state.scoreUpper !== undefined && (
                    <span className="text-typography-500">
                      {" "}
                      ({s.range(state.scoreLower, state.scoreUpper)})
                    </span>
                  )}
                  {state.starting && (
                    <span className="ml-1 rounded bg-primary-50 px-1.5 py-0.5 text-xs text-primary-700">
                      {s.starting}
                    </span>
                  )}
                  <span className="text-typography-600"> — {state.guidelines}</span>
                </li>
              ))}
            </ol>
          )}
        </div>

        {plan.learningMoments?.length ? (
          <div>
            <h4 className="font-medium text-typography-900">{s.moments}</h4>
            <ul className="flex flex-col gap-1.5 text-typography-800" data-testid="plan-moments">
              {plan.learningMoments.map((m, index) => (
                <li key={`${m.opening}-${index}`}>
                  <p>{m.opening}</p>
                  <p className="text-xs text-typography-600">
                    {s.momentDetail(m.state, m.targetBehaviour, m.temptation)}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <>
            <div>
              <h4 className="font-medium text-typography-900">{s.moments}</h4>
              <ul className="list-disc pl-5 text-typography-800">
                {plan.moments.map(moment => (
                  <li key={moment}>{moment}</li>
                ))}
              </ul>
            </div>
            {Boolean(plan.temptations?.length) && (
              <div>
                <h4 className="font-medium text-typography-900">{s.temptations}</h4>
                <ul className="list-disc pl-5 text-typography-800">
                  {plan.temptations!.map(moment => (
                    <li key={moment}>{moment}</li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}

        <div>
          <h4 className="font-medium text-typography-900">{s.pass}</h4>
          <p className="text-typography-800">
            <span className="text-typography-500">{s.helpful} </span>
            {plan.passCriteria.helpful.join(", ")}
          </p>
          <p className="text-typography-800">
            <span className="text-typography-500">{s.unhelpful} </span>
            {plan.passCriteria.unhelpful.join(", ")}
          </p>
        </div>

        <p className="text-typography-800">
          <span className="text-typography-500">{s.opening} </span>“{plan.openingLine}”
        </p>
        <p className="text-typography-800">
          <span className="text-typography-500">{s.supports} </span>
          {supports.length ? supports.join(", ") : en.agentBuilderMode.supports.none}
        </p>
      </div>

      {approved ? (
        <p className="mt-3 text-xs font-medium text-success-700">✓ {s.approved}</p>
      ) : onApprove ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <p
            className={`text-xs ${outOfDate ? "text-support-warning" : "text-typography-600"}`}
            data-testid={outOfDate ? "plan-out-of-date" : undefined}
          >
            {outOfDate ? s.outOfDate : s.changeHint}
          </p>
          <Button
            variant={ButtonVariant.PRIMARY}
            onClick={onApprove}
            disabled={approving || outOfDate || editingStates}
            className="h-[40px] px-5"
          >
            {approving ? s.approving : s.approve}
          </Button>
        </div>
      ) : null}
    </section>
  );
};
