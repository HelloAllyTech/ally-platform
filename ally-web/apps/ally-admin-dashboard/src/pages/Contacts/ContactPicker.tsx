import { FC, useMemo } from "react";

import { Combobox, Field } from "@ally-ui-mono/design-system";
import type { CrmContact } from "@api";

interface PickerItem {
  id: string;
  label: string;
}

interface ContactPickerProps {
  id: string;
  label: string;
  placeholder: string;
  contacts: CrmContact[];
  /** The chosen contact's id, or "" for none. */
  value: string;
  onChange: (contactId: string) => void;
  disabled?: boolean;
}

/**
 * Pick one contact from the whole list by typing part of a name or organization. The design
 * language's combobox rather than a native `<select>`: with hundreds of contacts a plain menu is
 * useless, and the native one can't search.
 */
export const ContactPicker: FC<ContactPickerProps> = ({
  id,
  label,
  placeholder,
  contacts,
  value,
  onChange,
  disabled,
}) => {
  const items = useMemo<PickerItem[]>(
    () =>
      contacts.map(c => ({
        id: c.id,
        label: c.organization ? `${c.fullName} · ${c.organization}` : c.fullName,
      })),
    [contacts],
  );
  const options = useMemo(() => items.map(i => ({ value: i.id, label: i.label })), [items]);
  return (
    <Field label={label}>
      <Combobox
        id={id}
        placeholder={placeholder}
        disabled={disabled}
        options={options}
        value={value}
        onValueChange={onChange}
      />
    </Field>
  );
};
