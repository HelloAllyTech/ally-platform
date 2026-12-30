import React, { useState } from "react";

import { ThreeDot } from "@icons";

import { BarButton } from "@ally-ui-mono/design-system";
import { en } from "@constants";

import { MoreSheetContent } from "./RoadmapAreaNav";
import { useRoadmapRole } from "../../../Opportunity/access/RoadmapGate";
import { BottomSheet } from "../../../Opportunity/components/BottomSheet";

/**
 * The phone's bottom bar on the two pages left of the old Roadmap: ⋯ opens Agent and Settings for
 * the roles that have them. It keeps clear of the home indicator.
 */
export const RoadmapBottomBar: React.FC = () => {
  const copy = en.roadmapV2.mobile;
  const { role } = useRoadmapRole();
  const [moreOpen, setMoreOpen] = useState(false);
  return (
    <nav
      aria-label={copy.bottomNav}
      className="fixed inset-x-0 bottom-0 z-[30] flex border-t border-border-light bg-white"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <BarButton onClick={() => setMoreOpen(true)} aria-haspopup="dialog">
        <ThreeDot size={20} aria-hidden />
        {en.roadmapV2Tools.tabs.more}
      </BarButton>
      <BottomSheet
        open={moreOpen}
        onClose={() => setMoreOpen(false)}
        title={en.roadmapV2Tools.tabs.moreTitle}
        closeLabel={copy.close}
      >
        <MoreSheetContent role={role} onNavigate={() => setMoreOpen(false)} />
      </BottomSheet>
    </nav>
  );
};
