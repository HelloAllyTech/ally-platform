import React from "react";

import { Close } from "@carbon/icons-react";

import { Button } from "@ally-ui-mono/ui-shared";

import { hubCopy } from "../copy";

export interface SaveNoticeState {
  kind: "success" | "error" | "info";
  text: string;
  /** Someone saved a newer version meanwhile: offer to load it. */
  conflict?: boolean;
}

const tone: Record<SaveNoticeState["kind"], string> = {
  success: "border-[#24a148] bg-[#defbe6]",
  info: "border-[#0f62fe] bg-[#edf5ff]",
  error: "border-[#da1e28] bg-[#fff1f1]",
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
    className={`flex flex-wrap items-center gap-3 border-l-[3px] px-4 py-3 text-[14px] text-typography-900 ${tone[notice.kind]}`}
  >
    <span className="min-w-0 flex-[1_1_240px]">{notice.text}</span>
    {notice.conflict && onReloadLatest && (
      <Button kind="tertiary" size="sm" onClick={onReloadLatest}>
        {hubCopy.settings.reloadLatest}
      </Button>
    )}
    <button
      type="button"
      aria-label={hubCopy.settings.dismiss}
      onClick={onClose}
      className="inline-flex h-8 w-8 items-center justify-center hover:bg-black/5"
    >
      <Close size={16} aria-hidden />
    </button>
  </div>
);
