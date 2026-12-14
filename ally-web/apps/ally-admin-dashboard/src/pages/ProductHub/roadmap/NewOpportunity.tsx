import React, { useState } from "react";

import { useNavigate } from "react-router-dom";
import { toast } from "sonner";

import { Modal } from "@ally-ui-mono/ui-shared";
import { hubErrorMessage } from "@api/productHub";
import { useCreateHubOpportunityMutation } from "@api/productHubRoadmap";

import { parityCopy as p } from "../copy";
import { hubPath } from "../hubRoutes";

const field =
  "w-full border border-solid border-border-medium bg-white px-2.5 py-2 text-sm text-typography-900";

/**
 * 12-15, "New Opportunity": work that's already decided skips the interview. A title, the
 * problem and what's in scope make an Opportunity at To build; its page opens to choose the
 * leader and accept it, as for any other.
 */
export const NewOpportunityDialog: React.FC<{ open: boolean; onClose: () => void }> = ({
  open,
  onClose,
}) => {
  const c = p.newOpportunity;
  const navigate = useNavigate();
  const [create, state] = useCreateHubOpportunityMutation();
  const [title, setTitle] = useState("");
  const [problem, setProblem] = useState("");
  const [scope, setScope] = useState("");
  const ready = title.trim().length >= 3 && !!problem.trim();
  return (
    <Modal
      open={open}
      modalHeading={c.title}
      primaryButtonText={c.create}
      secondaryButtonText={c.cancel}
      primaryButtonDisabled={!ready || state.isLoading}
      onRequestSubmit={async () => {
        try {
          const o = await create({
            title: title.trim(),
            problem: problem.trim(),
            scope: scope.trim() || undefined,
          }).unwrap();
          toast.success(c.created(o.code));
          onClose();
          navigate(hubPath.opportunity(o.code));
        } catch (e) {
          toast.error(hubErrorMessage(e, c.failed));
        }
      }}
      onRequestClose={onClose}
      size="sm"
    >
      <div className="flex flex-col gap-3" data-testid="new-opportunity-dialog">
        <p className="m-0 text-base text-typography-700">{c.intro}</p>
        <label className="flex flex-col gap-1 text-sm font-semibold text-typography-900">
          {c.titleLabel}
          <input
            className={field}
            value={title}
            maxLength={120}
            onChange={e => setTitle(e.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold text-typography-900">
          {c.problem}
          <textarea
            className={field}
            rows={4}
            value={problem}
            maxLength={3000}
            placeholder={c.problemHint}
            onChange={e => setProblem(e.target.value)}
          />
        </label>
        <label className="flex flex-col gap-1 text-sm font-semibold text-typography-900">
          {c.scope}
          <textarea
            className={field}
            rows={3}
            value={scope}
            maxLength={900}
            placeholder={c.scopeHint}
            onChange={e => setScope(e.target.value)}
          />
        </label>
      </div>
    </Modal>
  );
};
