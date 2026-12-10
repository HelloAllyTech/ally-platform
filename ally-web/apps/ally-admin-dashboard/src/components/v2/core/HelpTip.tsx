import React, { useId } from "react";

/**
 * A "?" beside a control whose effect is not obvious from its label. The words show on hover and on
 * keyboard focus, and Esc hides them. The help words are also the button's accessible name, so it
 * never shares a name with the control it explains.
 */
export const HelpTip: React.FC<{
  label: string;
  side?: "top" | "bottom";
}> = ({ label, side = "top" }) => {
  const id = useId();
  return (
    <span className="ally-helptip">
      <button
        type="button"
        className="ally-helptip__button"
        aria-labelledby={id}
        onKeyDown={event => {
          if (event.key === "Escape") event.currentTarget.blur();
        }}
      >
        ?
      </button>
      <span role="tooltip" id={id} className={`ally-helptip__bubble ally-helptip__bubble--${side}`}>
        {label}
      </span>
    </span>
  );
};
