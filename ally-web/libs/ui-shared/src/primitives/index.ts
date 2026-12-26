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

// --- Still used by the apps. Each of these is waiting on a design-system capability before its
// last screen can move (see docs/design-system/COMPONENT-MAP.md); delete a line when its last importer goes. ---
export { Button } from "@carbon/react";
export { ComboBox } from "@carbon/react";
export { ComposedModal, ModalBody } from "@carbon/react";
export { Table, TableHead, TableBody, TableRow, TableCell, TableHeader, Link } from "@carbon/react";
export { Theme } from "@carbon/react";

// --- Custom primitives (no Carbon core equivalent) ----------------------
export { SidePanel } from "./SidePanel";
