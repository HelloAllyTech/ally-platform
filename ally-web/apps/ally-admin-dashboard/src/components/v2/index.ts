/**
 * Agents v2 dashboard components (DESIGN.md §4), on top of `./core` (which the bot page uses on
 * its own). Importing this module loads the v2 fonts, tokens and component styles.
 */
import "../good-bots/good-bots.css";
import "./forms.css";
import "../good-bots/split.css";

export * from "./core";
export { SourceChip } from "./Cards";
export { GapCard, PhonePreview, SafetyCard, SplitBuild } from "../good-bots";
export type { GapCardLabels, SplitBuildLabels } from "../good-bots";
export { DatePicker, Select, Switch, TimePicker, timesOfDay } from "./Forms";
export type { PickerLabels, SelectOption } from "./Forms";
