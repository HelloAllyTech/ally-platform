import React from "react";

import { Button } from "@ally-ui-mono/design-system";
import { DoubleArrowRight } from "@assets";

/** The admin side panel, as LlmModelCatalogPanel draws it: full width on a phone, half from md. */
export const SidePanel: React.FC<{
  onClose: () => void;
  actions?: React.ReactNode;
  testId?: string;
  children: React.ReactNode;
}> = ({ onClose, actions, testId, children }) => (
  <div className="fixed inset-0 z-50 flex" data-testid={testId}>
    <div className="flex-1 bg-black bg-opacity-50" onClick={onClose} />
    <div className="w-full md:w-[50%] md:min-w-[600px] bg-white shadow-xl border-l-[1px] border-border-light overflow-y-auto overflow-x-hidden custom-scrollbar">
      <div className="flex items-center justify-between gap-3 px-4 md:px-10 py-4 border-b border-border-light">
        <Button
          variant="ghost"
          iconOnly
          icon={<DoubleArrowRight />}
          onClick={onClose}
          aria-label="Close panel"
        />
        <div className="flex flex-wrap items-center justify-end gap-2">{actions}</div>
      </div>
      <div className="px-4 md:px-10 pt-4 md:pt-6 pb-10 space-y-5">{children}</div>
    </div>
  </div>
);

/** A labelled form field with optional help text. */
export const Field: React.FC<{
  id: string;
  label: string;
  help?: string;
  children: React.ReactNode;
}> = ({ id, label, help, children }) => (
  <div className="min-w-0">
    <label htmlFor={id} className="block ds-type-label text-ds-ink mb-ds-1">
      {label}
    </label>
    {children}
    {help && <p className="mt-ds-1 ds-type-caption text-ds-muted">{help}</p>}
  </div>
);
