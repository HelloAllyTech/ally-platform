import { Switch } from "@ally-ui-mono/design-system";

/** An on/off switch whose name is read out but not drawn; the row it sits in says what it does. */
export const ToggleSwitch: React.FC<{
  enabled: boolean;
  onChange: (enabled: boolean) => void;
  label?: string;
  disabled?: boolean;
}> = ({ enabled, onChange, label, disabled = false }) => (
  <Switch
    hideLabel
    label={label ?? "Toggle"}
    checked={enabled}
    onCheckedChange={onChange}
    disabled={disabled}
  />
);
