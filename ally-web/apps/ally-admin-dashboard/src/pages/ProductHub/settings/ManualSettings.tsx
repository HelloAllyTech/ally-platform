import React from "react";

import { InlineLoading } from "@ally-ui-mono/ui-shared";
import { useGetManualStateQuery } from "@api";
import { ManualAdminSections } from "@pages/Roadmap/manual/components/AdminDrawer";

import "../../../components/v2/core/tokens.css";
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
  if (isLoading) body = <InlineLoading description={c.loading} />;
  else if (isError && !state)
    body = <HubLoadFailed label={liveCopy.failed} onRetry={refetch} className="text-[14px]" />;
  else if (!state?.canAdminister) {
    body = (
      <p
        role="note"
        className="m-0 border-l-[3px] border-[#0f62fe] bg-white px-4 py-3 text-[14px] text-typography-900"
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
          className="m-0 text-[20px] font-semibold text-typography-900"
        >
          {c.title}
        </h2>
        <p className="m-0 mt-1 text-[14px] text-[#525252]">{c.intro}</p>
      </div>
      {body}
    </section>
  );
};

export default ManualSettings;
