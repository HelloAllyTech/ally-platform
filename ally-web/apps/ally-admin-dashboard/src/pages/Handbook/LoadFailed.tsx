import React from "react";

import { Button } from "@components/design-system-v2/adapters/Button";
import { en } from "@constants";

/** The calm failure state: what happened, that nothing was lost, and one way forward. */
export const LoadFailed: React.FC<{ onRetry: () => void }> = ({ onRetry }) => {
  const copy = en.handbook.loadFailed;
  return (
    <div
      role="alert"
      className="flex flex-col items-start gap-3 border border-neutral-300 bg-neutral-50 p-6"
      data-testid="handbook-load-failed"
    >
      <p className="text-lg text-typography-900">{copy.title}</p>
      <p className="text-sm text-typography-700">{copy.body}</p>
      <Button kind="tertiary" size="sm" onClick={onRetry}>
        {copy.retry}
      </Button>
    </div>
  );
};
