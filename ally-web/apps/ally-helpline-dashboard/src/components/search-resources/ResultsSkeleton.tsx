import { FC } from "react";

import { Skeleton, Spinner } from "@ally-ui-mono/design-system";

/** The shape of the search results while the first page loads: tabs, three cards. */
const ResultsSkeleton: FC<{ label: string }> = ({ label }) => (
  <div aria-busy="true">
    <div className="mx-auto mt-8 flex w-full flex-col gap-6">
      <div className="flex gap-8 border-b border-ds-line pb-2">
        {[1, 2, 3, 4, 5].map(i => (
          <div key={i} className="w-16">
            <Skeleton />
          </div>
        ))}
      </div>
      <div className="flex flex-col gap-4">
        {[1, 2, 3].map(i => (
          <div key={i} className="rounded-ds-card border border-ds-line bg-ds-surface p-ds-4">
            <div className="mb-3 w-20">
              <Skeleton />
            </div>
            <div className="mb-2 w-3/4">
              <Skeleton />
            </div>
            <Skeleton lines={3} />
          </div>
        ))}
      </div>
      <div className="flex justify-center">
        <Spinner size="sm" label={label} showLabel />
      </div>
    </div>
  </div>
);

export default ResultsSkeleton;
