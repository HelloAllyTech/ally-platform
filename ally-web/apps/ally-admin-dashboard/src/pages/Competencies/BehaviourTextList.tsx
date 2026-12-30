import { FC } from "react";

import { Button as DsButton, Input } from "@ally-ui-mono/design-system";
import { Close } from "@assets";
import { FormLabel } from "@components";

interface BehaviourTextListProps {
  label: string;
  values: string[];
  onChange: (next: string[]) => void;
}

/**
 * Free-text behaviour editor: a label with a "+" to append rows, each row a
 * plain text input the superadmin can type anything into. No dropdown / no
 * fixed option list. Blank rows are allowed while editing and filtered out on
 * save by the parent.
 */
export const BehaviourTextList: FC<BehaviourTextListProps> = ({ label, values, onChange }) => {
  const update = (index: number, text: string) =>
    onChange(values.map((v, i) => (i === index ? text : v)));

  const add = () => onChange([...values, ""]);

  const remove = (index: number) => onChange(values.filter((_, i) => i !== index));

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <FormLabel>{label}</FormLabel>
        <DsButton
          variant="link"
          size="sm"
          onClick={add}
          aria-label={`Add ${label}`}
          icon={<span aria-hidden>+</span>}
        >
          Add
        </DsButton>
      </div>

      {values.length === 0 ? (
        <p className="text-sm text-typography-600">No behaviours yet. Click “Add” to add one.</p>
      ) : (
        <div className="flex flex-col gap-2">
          {values.map((value, index) => (
            <div key={index} className="flex items-center gap-2">
              <div className="min-w-0 flex-1">
                <Input
                  type="text"
                  value={value}
                  aria-label={`${label} ${index + 1}`}
                  onChange={e => update(index, e.target.value)}
                  placeholder="Type a behaviour…"
                />
              </div>
              <DsButton
                variant="ghost"
                size="sm"
                iconOnly
                onClick={() => remove(index)}
                aria-label="Remove behaviour"
                icon={<Close />}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
