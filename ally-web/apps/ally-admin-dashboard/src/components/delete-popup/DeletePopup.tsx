import { FC, useState } from "react";

import { Button as DsButton, Checkbox } from "@ally-ui-mono/design-system";
import { CustomImage } from "@ally-ui-mono/ui-shared";
import { Close } from "@assets";
import { Button } from "@components";
import { DeleteSimulationPopupProps, ButtonVariant } from "@components/types";
import { en } from "@constants";

export const DeletePopup: FC<DeleteSimulationPopupProps> = ({
  isOpen,
  onClose,
  cardData,
  title,
  description,
  onConfirmDelete,
}) => {
  const [isConfirmed, setIsConfirmed] = useState(false);

  if (!isOpen || !cardData) return null;

  const handleConfirmDelete = () => {
    if (isConfirmed) {
      onConfirmDelete();
      setIsConfirmed(false); // Reset for next time
    }
  };

  const handleClose = () => {
    setIsConfirmed(false); // Reset checkbox when closing
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      <div className="absolute inset-0 bg-black bg-opacity-50" onClick={handleClose} />
      <div className="relative bg-white rounded-none shadow-xl max-w-md w-full mx-4 max-h-[90dvh] overflow-y-auto animate-in fade-in-0 zoom-in-95 duration-200 px-4 sm:px-[32px] py-[24px] text-typography-900 font-primary">
        {/* Close button */}
        <div className="absolute right-2 top-2">
          <DsButton
            variant="ghost"
            size="sm"
            iconOnly
            onClick={handleClose}
            aria-label={en.common.close}
            icon={<Close width={24} height={24} />}
          />
        </div>

        {/* Header */}
        <div className="text-center mb-2">
          {title || (
            <h2 className="text-2xl font-medium font-primary">
              {en.simulation.deleteDescription}
              <span className="italic font-semibold ml-1">
                {en.simulation.simulation.toLowerCase()}
              </span>
              ?
            </h2>
          )}
        </div>

        {/* Simulation details card */}
        <div className="rounded-none p-2 mb-3 flex items-center gap-4 border border-border-light">
          <div className="w-20 sm:w-24 h-16 rounded-none flex-shrink-0 flex items-center justify-center">
            <CustomImage
              src={cardData.coverImageUrl}
              alt={cardData.title}
              className="w-full h-full object-cover rounded-none"
            />
          </div>
          <div className="flex-1 min-w-0">
            <h3 className="text-lg truncate">{cardData.title}</h3>
            <p className="text-typography-800 text-base mt-1 line-clamp-2">
              {cardData.description}
            </p>
          </div>
        </div>

        {/* Confirmation checkbox */}
        <div className="mb-4">
          <Checkbox
            label={description || en.simulation.deleteConfirmationText}
            checked={isConfirmed}
            onCheckedChange={setIsConfirmed}
          />
        </div>

        {/* Action buttons */}
        <div className="flex flex-col-reverse sm:flex-row gap-3">
          <Button variant={ButtonVariant.SECONDARY} onClick={handleClose} className="flex-1">
            {en.simulation.cancel}
          </Button>
          <Button
            variant={ButtonVariant.DESTRUCTIVE}
            onClick={handleConfirmDelete}
            disabled={!isConfirmed}
            className="flex-1"
          >
            {en.simulation.deleteForever}
          </Button>
        </div>
      </div>
    </div>
  );
};
