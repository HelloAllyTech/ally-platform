import React from "react";

import { RadioGroup } from "@ally-ui-mono/design-system";
import { ChatbotMemberRole } from "@types";

import { ROLE_ORDER } from "../access";
import { PEOPLE } from "../copy/people";

/**
 * UX2 (P17): one role, as radio buttons from most to least access, with the chosen one's
 * description under it. The API keeps a set of roles; each role already includes everything the
 * ones below it can do (`ally-be` `ROLE_CAPABILITIES`), so a choice is saved as that one role, and
 * a member holding several is shown at their highest.
 *
 * `value` null: nothing chosen yet (a new invite), so the owner must choose.
 */
export const highestRole = (roles: readonly ChatbotMemberRole[]): ChatbotMemberRole | null =>
  ROLE_ORDER.find(role => roles.includes(role)) ?? null;

export const RoleChoice: React.FC<{
  legend: string;
  value: ChatbotMemberRole | null;
  onChange: (role: ChatbotMemberRole) => void;
  disabled?: boolean;
}> = ({ legend, value, onChange, disabled }) => (
  <div className="ally-role-choice" data-testid="role-choice">
    <RadioGroup
      label={legend}
      value={value ?? ""}
      disabled={disabled}
      onValueChange={next => onChange(next as ChatbotMemberRole)}
      options={ROLE_ORDER.map(role => ({
        value: role,
        label: PEOPLE.roles[role],
        description: value === role ? PEOPLE.roleHelp[role] : undefined,
      }))}
    />
  </div>
);
