import React from "react";

import { useGetStrategyAgentEvidenceQuery } from "@api";
import { Modal } from "@components/design-system-v2/adapters/Controls";
import { SkeletonText } from "@components/design-system-v2/adapters/Feedback";

import { copy } from "../copy";
import { percentOf, shortDate } from "../format";

const e = copy.evidence;

const EvidenceBody: React.FC<{ id: string }> = ({ id }) => {
  const { data, isLoading, isError } = useGetStrategyAgentEvidenceQuery(id);
  if (isLoading) {
    return (
      <div aria-busy="true" aria-label={e.loading}>
        <SkeletonText paragraph lineCount={4} />
      </div>
    );
  }
  if (isError || !data) {
    return (
      <p role="alert" className="text-sm text-typography-900">
        {e.failed}
      </p>
    );
  }
  return (
    <dl className="m-0 grid grid-cols-[max-content_1fr] gap-x-4 gap-y-2 text-sm text-typography-900">
      <dt className="text-typography-700">{e.claim}</dt>
      <dd className="m-0 font-medium">{data.claim}</dd>
      {data.excerpt && (
        <>
          <dt className="text-typography-700">{e.excerpt}</dt>
          <dd className="m-0 whitespace-pre-wrap border-l-2 border-neutral-300 pl-3 text-typography-800">
            {data.excerpt}
          </dd>
        </>
      )}
      <dt className="text-typography-700">{e.source}</dt>
      <dd className="m-0 break-words">
        {data.sourceType}
        {data.sourceRef ? ` · ${data.sourceRef}` : ""}
      </dd>
      {data.observedAt && (
        <>
          <dt className="text-typography-700">{e.observed}</dt>
          <dd className="m-0">{shortDate(data.observedAt)}</dd>
        </>
      )}
      <dt className="text-typography-700">{e.confidenceLabel}</dt>
      <dd className="m-0">{e.confidence(percentOf(data.confidence))}</dd>
    </dl>
  );
};

/** `GET /evidence/:id` in a small dialog; nothing renders while no evidence is open. */
export const EvidenceDialog: React.FC<{ id: string | null; onClose: () => void }> = ({
  id,
  onClose,
}) => {
  if (!id) return null;
  return (
    <Modal
      open
      passiveModal
      size="sm"
      modalHeading={e.title}
      onRequestClose={onClose}
      closeButtonLabel={e.close}
    >
      <EvidenceBody id={id} />
    </Modal>
  );
};
