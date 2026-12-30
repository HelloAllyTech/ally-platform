/**
 * Agents v2 dashboard components (DESIGN.md §4), on top of `./core` (which the bot page uses on
 * its own). Importing this module loads the v2 fonts, tokens and component styles.
 */
import "./v2.css";
import "./forms.css";
import "./split.css";

export * from "./core";
export { Segmented, SourceChip } from "./Cards";
export { MeasureCard } from "./Checkup";
export { GapCard, PhonePreview, SafetyCard, SplitBuild } from "../good-bots";
export type { GapCardLabels, SplitBuildLabels } from "../good-bots";
export {
  Combobox,
  DatePicker,
  Select,
  Skeleton,
  StatusPill,
  Switch,
  TimePicker,
  timesOfDay,
} from "./Forms";
export type { PickerLabels, SelectOption, StatusTone } from "./Forms";
export { ChoiceRows, SwatchPicker } from "./LookPickers";
export type { ChoiceRow } from "./LookPickers";
