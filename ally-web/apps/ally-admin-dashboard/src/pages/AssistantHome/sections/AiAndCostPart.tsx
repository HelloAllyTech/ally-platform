import React, { useState } from "react";

import { Button, Dropdown, Field } from "@ally-ui-mono/design-system";
import {
  partPatch,
  useGetPlatformSwitchesQuery,
  useGetRecipeQuery,
  useRollBackCopilotAiMutation,
  useStageRecipeMutation,
} from "@api";
import type { PartAi, PartAiView, PartWhen, RecipeView } from "@api";

import { moneyMicros } from "../../Credits/format";
import { fill } from "../copy";
import { MESH3_COPY } from "../copy/mesh3";
import { MESH4_COPY } from "../copy/mesh4";
import { MESH5_COPY } from "../copy/mesh5";

const C = MESH3_COPY.part;
const S = MESH3_COPY.safety;

/**
 * MESH3: FX15 F8's `ai-and-cost` slot contract. One block per part: its model, when that model
 * writes the reply, the steps it may take and about what a reply costs when it leads.
 *
 * - `partRef`: the recipe key (`knowledge`, `bot`, `tables:<key>`, `procedures:session`, `memory`,
 *   `settings:translation`, `settings:tone`), or `safety` for the safety part.
 * - `partKind`: the screen part (F8's list), for the test id.
 * - `locked`: read-only with a lock (the safety part; set by Ally only).
 *
 * Until F8 merges, today's edit screen mounts it under each matching section (one block, never a
 * second layout). Draws nothing while `MESH_RECIPE_ENABLED` is off (the server answers 404).
 */
export interface AiAndCostPartProps {
  chatbotId: string;
  partRef: string;
  partKind: string;
  locked?: boolean;
}

const STEP_CHOICES = [1, 2, 3, 4, 5, 6];

const H = MESH4_COPY.header;
const W = MESH5_COPY.wisdom;

/**
 * MESH4 (Stop 1, answer 1): the block's header, with "Undo to last published" for its part while
 * the server says MESH4 is on. The server checks the creator; it stages the published models and
 * limits through the config registry, so History and Undo keep it, and publish finishes it.
 */
export const AiAndCostHeader: React.FC<{
  chatbotId: string;
  partRef: string;
  canUndo: boolean;
  testId: string;
}> = ({ chatbotId, partRef, canUndo, testId }) => (
  <div className="ally-field__label-row" data-testid={`${testId}-header`}>
    <p className="ally-field__label ds-type-label">{C.title}</p>
    {canUndo && <UndoToPublished chatbotId={chatbotId} partRef={partRef} testId={testId} />}
  </div>
);

const UndoToPublished: React.FC<{ chatbotId: string; partRef: string; testId: string }> = ({
  chatbotId,
  partRef,
  testId,
}) => {
  const [rollBack, { isLoading }] = useRollBackCopilotAiMutation();
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const undo = async () => {
    setNote(null);
    try {
      const result = await rollBack({ chatbotId, part: partRef }).unwrap();
      setNote({ ok: true, text: result.nothing ? H.nothing : H.undone });
    } catch (error) {
      const message = (error as { data?: { message?: unknown } })?.data?.message;
      setNote({ ok: false, text: typeof message === "string" ? message : C.loadFailed });
    }
  };
  return (
    <>
      <Button variant="ghost" onClick={undo} disabled={isLoading} data-testid={`${testId}-undo`}>
        {H.undo}
      </Button>
      {note && (
        <p
          className={`ally-field__row-note ${note.ok ? "ally-field__hint" : "ally-error-gap ds-type-caption text-ds-danger"}`}
          role={note.ok ? "status" : "alert"}
          data-testid={`${testId}-undo-note`}
        >
          {note.text}
        </p>
      )}
    </>
  );
};

const WHEN_CHOICES: PartWhen[] = ["always", "hard", "asked"];

const amount = (micros: number | null | undefined) =>
  micros === null || micros === undefined ? null : moneyMicros(micros);

/** MESH3-FX D: the model line, written from where the model came from. */
export const modelLineFor = (part: PartAiView): string => {
  const model = part.effective.model;
  if (part.effective.source === "part" && model) return fill(C.own, { model });
  if (part.effective.source === "bot" && model) return fill(C.defaultIs, { model });
  return model ? fill(C.allyIs, { model }) : C.standard;
};

/** Why nothing (or not everything) can be picked: the part's reason, else one every model shares. */
const pickReasonFor = (part: PartAiView, data: RecipeView) => {
  if (part.pickReason) return part.pickReason;
  const reasons = new Set(data.models.map(m => m.reason));
  return reasons.size === 1 ? [...reasons][0] : null;
};

