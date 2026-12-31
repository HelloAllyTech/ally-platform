/**
 * The one Ally design system. Public surface of `@ally-ui-mono/design-system`: screens import
 * components from here and nothing else. Import `@ally-ui-mono/design-system/tokens.css` and
 * `/fonts.css` once at the app root, and add `/tailwind-preset` to the app's Tailwind presets.
 */
export { useReducedMotion } from "./motion/useReducedMotion";
export * from "./generated/tokens";
export { Button, type ButtonProps, type ButtonSize, type ButtonVariant } from "./components/Button";
export {
  Field,
  Input,
  Textarea,
  type FieldProps,
  type InputProps,
  type TextareaProps,
} from "./components/Field";
export {
  Checkbox,
  RadioGroup,
  Switch,
  type CheckboxProps,
  type RadioGroupProps,
  type RadioOption,
  type SwitchProps,
} from "./components/Choice";
export { Select, type SelectOption, type SelectProps } from "./components/Select";
export { Dropdown, type DropdownOption, type DropdownProps } from "./components/Dropdown";
export { Tabs, type TabItem, type TabsProps } from "./components/Tabs";
export { TabNav, type TabNavItem, type TabNavProps } from "./components/TabNav";
export { HelpPopover, Popover, Tooltip, TooltipProvider } from "./components/Tooltip";
export {
  COLOR_MODE_STORAGE_KEY,
  COLOR_MODE_TRANSITION_CLASS,
  initColorMode,
  setColorMode,
  useColorMode,
  type ColorMode,
} from "./lib/colorMode";
export { ColorModeToggle, type ColorModeToggleProps } from "./components/ColorModeToggle";
export { Tag, type TagTone } from "./components/Tag";
export { TagList, type TagListItem, type TagListProps } from "./components/TagList";
export { Avatar, initialsOf, type AvatarSize } from "./components/Avatar";
export { Card, type CardProps } from "./components/Card";
export {
  Dialog,
  FullScreenOverlay,
  SidePanel,
  type FullScreenOverlayProps,
  type OverlayProps,
} from "./components/Overlay";
export {
  Banner,
  InlineMessage,
  ToastProvider,
  useToast,
  type ToastAction,
  type FeedbackTone,
  type InlineMessageProps,
} from "./components/Feedback";
export { EmptyState, Skeleton, Spinner } from "./components/Loading";
export { Table, type Column, type TableProps } from "./components/Table";
export {
  DataTable,
  type DataTableColumn,
  type DataTableFilter,
  type DataTableFilterOption,
  type DataTableFilterType,
  type DataTableProps,
  type DataTableSort,
  type DataTableSortDirection,
} from "./components/DataTable";
export {
  TableFrame,
  TableHead,
  TableBody,
  TableRow,
  TableHeader,
  TableCell,
  type TableFrameProps,
  type TableRowProps,
  type TableHeaderProps,
  type TableCellProps,
} from "./components/TableParts";
export { Accordion, type AccordionItem } from "./components/Accordion";
export { Pagination, type PaginationProps } from "./components/Pagination";
export { Sidebar, type NavItem, type NavSection, type SidebarProps } from "./components/Navigation";
export { Menu, type MenuItem } from "./components/Menu";
export { Progress } from "./components/Progress";
export { StepList, StepTick, type StepState } from "./components/StepList";
export { Combobox, type ComboboxOption, type ComboboxProps } from "./components/Combobox";
export {
  MultiCombobox,
  type MultiComboboxOption,
  type MultiComboboxProps,
} from "./components/MultiCombobox";
export { CommandPalette, type CommandItem } from "./components/Command";
export { Upload, type UploadProps } from "./components/Upload";
export { FilterBar, PageHeader, StatTile } from "./components/Dashboard";
export { ChatMessage, ChatThread, type ChatMessageProps } from "./components/Chat";
export { Callout, CodeBlock, Prose } from "./components/RichText";
export { CallRoom, LiveBadge } from "./components/CallRoom";
export { BarChart, type ChartDatum } from "./components/Chart";
export { DateField, type DateFieldProps } from "./components/DateField";
export { Badge, Streak } from "./components/Gamification";
export { MediaCard } from "./components/MediaCard";
export { Link, type LinkProps } from "./components/Link";
export { RowButton, type RowButtonProps } from "./components/RowButton";
export { FilePicker, type FilePickerProps } from "./components/FilePicker";
export { Slider, type SliderProps } from "./components/Slider";
export { FileInput, type FileInputHandle, type FileInputProps } from "./components/FileInput";
export { ColorField, type ColorFieldProps } from "./components/ColorField";
export { Scrim, type ScrimProps } from "./components/Scrim";
export { TabStrip, type TabStripItem, type TabStripProps } from "./components/TabStrip";
export { NumberField, type NumberFieldProps } from "./components/NumberField";
export { Swatch, type SwatchProps } from "./components/Swatch";
export { OptionCard, type OptionCardProps } from "./components/OptionCard";
export { RadioCard, type RadioCardProps } from "./components/RadioCard";
export { PickTile, type PickTileProps } from "./components/PickTile";
export { StretchedButton, type StretchedButtonProps } from "./components/StretchedButton";
export { SwipeAction, type SwipeActionProps } from "./components/SwipeAction";
export { BarButton, type BarButtonProps } from "./components/BarButton";
export { StepButton, type StepButtonProps } from "./components/StepButton";
export { OrbButton, type OrbButtonProps } from "./components/OrbButton";
export { PagerDots, type PagerDotsProps } from "./components/PagerDots";
export { blogCoverColors, signInArt, storypotTheme } from "./palettes";
export { Image, type ImageFit, type ImageProps, type ImageShape } from "./components/Image";
export { InfiniteScroll, type InfiniteScrollProps } from "./components/InfiniteScroll";
export { GoogleSignInButton, type GoogleSignInButtonProps } from "./components/GoogleSignInButton";
export { SearchField, type SearchFieldProps } from "./components/SearchField";
export { ExpandableCard, type ExpandableCardProps } from "./components/ExpandableCard";
export { ImagePicker, type ImagePickerProps } from "./components/ImagePicker";
export {
  MaxActiveUsersDialog,
  type MaxActiveUsersDialogProps,
} from "./components/MaxActiveUsersDialog";
export { Video, type VideoProps } from "./components/Video";
export { ScoreMeter, type ScoreMeterProps } from "./components/ScoreMeter";
export { SessionTimer, type SessionTimerProps } from "./components/SessionTimer";
export { SessionTimeBar, type SessionTimeBarProps } from "./components/SessionTimeBar";
export { EventFeed, type EventFeedItem, type EventFeedProps } from "./components/EventFeed";
export {
  BugReportForm,
  BUG_REPORT_DESCRIPTION_MAX,
  DEFAULT_BUG_REPORT_LABELS,
  type BugReportFormLabels,
  type BugReportFormProps,
  type BugReportSubmitError,
} from "./components/BugReportForm";
export {
  CallControlButton,
  type CallControlButtonProps,
  type CallControlTone,
} from "./components/CallControlButton";
export { LandingPageView, type LandingPageViewProps } from "./components/landing/LandingPageView";
export { AllyLogo } from "./components/landing/AllyLogo";
export {
  LANGUAGE_LABELS as LANDING_LANGUAGE_LABELS,
  LANGUAGE_NAMES_EN as LANDING_LANGUAGE_NAMES_EN,
} from "./components/landing/languages";
export * from "./components/landing/types";
export {
  SupervisorNotes,
  type SupervisorNoteType,
  type SupervisorNotesProps,
} from "./components/SupervisorNotes";
export { CallIcon, type CallIconName } from "./components/lab-call/CallIcons";
export { CallScreen, type CallScreenProps } from "./components/lab-call/CallScreen";
export { JoinScreen, MicMeter, type JoinScreenProps } from "./components/lab-call/JoinScreen";
export {
  ActivityList,
  ConversationList,
  ErrorNote,
  FocusSkillReport,
  useStickToBottom,
} from "./components/lab-call/LabCallPanels";
export { LabPortrait, type LabPortraitProps } from "./components/lab-call/LabPortrait";
export {
  TurnIndicator,
  TurnState,
  type TurnIndicatorLabels,
  type TurnIndicatorProps,
} from "./components/TurnIndicator";
export { SpeakingBars } from "./components/SpeakingBars";
export { ParticipantCard, type ParticipantCardProps } from "./components/ParticipantCard";
export {
  StateStepper,
  type StateStepperProps,
  type StateStepperState,
} from "./components/StateStepper";
export {
  Checklist,
  ChecklistMode,
  type ChecklistItem,
  type ChecklistLabels,
  type ChecklistProps,
} from "./components/Checklist";
export { CallControls, type CallControl, type CallControlsProps } from "./components/CallControls";
export { CallSidebar, type CallSidebarProps, type CallSidebarTab } from "./components/CallSidebar";
export {
  TextChatPanel,
  type TextChatLabels,
  type TextChatMessage as TextChatPanelMessage,
  type TextChatPanelProps,
} from "./components/TextChatPanel";
export {
  SimulationDetailsDialog,
  type SimulationDetailsAction,
  type SimulationDetailsDialogProps,
} from "./components/SimulationDetailsDialog";
export { SimulationPage } from "./components/simulation/SimulationPage";
export { RoomStatus, SimulationInterface } from "./components/simulation/SimulationInterface";
export type { SimulationInterfaceProps } from "./components/simulation/SimulationInterface";
export { SimulationControls } from "./components/simulation/SimulationControls";
export { BottomSection } from "./components/simulation/SimulationBottomSection";
export { SessionSidebar } from "./components/simulation/SessionSidebar";
export { ActorVideo } from "./components/simulation/ActorVideo";
export type {
  AgentTurnStatus,
  SimulationTranslations,
  TurnIndicatorTranslations,
  TextChatTranslations,
  SimulationEventType,
  SimulationPageProps,
  SessionSidebarProps,
  SessionSidebarExtraTab,
  RenderWarningDialogParams,
  StateInstruction,
} from "./components/simulation/types";
export { StartSimulationSound, EndSimulationSound } from "./sounds";
export {
  RichText,
  type RichTextProps,
  type RichTextSize,
  type RichTextTone,
  type RichTextVariant,
} from "./components/FormattedText";
export {
  ArtifactMarker,
  markKey,
  type ArtifactLabel,
  type ArtifactMark,
  type ArtifactMarkerProps,
  type ArtifactUnit,
  type ArtifactVerdict,
} from "./components/artifact/ArtifactMarker";
export {
  ArtifactLabelPalette,
  type ArtifactLabelPaletteProps,
} from "./components/artifact/ArtifactLabelPalette";
export {
  ARTIFACT_SWATCHES,
  ARTIFACT_SWATCH_ORDER,
  ARTIFACT_VERDICT_TOKENS,
  type ArtifactSwatch,
  type SwatchTokens,
} from "./components/artifact/artifactSwatches";
export { SkipLink, type SkipLinkProps } from "./components/SkipLink";
export { ToggleChip, type ToggleChipProps } from "./components/ToggleChip";
export { PrimaryAction, type PrimaryActionProps } from "./components/PrimaryAction";
export { Orb, type OrbProps } from "./components/Orb";
export {
  AssistantLine,
  Question,
  type AssistantLineProps,
  type QuestionProps,
} from "./components/AssistantLine";
export {
  AUTO_ADVANCE_MS,
  OptionList,
  type OptionListItem,
  type OptionListProps,
} from "./components/OptionList";
export { isTypingTarget, keysHintFor, optionKey, useEnterToSubmit } from "./lib/keys";
export { useScrollFade } from "./lib/useScrollFade";
export { ListNav, type ListNavItem, type ListNavProps } from "./components/ListNav";
export { ChoiceInput, type ChoiceInputProps } from "./components/ChoiceInput";
