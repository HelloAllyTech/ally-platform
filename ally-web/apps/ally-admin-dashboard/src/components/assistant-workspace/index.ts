export {
  AssistantWorkspace,
  canResumeInterview,
  essentialsFrom,
  readNavCollapsed,
  resumeInterviewRequest,
} from "./AssistantWorkspace";
export { ProgressLine, STRIP_STEPS } from "./ProgressStrip";
export type { StripStepId } from "./ProgressStrip";
export { ChangeCentre, HistoryTimeline, WaitingPanel } from "./ChangeCentre";
export { HomeCopilotPanel } from "./HomeCopilotPanel";
export { RegistryForm } from "./RegistryForm";
export {
  GO_LIVE_SCREEN,
  SetupNavigator,
  firstNeedingYou,
  sectionOfItem,
  useWorkspaceLayout,
} from "./SetupNavigator";
export { SECTION_SCREENS, WORKSPACE_SECTIONS, screenIdOf } from "./sections";
export type { SectionScreenProps, WorkspaceScreenId, WorkspaceSectionId } from "./sections";
export { WorkspacePanes, WORKSPACE_MIN_WIDTH, useWorkspaceWide } from "./WorkspacePanes";
export {
  SHELL_PHONE_QUERY,
  SHELL_WIDE_QUERY,
  WorkspaceShellContext,
  useWorkspaceShell,
} from "./shell";
export type { ShellChanges, ShellPanel, WorkspaceShell } from "./shell";
export { useHiddenSections } from "./useHiddenSections";
export { WS as WORKSPACE_COPY } from "./copy";
export { groupInfoOf } from "./formGroups";

export { WorkspaceSlotsContext, useWorkspaceSlots } from "./shell";
// PL1: the parts layout.
export { OpenPart } from "./parts/OpenPart";
export { PartList } from "./parts/PartListView";
export { PART_TARGET, leftToDo, partRows, placeMark, rowOfScreen } from "./parts/partList";
export type { BotWidePlace, PartRowId } from "./parts/partList";
export type { WorkspaceSlots } from "./shell";
