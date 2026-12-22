import React, { useState } from "react";

import { useSetHandbookVisibilityMutation } from "@api";
import { Toggle as CarbonToggle } from "@components/design-system-v2/adapters/Controls";
import { en } from "@constants";

import { ConfirmDialog } from "./ConfirmDialog";
import { HelpTip } from "./HelpTip";

interface VisibilitySwitchProps {
  slug: string;
  visibility: string | undefined;
  /** The published version's number, or null before there is one (the switch is then off-limits). */
  versionNumber: number | null;
  /** Lets a caller open the "Make live" confirmation from its own primary button. */
  requestLive?: boolean;
  onRequestHandled?: () => void;
}

/**
 * Hidden / Live (PLAN §10.6), on the Overview and on Versions. Either way is instant and changes no
 * content, but readers notice, so it asks first and says exactly what readers will see. Before the
 * first version exists there is nothing to show, so the switch is disabled with the reason.
 */
export const VisibilitySwitch: React.FC<VisibilitySwitchProps> = ({
  slug,
  visibility,
  versionNumber,
  requestLive = false,
  onRequestHandled,
}) => {
  const copy = en.handbook.visibilitySwitch;
  const live = visibility === "live";
  const [asked, setAsked] = useState<"live" | "hidden" | null>(null);
  const [failed, setFailed] = useState(false);
  const [setVisibility, state] = useSetHandbookVisibilityMutation();

  const target = requestLive ? "live" : asked;
  const close = () => {
    setAsked(null);
    setFailed(false);
    onRequestHandled?.();
  };

  const confirm = () => {
    if (!target) return;
    setFailed(false);
    setVisibility({ slug, visibility: target })
      .unwrap()
      .then(close)
      .catch(() => setFailed(true));
  };

  const disabled = versionNumber === null && !live;
  const explain = disabled ? copy.noVersion : live ? copy.explainLive : copy.explainHidden;

  return (
    <div className="flex flex-col gap-1" data-testid="handbook-visibility-switch">
      <div className="flex items-end gap-2">
        <CarbonToggle
          id={`handbook-visibility-${slug}`}
          labelText={copy.label}
          labelA={copy.hidden}
          labelB={copy.live}
          toggled={live}
          disabled={disabled}
          size="sm"
          onToggle={(on: boolean) => {
            setFailed(false);
            setAsked(on ? "live" : "hidden");
          }}
        />
        <span className="pb-1">
          <HelpTip text={copy.tip} name={copy.label} />
        </span>
      </div>
      <p className="text-xs text-typography-700">{explain}</p>

      <ConfirmDialog
        open={target !== null}
        title={target === "live" ? copy.liveTitle : copy.hideTitle}
        confirmLabel={target === "live" ? copy.confirmLive : copy.confirmHide}
        cancelLabel={copy.cancel}
        isWorking={state.isLoading}
        failure={failed ? copy.failed : null}
        onConfirm={confirm}
        onClose={close}
        testId="handbook-visibility-dialog"
      >
        <p>{target === "live" ? copy.liveBody(versionNumber ?? 1) : copy.hideBody}</p>
      </ConfirmDialog>
    </div>
  );
};
