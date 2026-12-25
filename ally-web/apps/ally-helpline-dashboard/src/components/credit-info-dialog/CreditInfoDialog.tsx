import { FC, useEffect } from "react";

import { Dialog } from "@ally-ui-mono/design-system";
import { NoCreditLeft } from "@assets";

import { CreditInfoProps } from "./types";

const CreditInfoDialog: FC<CreditInfoProps> = ({
  open,
  onClose,
  title,
  description,
  autoCloseDuration,
}) => {
  useEffect(() => {
    if (open && autoCloseDuration) {
      const timer = setTimeout(() => onClose(), autoCloseDuration);
      return () => clearTimeout(timer);
    }
    return () => {};
  }, [open, autoCloseDuration, onClose]);

  return (
    <Dialog
      open={open}
      onOpenChange={next => {
        if (!next) onClose();
      }}
      size="sm"
      title={title}
    >
      <div className="flex flex-col items-center justify-center gap-6 pb-4">
        <NoCreditLeft />
        <div className="flex justify-center text-center text-xl">{description}</div>
      </div>
    </Dialog>
  );
};

export default CreditInfoDialog;
