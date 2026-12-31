import React from "react";

import { Button, Skeleton } from "@ally-ui-mono/design-system";
import { useGetTemplatePreviewQuery } from "@api";
import { fillIn, rich } from "@components/assistant-workspace/te1/rich";

import { TEMPLATE_PREVIEW } from "./copy";
import { PlanParts } from "../AssistantHome/plan/PlanCard";
import { Sheet } from "../AssistantHome/ui/Sheet";

import "../AssistantHome/plan/plan.css";
import "./builderHome.css";

const P = TEMPLATE_PREVIEW;

/**
 * FIX-14DEC (UI4): a template card opens "What you get" before any bot is made. It reads the
 * template the way Here's what I'll do reads a bot (lists, rules, checkups, pack, aims), then the
 * setup questions it will ask. Use this template starts the bot; Back closes. If the preview can't
 * be read, the template can still be used.
 */
export const TemplatePreview: React.FC<{
  templateId: string;
  /** The card's name, shown while the preview loads. */
  name: string;
  onUse: () => void;
  onClose: () => void;
}> = ({ templateId, name, onUse, onClose }) => {
  const preview = useGetTemplatePreviewQuery(templateId);
  const plan = preview.data;
  const readable = plan && plan.added && Array.isArray(plan.behaves) && Array.isArray(plan.aims);
  const asks = plan?.asks ?? [];
  return (
    <Sheet label={`${P.title}: ${name}`} onClose={onClose} testId="template-preview">
      <div className="ally-plan ally-plan__sheet">
        <p className="ally-plan__eyebrow">{name}</p>
        <h2 className="ally-plan__title">{P.title}</h2>
        <p className="ds-type-body-compact bh-small ally-plan__lead">
          {rich(fillIn(P.lead, { template: plan?.template?.name ?? name }))}
        </p>

        {/* FX15 D-17: the choice first, pinned while the details scroll; it was under all of them. */}
        <div
          className="bh-btn-row ally-plan__actions ally-plan__actions--top"
          data-testid="template-preview-actions"
        >
          <Button
            variant="primary"
            type="button"
            onClick={onUse}
            data-testid="template-preview-use"
          >
            {P.use}
          </Button>
          <Button variant="ghost" type="button" onClick={onClose}>
            {P.back}
          </Button>
        </div>

        {preview.isLoading && <Skeleton />}
        {preview.isError && (
          <div role="alert" data-testid="template-preview-error">
            <p className="ds-type-body-compact bh-small">{P.loadFailed}</p>
            <Button variant="ghost" type="button" onClick={() => void preview.refetch()}>
              {P.retry}
            </Button>
          </div>
        )}
        {readable && (
          <>
            <PlanParts plan={plan} addedHeading={P.added} />
            <div className="ally-plan__part" data-testid="template-preview-asks">
              <h4 className="ally-plan__heading">{P.asks}</h4>
              {asks.length ? (
                <ol className="ally-plan__list">
                  {asks.map(ask => (
                    <li key={ask}>{ask}</li>
                  ))}
                </ol>
              ) : (
                <p className="ds-type-body bh-body">{P.asksNone}</p>
              )}
            </div>
          </>
        )}
      </div>
    </Sheet>
  );
};
