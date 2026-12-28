import { FC, ReactNode } from "react";

import { Tabs } from "@ally-ui-mono/design-system";

export interface LanguageTab {
  id: string;
  label: string;
}

interface LanguageTabPanelProps {
  tabs: LanguageTab[];
  activeTabId: string | null;
  onTabChange: (id: string) => void;
  children: ReactNode;
}

export const LanguageTabPanel: FC<LanguageTabPanelProps> = ({
  tabs,
  activeTabId,
  onTabChange,
  children,
}) => (
  <div className="border border-border-light rounded-md overflow-hidden bg-white">
    {tabs.length > 1 && (
      <Tabs
        label="Languages"
        value={activeTabId ?? ""}
        onValueChange={onTabChange}
        items={tabs.map(tab => ({ value: tab.id, label: tab.label, content: null }))}
      />
    )}
    {children}
  </div>
);
