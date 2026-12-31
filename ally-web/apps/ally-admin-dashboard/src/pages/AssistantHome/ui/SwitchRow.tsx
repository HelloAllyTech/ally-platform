import React from "react";

import { Switch } from "@ally-ui-mono/design-system";

/** A library Switch with an optional hint line under it, as the Assistant home's settings rows draw them. */
export const SwitchRow: React.FC<{
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}> = ({ label, hint, checked, onChange, disabled }) => (
  <div className="ally-switchrow">
    <Switch label={label} checked={checked} onCheckedChange={onChange} disabled={disabled} />
    {hint && <p className="ally-field__hint ds-type-body-compact">{hint}</p>}
  </div>
);
