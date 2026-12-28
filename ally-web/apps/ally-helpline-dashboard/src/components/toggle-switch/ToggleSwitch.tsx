import { Switch } from "@ally-ui-mono/design-system";

export const ToggleSwitch: React.FC<{
  enabled: boolean;
  onChange: (enabled: boolean) => void;
  label?: string;
}> = ({ enabled, onChange, label }) => (
  <Switch
    label={<span className="sr-only">{label ?? "Toggle"}</span>}
    checked={enabled}
    onCheckedChange={onChange}
  />
);
