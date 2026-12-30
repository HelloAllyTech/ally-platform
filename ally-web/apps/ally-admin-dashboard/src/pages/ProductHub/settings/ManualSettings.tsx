import React from "react";

import { Spinner } from "@ally-ui-mono/design-system";
import { useGetManualStateQuery } from "@api";
import { ManualAdminSections } from "@pages/ProductManual/components/AdminDrawer";

import "../../../components/good-bots/legacy/tokens.css";
import { liveCopy } from "../copy";
import { HubLoadFailed } from "../hubLive";
import { manualCopy } from "../manual/copy";

const c = manualCopy.settings;

/**
 * Hub Settings › Manual (chunk 10j): the old Manual's settings drawer, as a page. Weekly updates,
 * the budget, Run now and recent runs, proposals, import and agent keys, through the same
 * components and the same `/v1/product-manual/admin` endpoints. The tab shows only to
 * `product_roadmap_manage` holders; `canAdminister` from `GET /state` (ally-be's own check) decides.
 */
export const ManualSettings: React.FC = () => {
  const { data: state, isLoading, isError, refetch } = useGetManualStateQuery();
  let body: React.ReactNode;
  if (isLoading) body = <Spinner label={c.loading} showLabel />;
  else if (isError && !state)
    body = <HubLoadFailed label={liveCopy.failed} onRetry={refetch} className="text-base" />;
  else if (!state?.canAdminister) {
    body = (
      <p
        role="note"
        className="m-0 border-l-[3px] border-primary-500 bg-white px-4 py-3 text-base text-typography-900"
      >
        {c.notManager}
      </p>
    );
  } else {
    body = (
      <div
        data-testid="hub-manual-settings"
        className="ally-v2 flex max-w-[44rem] flex-col gap-5 border border-solid border-border-light bg-white p-6"
      >
        <ManualAdminSections state={state} />
      </div>
    );
  }
  return (
    <section aria-labelledby="hub-manual-settings-title" className="flex flex-col gap-4">
      <div>
        <h2
          id="hub-manual-settings-title"
          className="m-0 text-xl font-semibold text-typography-900"
        >
          {c.title}
        </h2>
        <p className="m-0 mt-1 text-base text-typography-700">{c.intro}</p>
      </div>
      {body}
    </section>
  );
};

export default ManualSettings;
