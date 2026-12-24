import { FC, useState } from "react";

import { Button as DsButton } from "@ally-ui-mono/design-system";
import { Tooltip } from "@components/design-system-v2/adapters/Controls";
import { ButtonVariant } from "@components/types";
import { useSlotImageJobs } from "@hooks/useImageStudioJobs";

import { IMAGE_STUDIO_COPY as copy } from "./copy";
import { GenerateImageModal, GenerateImageModalProps } from "./GenerateImageModal";
import { Button } from "../button";

export type ImageSourceControlsProps = Omit<GenerateImageModalProps, "onClose"> & {
  disabled?: boolean;
};

/**
 * The "✨ Generate" button beside a slot's own upload control, plus a chip
 * that says when this slot has images in flight or waiting for review. Loaded
 * on demand by `ImageSourceField`.
 */
const ImageSourceControls: FC<ImageSourceControlsProps> = ({ disabled = false, ...modalProps }) => {
  const [isOpen, setIsOpen] = useState(false);
  const { pendingCount, readyCount, error } = useSlotImageJobs(modalProps.slotKey);

  const chip =
    pendingCount > 0
      ? copy.chipGenerating
      : readyCount > 0
        ? copy.chipReady(readyCount)
        : error
          ? copy.chipFailed
          : null;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Tooltip label={copy.generateTooltip} align="top">
        <Button
          type="button"
          variant={ButtonVariant.SECONDARY}
          className="!h-9 text-sm whitespace-nowrap"
          onClick={() => setIsOpen(true)}
          disabled={disabled}
          aria-label={copy.generateAria}
          aria-haspopup="dialog"
        >
          {copy.generate}
        </Button>
      </Tooltip>
      {chip && (
        <DsButton
          variant="secondary"
          size="sm"
          onClick={() => setIsOpen(true)}
          icon={
            pendingCount > 0 ? (
              <span
                aria-hidden="true"
                className="inline-block h-3 w-3 animate-spin rounded-full border-b-2 border-primary-500"
              />
            ) : undefined
          }
        >
          {chip}
        </DsButton>
      )}
      {isOpen && (
        <GenerateImageModal
          {...modalProps}
          onAccept={image => {
            setIsOpen(false);
            modalProps.onAccept(image);
          }}
          onClose={() => setIsOpen(false)}
        />
      )}
    </div>
  );
};

export default ImageSourceControls;
