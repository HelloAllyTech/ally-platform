import { useState } from "react";

import { type HubPersonRef, useGetHubPeopleOptionsQuery } from "@api/productHub";

import { pickerLabeller } from "../pickerLabels";
import { useHubSignedIn } from "../useHubSignedIn";

/**
 * 12-24: who leads what a product owner accepts. Someone is picked from the start, so accepting
 * takes two clicks: whoever raised it, else the owner deciding. The dialog names them and the
 * list stays there to choose anyone else.
 */
export const useAcceptPerson = (raisedBy?: number | null) => {
  const { userId: me } = useHubSignedIn();
  const { data } = useGetHubPeopleOptionsQuery();
  const [picked, setPerson] = useState<string | null>(null);
  const people: HubPersonRef[] = data ?? [];
  const first = [raisedBy, me].find(id => id != null && people.some(p => p.userId === id));
  return {
    people,
    person: picked ?? (first != null ? String(first) : ""),
    setPerson,
    labelOf: pickerLabeller(people),
  };
};
