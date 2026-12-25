import { FC, useEffect, useState } from "react";

import { Button, Dialog, RowButton } from "@ally-ui-mono/design-system";
import { Tick } from "@src/assets";

export interface Option {
  value: string;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}

interface OptionSelectionPopoverProps {
  isOpen: boolean;
  onClose: () => void;
  onSelect: (value: string) => void;
  options: Option[];
  title: string;
  description: string;
  buttonText: string;
}

export const OptionSelectionPopover: FC<OptionSelectionPopoverProps> = ({
  isOpen,
  onClose,
  onSelect,
  options,
  title,
  description,
  buttonText,
}) => {
  const [selectedType, setSelectedType] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen && selectedType !== null) {
      setTimeout(() => {
        setSelectedType(null);
      }, 0);
    }
  }, [isOpen, selectedType]);

  const handleSelect = (value: string) => {
    setSelectedType(value);
  };

  const handleConfirm = () => {
    if (selectedType) {
      onSelect(selectedType);
      onClose();
    }
  };

  if (!isOpen) return null;

  return (
    <Dialog
      open={isOpen}
      onOpenChange={open => {
        if (!open) onClose();
      }}
      title={title}
      description={description}
      footer={
        <Button onClick={handleConfirm} disabled={!selectedType}>
          {buttonText}
        </Button>
      }
    >
      <div className="grid grid-cols-1 gap-2 custom-scrollbar">
        {options.map(option => {
          const Icon = option.icon;
          const isSelected = selectedType === option.value;
          return (
            <RowButton
              key={option.value}
              selected={isSelected}
              onClick={() => handleSelect(option.value)}
            >
              <span className="flex-shrink-0 mt-1">
                <Icon className="w-5 h-5" />
              </span>
              <span className="flex-1">
                <span className="block ds-type-body text-ds-ink">{option.label}</span>
                <span className="block ds-type-body-compact text-ds-muted">
                  {option.description}
                </span>
              </span>
              {isSelected && (
                <span className="flex-shrink-0 text-ds-accent">
                  <Tick width={15} height={20} />
                </span>
              )}
            </RowButton>
          );
        })}
      </div>
    </Dialog>
  );
};
