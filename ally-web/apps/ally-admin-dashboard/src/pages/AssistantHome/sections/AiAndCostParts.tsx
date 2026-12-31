import React, { useEffect, useState } from "react";

import { Button, Dropdown, Field } from "@ally-ui-mono/design-system";
import {
  useGetPlatformSwitchesQuery,
  useGetRecipeQuery,
  useGetRereadEstimateQuery,
  useStartRereadMutation,
} from "@api";
import type { RecipeView, RereadJob } from "@api";

import { moneyMicros } from "../../Credits/format";
import { fill } from "../copy";
import { MESH3_COPY } from "../copy/mesh3";
import { Group } from "../fields";
import { AiAndCostPart } from "./AiAndCostPart";
import { HelpersCard } from "./HelpersCard";

import type { SectionProps } from "./props";

const E = MESH3_COPY.embed;
const C = MESH3_COPY.part;

const EMBEDDING_MODELS = ["text-embedding-3-small", "text-embedding-3-large"];

/** How often the block asks for a running re-read's progress. */
const REREAD_POLL_MS = 3_000;

const isActive = (job: RereadJob | null | undefined) =>
  job?.state === "queued" || job?.state === "running";

/**
 * MESH3: every part's `ai-and-cost` block in one group, until FX15 F8's parts layout merges and
 * mounts each block in its own part's slot. Not a second layout: the same AiAndCostPart blocks,
 * listed. Drawn only while the server says the recipe switch is on (MESH3-FX D): off, it never
 * asks; on, a failed read is an error, not a hidden block.
 */
export const AiAndCostParts: React.FC<SectionProps> = ({ bot }) => {
  // MESH3-FX B: while a re-read runs, ask for its progress; stop when it ends (whatever way).
  const [pollingInterval, setPollingInterval] = useState(0);
  const { data: switches } = useGetPlatformSwitchesQuery();
  const on = Boolean(switches?.recipe);
  const { data, isError } = useGetRecipeQuery(bot.id, { pollingInterval, skip: !on });
  const active = isActive(data?.embedding.job);
  useEffect(() => setPollingInterval(active ? REREAD_POLL_MS : 0), [active]);
  if (!on) return null;
  if (isError)
    return (
      <Group title={C.title} testId="ai-and-cost-parts">
        <p
          className="ally-error-gap ds-type-caption text-ds-danger"
          role="alert"
          data-testid="ai-and-cost-parts-error"
        >
          {C.loadFailed}
        </p>
      </Group>
    );
  if (!data?.enabled) return null;
  const hasSafety = data.parts.some(p => p.locked);
  return (
    <Group title={C.title} testId="ai-and-cost-parts">
      {data.parts
        .filter(p => !p.locked)
        .map(p => (
          <div key={p.ref} data-testid={`ai-and-cost-part-${p.ref}`}>
            <p className="ally-field__label ds-type-label">
              {p.label ?? MESH3_COPY.partNames[p.ref] ?? p.ref}
            </p>
            <AiAndCostPart chatbotId={bot.id} partRef={p.ref} partKind={p.screenPart} />
            {p.ref === "knowledge" && <KnowledgeReading chatbotId={bot.id} data={data} />}
          </div>
        ))}
      {data.helpers && (
        <HelpersCard chatbotId={bot.id} helpers={data.helpers} readOnly={data.readOnly} />
      )}
      {hasSafety && <AiAndCostPart chatbotId={bot.id} partRef="safety" partKind="safety" locked />}
    </Group>
  );
};

/** §4: which embedding model reads the knowledge, and a re-read to change it. */
export const KnowledgeReading: React.FC<{ chatbotId: string; data: RecipeView }> = ({
  chatbotId,
  data,
}) => {
  const current = data.embedding.model;
  const [model, setModel] = useState<string>(
    EMBEDDING_MODELS.find(m => m !== current) ?? EMBEDDING_MODELS[0],
  );
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  // MESH3-FX B: the job says what is happening, never a marker in the recipe.
  const job = data.embedding.job;
  const pending = isActive(job);
  const failed = job?.state === "failed";
  const finished = job?.state === "succeeded" && job.model === current;
  const { data: estimate } = useGetRereadEstimateQuery(
    { id: chatbotId, model },
    { skip: data.readOnly || pending || failed || model === current },
  );
  const [start, { isLoading }] = useStartRereadMutation();

  const go = async (which: string = model) => {
    setNote(null);
    try {
      await start({ id: chatbotId, model: which }).unwrap();
    } catch (error) {
      const message = (error as { data?: { message?: unknown } })?.data?.message;
      setNote({ ok: false, text: typeof message === "string" ? message : C.costUnknown });
    }
  };

  return (
    <div className="ally-field" data-testid="knowledge-reading">
      <p className="ally-field__label ds-type-label">{E.title}</p>
      <p className="ds-type-body text-ds-ink-2" data-testid="knowledge-reading-current">
        {fill(E.current, { model: current })}
      </p>
      {pending && job && (
        <>
          <p
            className="ally-field__hint ds-type-body-compact"
            role="status"
            data-testid="knowledge-reading-progress"
          >
            {fill(E.progress, { done: job.done, total: job.total })}
          </p>
          <p className="ally-field__hint ds-type-body-compact">{E.costNote}</p>
        </>
      )}
      {finished && (
        <p
          className="ally-field__hint ds-type-body-compact"
          role="status"
          data-testid="knowledge-reading-done"
        >
          {fill(E.done, { model: current })}
        </p>
      )}
      {failed && job && (
        <div data-testid="knowledge-reading-failed">
          <p className="ally-error-gap ds-type-caption text-ds-danger" role="alert">
            {fill(E.failed, { model: current })}
          </p>
          {job.failureReason && E.reasons[job.failureReason] && (
            <p
              className="ally-field__hint ds-type-body-compact"
              data-testid="knowledge-reading-reason"
            >
              {E.reasons[job.failureReason]}
            </p>
          )}
          {!data.readOnly && (
            <Button
              variant="secondary"
              onClick={() => go(job.model)}
              disabled={isLoading}
              data-testid="knowledge-reading-retry"
            >
              {E.retry}
            </Button>
          )}
        </div>
      )}
      {data.readOnly && <p className="ally-field__hint ds-type-body-compact">{C.readOnly}</p>}
      {!data.readOnly && !pending && !failed && (
        <>
          <div data-testid="knowledge-reading-model">
            <Field label={fill(E.offer, { model })}>
              <Dropdown
                value={model}
                onValueChange={value => setModel(value)}
                options={EMBEDDING_MODELS.filter(m => m !== current).map(m => ({
                  value: m,
                  label: m,
                }))}
              />
            </Field>
          </div>
          {estimate && !estimate.allowed && estimate.reason && (
            <p
              className="ally-field__hint ds-type-body-compact"
              data-testid="knowledge-reading-blocked"
            >
              {E.errors[estimate.reason] ?? estimate.reason}
            </p>
          )}
          {estimate?.allowed && (
            <>
              <p
                className="ally-field__hint ds-type-body-compact"
                data-testid="knowledge-reading-cost"
              >
                {fill(E.cost, {
                  amount: moneyMicros(estimate.costMicros),
                  passages: estimate.passages,
                  date: estimate.pricedOn,
                })}
              </p>
              <p className="ally-field__hint ds-type-body-compact">{E.costNote}</p>
              <Button
                variant="primary"
                onClick={() => go()}
                disabled={isLoading}
                data-testid="knowledge-reading-start"
              >
                {E.start}
              </Button>
            </>
          )}
        </>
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
