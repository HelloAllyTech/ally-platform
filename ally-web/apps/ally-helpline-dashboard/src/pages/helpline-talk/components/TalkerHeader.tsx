import { FC } from "react";

import { LogOut, MoreVertical } from "lucide-react";
import { useTranslation } from "react-i18next";

import { Button, Menu } from "@ally-ui-mono/design-system";
import type { HelplineOrg } from "@types";

export interface TalkerMenuItem {
  key: string;
  label: string;
  onSelect: () => void;
  destructive?: boolean;
}

interface TalkerHeaderProps {
  org: HelplineOrg | null;
  subtitle?: string | null;
  onQuickExit: () => void;
  /** Kebab menu items; the menu is hidden when empty. */
  menuItems?: TalkerMenuItem[];
}

/**
 * Org name + logo on the left, the always-visible labelled Quick exit on the
 * right (it must be findable in a second, so it is a real button with text, not
 * an icon), and an optional kebab for the rarer actions.
 */
export const TalkerHeader: FC<TalkerHeaderProps> = ({ org, subtitle, onQuickExit, menuItems }) => {
  const { t } = useTranslation();
  const orgName = org?.name ?? "";

  return (
    <header className="sticky top-0 z-30 border-b border-border-light bg-white">
      <div className="relative mx-auto flex max-w-2xl items-center gap-2 px-4 py-2">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          {org?.logoUrl && (
            <img
              src={org.logoUrl}
              alt=""
              className="h-8 w-8 flex-shrink-0 rounded-md object-contain"
              referrerPolicy="no-referrer"
            />
          )}
          <div className="min-w-0">
            <p className="truncate font-primary text-base font-medium text-typography-900">
              {orgName}
            </p>
            {subtitle && (
              <p className="truncate font-primary text-sm text-typography-700">{subtitle}</p>
            )}
          </div>
        </div>

        {menuItems && menuItems.length > 0 && (
          <Menu
            trigger={
              <Button
                variant="ghost"
                iconOnly
                aria-label={t("helplineTalker.header.moreOptions")}
                icon={<MoreVertical aria-hidden="true" className="h-5 w-5" />}
              />
            }
            items={menuItems.map(item => ({
              id: item.key,
              label: item.label,
              danger: item.destructive,
              onSelect: item.onSelect,
            }))}
          />
        )}

        <Button
          variant="secondary"
          onClick={onQuickExit}
          title={t("helplineTalker.header.quickExitHint")}
          data-testid="helpline-quick-exit"
          icon={<LogOut aria-hidden="true" className="h-4 w-4" />}
        >
          {t("helplineTalker.header.quickExit")}
        </Button>
      </div>
    </header>
  );
};
