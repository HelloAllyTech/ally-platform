import { FC } from "react";

import { RowButton } from "@ally-ui-mono/design-system";

import { PopupWrapper } from "../popup-wrapper";

export interface OptionItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
  onClick: () => void;
}

interface OptionsPopupProps {
  isOpen: boolean;
  onClose: () => void;
  options: OptionItem[];
  anchorElement?: HTMLElement | null;
  className?: string;
}

const OptionButton: FC<{
  option: OptionItem;
  onClick: (option: OptionItem) => void;
}> = ({ option, onClick }) => (
  <RowButton onClick={() => onClick(option)}>
    {option.icon && <span className="flex items-center justify-center w-6 h-6">{option.icon}</span>}
    <span className="ds-type-body text-ds-ink">{option.label}</span>
  </RowButton>
);

export const OptionsPopup: FC<OptionsPopupProps> = ({
  isOpen,
  onClose,
  options,
  anchorElement,
  className = "",
}) => {
  const handleOptionClick = (option: OptionItem) => {
    option.onClick();
    onClose();
  };

  return (
    <PopupWrapper
      isOpen={isOpen}
      onClose={onClose}
      anchorElement={anchorElement}
      className={className}
    >
      <div className="py-1">
        {options.map(option => (
          <OptionButton key={option.id} option={option} onClick={handleOptionClick} />
        ))}
      </div>
    </PopupWrapper>
  );
};
