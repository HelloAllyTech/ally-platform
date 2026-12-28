import { FC } from "react";

import { Button as DsButton, SidePanel } from "@ally-ui-mono/design-system";

import { DrawerProps } from "./types";

const Drawer: FC<DrawerProps> = ({
  open,
  onClose,
  children,
  title,
  toolbar,
  headerButtons,
  bodyClassName,
  size,
}) => {
  const visibleButtons = headerButtons?.filter(button => button.show) ?? [];

  return (
    <SidePanel
      open={open}
      onOpenChange={next => {
        if (!next) onClose();
      }}
      size={size}
      title={title ?? ""}
    >
      <div className="flex flex-col gap-ds-4 h-full" data-testid="drawer-content">
        {toolbar && <div data-testid="drawer-toolbar">{toolbar}</div>}
        {visibleButtons.length > 0 && (
          <div
            className="flex items-center justify-end gap-ds-3"
            data-testid="drawer-header-buttons"
          >
            {visibleButtons.map(button => (
              <DsButton
                key={button.alt}
                title={button.text || undefined}
                data-testid={`drawer-header-button-${button.alt}`}
                variant="ghost"
                iconOnly
                aria-label={button.text || button.alt}
                icon={button.icon}
                onClick={button.onClick}
              />
            ))}
          </div>
        )}
        <div className={`flex-1 ${bodyClassName ?? ""}`} data-testid="drawer-body">
          {children}
        </div>
      </div>
    </SidePanel>
  );
};

export default Drawer;