export const AiAndCostPart: React.FC<AiAndCostPartProps> = ({
  chatbotId,
  partRef,
  partKind,
  locked,
}) => {
  const { data: switches } = useGetPlatformSwitchesQuery();
  const on = Boolean(switches?.recipe);
  const { data, isError } = useGetRecipeQuery(chatbotId, { skip: !on });
  if (!on) return null;
  if (isError)
    return (
      <p
        className="ally-error-gap ds-type-caption text-ds-danger"
        role="alert"
        data-testid={`ai-and-cost-${partKind}-error`}
      >
        {C.loadFailed}
      </p>
    );
  if (!data?.enabled) return null;
  if (locked || partRef === "safety") return <SafetyBlock data={data} partKind={partKind} />;
  const part = data.parts.find(p => p.ref === partRef);
  if (!part) return null;
  return (
    <PartBlock
      key={JSON.stringify(part.setting)}
      chatbotId={chatbotId}
      data={data}
      part={part}
      partKind={partKind}
      mesh4={Boolean(switches?.copilotModels)}
    />
  );
};

const SafetyBlock: React.FC<{ data: RecipeView; partKind: string }> = ({ data, partKind }) => (
  <div className="ally-field" data-testid={`ai-and-cost-${partKind}`} data-locked="true">
    <p className="ally-field__label ds-type-label">
      <span aria-hidden="true">🔒 </span>
      {S.title}
    </p>
    <ul className="ds-type-body text-ds-ink-2">
      {data.parts
        .filter(p => p.locked)
        .map(p => (
          <li key={p.ref} data-testid={`ai-and-cost-${p.ref}`}>
            {p.label}: {p.effective.model ?? C.standard}
          </li>
        ))}
    </ul>
    <p className="ally-field__hint ds-type-body-compact">{S.locked}</p>
    <p className="ally-field__hint ds-type-body-compact">{S.paidBy}</p>
  </div>
);

