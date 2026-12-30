import React, { useEffect, useState } from "react";

import { toast } from "sonner";

import { Button as DsButton, Tooltip, TooltipProvider } from "@ally-ui-mono/design-system";
import { TooltipIcon } from "@assets";
import { en } from "@constants";
import type { RoadmapItemDetail } from "@types";

import { useMarkRoadmapReleasedMutation } from "../../../api/roadmapV2Flow";
import { haptic } from "../../../motion/index";
import { errorMessage } from "../utils/apiErrors";

/**
 * Mark released: the builder's (or an Owner's) click, and the only way an idea reaches Released.
 * One-way, so the first click asks and the second confirms.
 */
export const MarkReleasedButton: React.FC<{
  item: RoadmapItemDetail;
  fullWidth?: boolean;
  /** Beside another primary step (Build, Merge, Release): a secondary button (US-32). */
  secondary?: boolean;
}> = ({ item, fullWidth, secondary }) => {
  const copy = en.roadmapV2.session;
  const [mark, { isLoading }] = useMarkRoadmapReleasedMutation();
  const [confirming, setConfirming] = useState(false);
  useEffect(() => {
    if (!confirming) return undefined;
    const timer = window.setTimeout(() => setConfirming(false), 5000);
    return () => window.clearTimeout(timer);
  }, [confirming]);
  return (
    <span className={`inline-flex items-center gap-1 ${fullWidth ? "w-full" : ""}`}>
      <DsButton
        variant={confirming ? "danger" : secondary ? "secondary" : "primary"}
        fullWidth={fullWidth}
        disabled={isLoading}
        onClick={async () => {
          if (!confirming) {
            setConfirming(true);
            return;
          }
          setConfirming(false);
          try {
            await mark(item.code).unwrap();
            haptic([10, 40, 10]);
            toast.success(copy.released);
          } catch (error) {
            toast.error(errorMessage(error) ?? copy.markReleasedFailed);
          }
        }}
      >
        {confirming ? copy.markReleasedConfirm(item.code) : copy.markReleased}
      </DsButton>
      {!fullWidth && (
        <TooltipProvider>
          <Tooltip label={copy.markReleasedHelp}>
            <DsButton
              variant="ghost"
              size="sm"
              iconOnly
              icon={<TooltipIcon />}
              aria-label={copy.markReleasedHelp}
            />
          </Tooltip>
        </TooltipProvider>
      )}
    </span>
  );
};
