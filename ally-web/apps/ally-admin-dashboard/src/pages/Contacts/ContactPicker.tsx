import { FC, useMemo } from "react";

import { ComboBox } from "@ally-ui-mono/ui-shared";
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
  const selected = items.find(i => i.id === value) ?? null;
  return (
    <ComboBox
      id={id}
      titleText={label}
      placeholder={placeholder}
      disabled={disabled}
      items={items}
      selectedItem={selected}
      itemToString={(item: PickerItem | null) => item?.label ?? ""}
      shouldFilterItem={({ item, inputValue }: { item: PickerItem; inputValue: string }) =>
        !inputValue || item.label.toLowerCase().includes(inputValue.trim().toLowerCase())
      }
      onChange={({ selectedItem }: { selectedItem: PickerItem | null | undefined }) =>
        onChange(selectedItem?.id ?? "")
      }
    />
  );
};
