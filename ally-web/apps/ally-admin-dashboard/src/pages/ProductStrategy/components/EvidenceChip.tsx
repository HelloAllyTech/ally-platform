import React from "react";

import { Button } from "@ally-ui-mono/design-system";

import { copy } from "../copy";

/** A small chip that opens one piece of evidence. */
export const EvidenceChip: React.FC<{
  id: string;
  label: string;
  onOpen: (id: string) => void;
  disabled?: boolean;
}> = ({ id, label, onOpen, disabled }) => (
  <Button
    variant="secondary"
    size="sm"
    disabled={disabled}
    onClick={() => onOpen(id)}
    aria-label={copy.evidence.open(label)}
  >
    {label}
  </Button>
);
