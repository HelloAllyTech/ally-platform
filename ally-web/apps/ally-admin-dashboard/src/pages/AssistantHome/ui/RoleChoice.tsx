import React, { useId } from "react";

import { Input } from "@components/input";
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
}> = ({ legend, value, onChange, disabled }) => {
  const name = useId();
  return (
    <fieldset className="ally-role-choice" disabled={disabled} data-testid="role-choice">
      <legend className="ally-sr-only">{legend}</legend>
      {ROLE_ORDER.map(role => (
        <label key={role} className={`ally-role-choice__item${value === role ? " is-on" : ""}`}>
          <Input
            type="radio"
            name={name}
            className="ally-role-choice__radio !h-4 !w-4"
            checked={value === role}
            onChange={() => onChange(role)}
          />
          <span>
            <span className="ally-role-choice__name">{PEOPLE.roles[role]}</span>
            {value === role && (
              <span className="ally-small ally-role-choice__help">{PEOPLE.roleHelp[role]}</span>
            )}
          </span>
        </label>
      ))}
    </fieldset>
  );
};
