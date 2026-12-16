import React, { useState } from "react";

import { useGetRecipeQuery, useGetRereadEstimateQuery, useStartRereadMutation } from "@api";
import type { RecipeView } from "@api";
import { Button, Select } from "@components/v2";

import { moneyMicros } from "../../Credits/format";
import { fill } from "../copy";
import { MESH3_COPY } from "../copy/mesh3";
import { Group } from "../fields";
import { AiAndCostPart } from "./AiAndCostPart";

import type { SectionProps } from "./props";

const E = MESH3_COPY.embed;
const C = MESH3_COPY.part;

const EMBEDDING_MODELS = ["text-embedding-3-small", "text-embedding-3-large"];

/**
 * MESH3: every part's `ai-and-cost` block in one group, until FX15 F8's parts layout merges and
 * mounts each block in its own part's slot. Not a second layout: the same AiAndCostPart blocks,
 * listed. Draws nothing while `MESH_RECIPE_ENABLED` is off (the server answers 404).
 */
export const AiAndCostParts: React.FC<SectionProps> = ({ bot }) => {
  const { data, isError } = useGetRecipeQuery(bot.id);
  if (isError || !data?.enabled) return null;
  const hasSafety = data.parts.some(p => p.locked);
  return (
    <Group title={C.title} testId="ai-and-cost-parts">
      {data.parts
        .filter(p => !p.locked)
        .map(p => (
          <div key={p.ref} data-testid={`ai-and-cost-part-${p.ref}`}>
            <p className="ally-field__label">{p.label ?? MESH3_COPY.partNames[p.ref] ?? p.ref}</p>
            <AiAndCostPart chatbotId={bot.id} partRef={p.ref} partKind={p.screenPart} />
            {p.ref === "knowledge" && <KnowledgeReading chatbotId={bot.id} data={data} />}
          </div>
        ))}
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
  const pending = data.embedding.pending;
  const { data: estimate } = useGetRereadEstimateQuery(
    { id: chatbotId, model },
    { skip: data.readOnly || !!pending || model === current },
  );
  const [start, { isLoading }] = useStartRereadMutation();

  const go = async () => {
    setNote(null);
    try {
      await start({ id: chatbotId, model }).unwrap();
    } catch (error) {
      const message = (error as { data?: { message?: unknown } })?.data?.message;
      setNote({ ok: false, text: typeof message === "string" ? message : C.costUnknown });
    }
  };

  return (
    <div className="ally-field" data-testid="knowledge-reading">
      <p className="ally-field__label">{E.title}</p>
      <p className="ally-body" data-testid="knowledge-reading-current">
        {fill(E.current, { model: current })}
      </p>
      {pending && (
        <p className="ally-field__hint" role="status" data-testid="knowledge-reading-progress">
          {data.embedding.done !== null && data.embedding.total !== null
            ? fill(E.progress, { done: data.embedding.done, total: data.embedding.total })
            : E.costNote}
        </p>
      )}
      {!pending && data.embedding.failedAt && (
        <p className="ally-error" role="alert" data-testid="knowledge-reading-failed">
          {fill(E.failed, { model: current })}
        </p>
      )}
      {data.readOnly && <p className="ally-field__hint">{C.readOnly}</p>}
      {!data.readOnly && !pending && (
        <>
          <Select
            label={fill(E.offer, { model })}
            value={model}
            onChange={value => setModel(value)}
            options={EMBEDDING_MODELS.filter(m => m !== current).map(m => ({ value: m, label: m }))}
            testId="knowledge-reading-model"
          />
          {estimate && !estimate.allowed && estimate.reason && (
            <p className="ally-field__hint" data-testid="knowledge-reading-blocked">
              {E.errors[estimate.reason] ?? estimate.reason}
            </p>
          )}
          {estimate?.allowed && (
            <>
              <p className="ally-field__hint" data-testid="knowledge-reading-cost">
                {fill(E.cost, {
                  amount: moneyMicros(estimate.costMicros),
                  passages: estimate.passages,
                  date: estimate.pricedOn,
                })}
              </p>
              <p className="ally-field__hint">{E.costNote}</p>
              <Button
                variant="primary"
                onClick={go}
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
          className={note.ok ? "ally-field__hint" : "ally-error"}
          role={note.ok ? "status" : "alert"}
        >
          {note.text}
        </p>
      )}
    </div>
  );
};
