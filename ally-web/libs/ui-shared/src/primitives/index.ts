/**
 * Canonical UI primitives for the whole monorepo.
 *
 * This is the ONLY module in the repo that is allowed to import from
 * `@carbon/react` (enforced by the `no-restricted-imports` ESLint rule). Every
 * app and every higher-level component imports primitives from
 * `@ally-ui-mono/ui-shared` instead, so the design system has a single source
 * of truth and MUI is no longer needed anywhere.
 *
 * Most primitives are thin re-exports of the Carbon component. Where the app
 * needs a shared default or a component Carbon core does not ship (SidePanel),
 * a small wrapper lives alongside this file and is re-exported here.
 */

// --- Still used by the apps (everything else was removed once nothing imported it) ---
export { Button } from "@carbon/react";
export { TextInput, TextArea } from "@carbon/react";

// `Dropdown` and `Toggle` are aliased with a `Carbon` prefix because the lib
// already exports its own (feature-level) `Dropdown`/`Toggle` under those names.
export {
  Dropdown as CarbonDropdown,
  ComboBox,
  Select,
  SelectItem,
  Checkbox,
  Toggle as CarbonToggle,
} from "@carbon/react";

export {
  Modal,
  ComposedModal,
  ModalHeader,
  ModalBody,
  ModalFooter,
  OverflowMenu,
  OverflowMenuItem,
} from "@carbon/react";

export {
  Tag,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableCell,
  TableHeader,
  Link,
} from "@carbon/react";

export { InlineLoading, InlineNotification, SkeletonText } from "@carbon/react";
export { ContentSwitcher, Switch } from "@carbon/react";
export { Theme } from "@carbon/react";

// --- Custom primitives (no Carbon core equivalent) ----------------------
export { SidePanel } from "./SidePanel";

// `Tooltip` is a thin wrapper (not a plain re-export) so the whole monorepo
// gets `autoAlign` on by default — top-of-viewport tooltips flip into view
// instead of clipping off-screen. See ./Tooltip.
export { Tooltip } from "./Tooltip";
