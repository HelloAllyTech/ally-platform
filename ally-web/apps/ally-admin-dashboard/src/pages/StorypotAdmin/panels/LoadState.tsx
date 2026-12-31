import React from "react";

import { Button, EmptyState, LoadingRegion, Skeleton } from "@ally-ui-mono/design-system";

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
  ) : (
    <LoadingRegion loading={loading} skeleton={<Skeleton lines={6} />}>
      {children}
    </LoadingRegion>
  );
