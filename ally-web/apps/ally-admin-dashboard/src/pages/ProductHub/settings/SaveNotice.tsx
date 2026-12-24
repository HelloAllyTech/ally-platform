import React from "react";

import { Close } from "@carbon/icons-react";

import { Button as DsButton } from "@ally-ui-mono/design-system";

import { hubCopy } from "../copy";
import { Button } from "../HubButton";

export interface SaveNoticeState {
  kind: "success" | "error" | "info";
  text: string;
  /** Someone saved a newer version meanwhile: offer to load it. */
  conflict?: boolean;
}

const tone: Record<SaveNoticeState["kind"], string> = {
  success: "border-success-400 bg-success-50",
  info: "border-primary-500 bg-primary-50",
  error: "border-destructive-500 bg-destructive-50",
};

/**
 * What a save did, under the editor that made it [BL-0062]. Carbon's InlineNotification can't hold
 * a button, and a conflict needs one ("Load the latest"), so this is its own small strip.
 */
export const SaveNotice: React.FC<{
  notice: SaveNoticeState;
  onClose: () => void;
  onReloadLatest?: () => void;
  testId: string;
}> = ({ notice, onClose, onReloadLatest, testId }) => (
  <div
    role={notice.kind === "error" ? "alert" : "status"}
    data-testid={testId}
    className={`flex flex-wrap items-center gap-3 border-l-[3px] px-4 py-3 text-base text-typography-900 ${tone[notice.kind]}`}
  >
    <span className="min-w-0 flex-[1_1_240px]">{notice.text}</span>
    {notice.conflict && onReloadLatest && (
      <Button kind="tertiary" size="sm" onClick={onReloadLatest}>
        {hubCopy.settings.reloadLatest}
      </Button>
    )}
    <DsButton
      variant="ghost"
      size="sm"
      iconOnly
      aria-label={hubCopy.settings.dismiss}
      onClick={onClose}
      icon={<Close size={16} aria-hidden />}
    />
  </div>
);