const PartBlock: React.FC<{
  chatbotId: string;
  data: RecipeView;
  part: PartAiView;
  partKind: string;
  /** MESH4 is on: the header offers Undo to last published. */
  mesh4: boolean;
}> = ({ chatbotId, data, part, partKind, mesh4 }) => {
  const [editing, setEditing] = useState(false);
  const [next, setNext] = useState<PartAi>(part.setting ?? {});
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [stage, { isLoading }] = useStageRecipeMutation();
  const testId = `ai-and-cost-${partKind}${part.label ? `-${part.ref}` : ""}`;

  if (!part.hasModel) {
    return (
      <div className="ally-field" data-testid={testId}>
        <p className="ally-field__label ds-type-label">{C.title}</p>
        <p className="ally-field__hint ds-type-body-compact">{C.noModel}</p>
      </div>
    );
  }

  // MESH3-FX D: the label says where the model came from (part, the bot, or Ally's for its job).
  const modelLine = modelLineFor(part);
  const cost = amount(part.costPerReplyMicros);
  const priceOf = (model: string | undefined) =>
    model ? amount(data.models.find(m => m.model === model)?.costPerReplyMicros) : cost;

  const save = async () => {
    setNote(null);
    try {
      // FX17 F3 (T16-1): this part only; every other part and limit stays as the server has it.
      await stage({ id: chatbotId, patch: partPatch(part.ref, next) }).unwrap();
      setNote({ ok: true, text: C.saved });
      setEditing(false);
    } catch (error) {
      const message = (error as { data?: { message?: unknown } })?.data?.message;
      setNote({ ok: false, text: typeof message === "string" ? message : C.costUnknown });
    }
  };

  return (
    <div className="ally-field" data-testid={testId}>
      <AiAndCostHeader
        chatbotId={chatbotId}
        partRef={part.ref}
        canUndo={!data.readOnly && mesh4}
        testId={testId}
      />
      <p className="ds-type-body text-ds-ink-2" data-testid={`${testId}-model`}>
        {C.model}: {modelLine}
      </p>
      {part.waitsFor === "routing" && part.setting?.model && (
        // FX17 D5: saved, and waits for routing (the server's `waitsFor`).
        <p className="ally-field__hint ds-type-body-compact" data-testid={`${testId}-waits`}>
          {C.waitsForRouting}
        </p>
      )}
      {part.setting?.when && (
        <p className="ds-type-body text-ds-ink-2">
          {C.when}: {C.whenOptions[part.setting.when]}
        </p>
      )}
      {part.setting?.steps && (
        <p className="ds-type-body text-ds-ink-2">
          {C.steps}: {fill(C.stepsValue, { n: part.setting.steps })}
        </p>
      )}
      {!data.readOnly && (
        <p className="ally-field__hint ds-type-body-compact" data-testid={`${testId}-cost`}>
          {cost ? fill(C.cost, { amount: cost }) : C.costUnknown} ·{" "}
          {fill(C.pricedOn, { date: part.pricedOn })}
        </p>
      )}
      {data.readOnly && <p className="ally-field__hint ds-type-body-compact">{C.readOnly}</p>}

      {!data.readOnly && !editing && part.suggestion && (
        // MESH5 §2e: an approved suggestion; "Use it" fills the change form, saved as any change.
        <div className="ally-field__hint ds-type-body-compact" data-testid={`${testId}-suggestion`}>
          <p className="ds-type-body text-ds-ink-2">
            {fill(W.suggested, {
              model: part.suggestion.model,
              why: W.why[part.suggestion.why],
              date: part.suggestion.testedOn,
            })}
          </p>
          <p className="ally-field__hint ds-type-body-compact">{W.hint}</p>
          <Button
            variant="secondary"
            onClick={() => {
              setNext(n => ({ ...n, model: part.suggestion!.model }));
              setEditing(true);
            }}
            data-testid={`${testId}-use-suggestion`}
          >
            {W.useIt}
          </Button>
        </div>
      )}

      {!data.readOnly && !editing && (
        <Button
          variant="secondary"
          onClick={() => setEditing(true)}
          data-testid={`${testId}-change`}
        >
          {C.change}
        </Button>
      )}

      {!data.readOnly && editing && (
        <div data-testid={`${testId}-form`}>
          <div data-testid={`${testId}-pick-model`}>
            <Field label={C.model}>
              <Dropdown
                value={next.model ?? ""}
                options={[
                  { value: "", label: C.default },
                  // MESH3-FX D: only the models the server says can be chosen now.
                  // FX20 B2: and only those this part can run (the rest are named below, with why).
                  ...(part.pickReason
                    ? []
                    : data.models.filter(
                        m => m.available && !(part.cannotRun ?? []).some(c => c.model === m.model),
                      )
                  ).map(m => ({
                    value: m.model,
                    label: amount(m.costPerReplyMicros)
                      ? `${m.model} · ${fill(C.costAfter, { amount: amount(m.costPerReplyMicros) as string })}`
                      : m.model,
                  })),
                ]}
                onValueChange={value => setNext(n => ({ ...n, model: value || undefined }))}
              />
            </Field>
          </div>
          {pickReasonFor(part, data) && (
            <p
              className="ally-field__hint ds-type-body-compact"
              data-testid={`${testId}-pick-reason`}
            >
              {C.pickReason[pickReasonFor(part, data)!]}
            </p>
          )}
          {!part.pickReason && (part.cannotRun ?? []).length > 0 && (
            <ul
              className="ally-field__hint ds-type-body-compact"
              data-testid={`${testId}-cannot-run`}
            >
              {(part.cannotRun ?? []).map(c => (
                <li key={c.model}>
                  {c.model}: {c.message}
                </li>
              ))}
            </ul>
          )}
          {!pickReasonFor(part, data) && part.waitsFor === "routing" && (
            <p
              className="ally-field__hint ds-type-body-compact"
              data-testid={`${testId}-waits-hint`}
            >
              {C.waitsForRouting}
            </p>
          )}
          <div data-testid={`${testId}-pick-when`}>
            <Field label={C.when}>
              <Dropdown
                value={next.when ?? "always"}
                options={WHEN_CHOICES.map(w => ({
                  value: w,
                  label:
                    w === "hard" ? `${C.whenOptions[w]} · ${C.whenHardHint}` : C.whenOptions[w],
                }))}
                onValueChange={value =>
                  setNext(n => ({
                    ...n,
                    when: value === "always" ? undefined : (value as PartWhen),
                  }))
                }
              />
            </Field>
          </div>
          <div data-testid={`${testId}-pick-steps`}>
            <Field label={C.steps}>
              <Dropdown
                value={next.steps ? String(next.steps) : ""}
                options={[
                  { value: "", label: C.default },
                  ...STEP_CHOICES.map(n => ({
                    value: String(n),
                    label: fill(C.stepsValue, { n }),
                  })),
                ]}
                onValueChange={value =>
                  setNext(n => ({ ...n, steps: value ? Number(value) : undefined }))
                }
              />
            </Field>
          </div>
          <p className="ally-field__hint ds-type-body-compact">{C.stepsHint}</p>
          {cost && (
            <p
              className="ally-field__hint ds-type-body-compact"
              data-testid={`${testId}-before-after`}
            >
              {fill(C.costBefore, { amount: cost })}
              {" · "}
              {fill(C.costAfter, { amount: priceOf(next.model) ?? cost })}
            </p>
          )}
          <Button
            variant="primary"
            onClick={save}
            disabled={isLoading}
            data-testid={`${testId}-save`}
          >
            {C.save}
          </Button>{" "}
          <Button
            variant="secondary"
            onClick={() => setNext({})}
            disabled={isLoading}
            data-testid={`${testId}-reset`}
          >
            {C.reset}
          </Button>
        </div>
      )}
      {note && (
        <p
          className={note.ok ? "ally-field__hint" : "ally-error-gap ds-type-caption text-ds-danger"}
          role={note.ok ? "status" : "alert"}
        >
          {note.text}
        </p>
      )}
    </div>
  );
};
