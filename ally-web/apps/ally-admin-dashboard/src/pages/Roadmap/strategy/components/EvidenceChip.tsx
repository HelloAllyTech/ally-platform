import React from "react";

import { copy } from "../copy";

/** A small chip that opens one piece of evidence. */
export const EvidenceChip: React.FC<{
  id: string;
  label: string;
  onOpen: (id: string) => void;
  disabled?: boolean;
}> = ({ id, label, onOpen, disabled }) => (
  <button
    type="button"
    disabled={disabled}
    onClick={() => onOpen(id)}
    aria-label={copy.evidence.open(label)}
    className="inline-flex max-w-full cursor-pointer items-center truncate rounded-full border border-neutral-500 bg-white px-2 py-0.5 text-xs text-typography-800 hover:border-primary-600 hover:text-primary-700 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 disabled:cursor-not-allowed disabled:opacity-60"
  >
    {label}
  </button>
);
