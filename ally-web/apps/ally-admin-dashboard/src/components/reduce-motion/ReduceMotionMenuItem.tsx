import React from "react";

import { Switch } from "@ally-ui-mono/design-system";
import { en } from "@constants";

import { useReduceMotionSwitch } from "../../motion/roadmapMotion";

/**
 * The in-app **Reduce motion** switch, in the user menu (plans/roadmap-builder-merge §4.18). It sits
 * alongside the device's `prefers-reduced-motion`: either one turns movement into quick fades in
 * Roadmap. Kept in this browser (localStorage), like the colour mode.
 */
export const ReduceMotionMenuItem: React.FC = () => {
  const [on, setOn] = useReduceMotionSwitch();
  const copy = en.roadmapV2.reduceMotion;
  return (
    <div className="px-4 py-2" title={copy.help} onMouseDown={event => event.preventDefault()}>
      <Switch label={copy.label} checked={on} onCheckedChange={setOn} />
    </div>
  );
};
