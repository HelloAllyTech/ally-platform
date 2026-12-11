import type { ListDefinitionView } from '../lists/list-definitions.service';
import { ListFieldType } from '../enum/list.enum';
import { relationTarget } from '../lists/list-fields';

/** A contact label that is not a name: an email, a phone number, or "Visitor · 4821". */
const NOT_A_NAME = /@|^\+?[\d\s()-]{8,}$|^Visitor · \d{4}$/;

/** "Callback requests" → "Callback request", "Admissions enquiries" → "Admissions enquiry". */
export function oneOf(listName: string): string {
  const name = listName.trim();
  if (/ies$/i.test(name)) return name.replace(/ies$/i, 'y');
  if (/[^s]s$/i.test(name)) return name.slice(0, -1);
  return name;
}

/**
 * TE1 findings (#20): the person's card for an entry titled by who asked (Callback requests'
 * `requester`) said their email ("mt.faiz@example.org") when no name was known. The card says the
 * name when there is one, else the entry's kind ("Callback request"). The owner's screens keep the
 * Inbox label (name, else email), so the team can still tell people apart.
 */
export function cardTitle(list: ListDefinitionView, title: string): string {
  const field = list.fields.find((f) => f.key === list.settings?.title_field);
  const byContact =
    field?.type === ListFieldType.RELATION &&
    relationTarget(field) === 'contact';
  if (!byContact) return title;
  const label = (title ?? '').trim();
  return label && !NOT_A_NAME.test(label) ? label : oneOf(list.name);
}
