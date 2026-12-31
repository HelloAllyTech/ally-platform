import React from "react";

import { Button, EmptyState, Skeleton } from "@ally-ui-mono/design-system";

import { STAFF_COPY } from "../copy";

/** The loading and error states every staff panel shares. */
export const LoadState: React.FC<{
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  children: React.ReactNode;
}> = ({ loading, error, onRetry, children }) =>
  error ? (
    <EmptyState
      title={STAFF_COPY.common.loadError}
      action={
        <Button variant="secondary" onClick={onRetry}>
          {STAFF_COPY.common.tryAgain}
        </Button>
      }
    />
  ) : loading ? (
    <Skeleton lines={6} />
  ) : (
    <>{children}</>
  );
