import React from "react";

import { Button } from "@ally-ui-mono/design-system";
import { Plus } from "@assets";

export interface EmptyStateProps {
  title: string;
  subtitle?: string;
  actionLabel?: string;
  onAction?: () => void;
  className?: string;
  hideActionButton?: boolean;
  /** A picture under the text (decorative: give it `aria-hidden`). */
  illustration?: React.ReactNode;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  title,
  subtitle,
  actionLabel,
  onAction,
  className,
  hideActionButton = false,
  illustration,
}) => {
  return (
    <div
      className={`w-full py-[15%] flex flex-col items-center justify-center text-center ${className ?? ""}`}
    >
      <h2 className="font-normal text-2xl text-typography-900 mb-2">{title}</h2>
      {subtitle && (
        <p className="max-w-xl text-typography-800 text-base mb-4 w-full min-w-[250px]">
          {subtitle}
        </p>
      )}
      {illustration && <div className="mt-2 mb-4">{illustration}</div>}
      {actionLabel && !hideActionButton && (
        <Button onClick={onAction} icon={<Plus />}>
          {actionLabel}
        </Button>
      )}
    </div>
  );
};
