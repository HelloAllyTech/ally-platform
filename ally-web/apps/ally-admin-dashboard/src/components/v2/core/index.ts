/**
 * Agents v2 core components (DESIGN.md §4). Dependency-free (React and CSS only, no path aliases,
 * no framer-motion) so the public bot page can import them by relative path and stay inside its
 * size budget. Import `./tokens.css`, `./fonts.css` and `./core.css` once per entry.
 */
export { AssistantLine, ProgressBar, Question } from "./Text";
export { Button, Kbd, PrimaryButton } from "./Button";
export type { ButtonVariant } from "./Button";
export { HelpTip } from "./HelpTip";
export { Input, Textarea } from "./Input";
export { Chip } from "./Chip";
export { Loading } from "./Loading";
export { Notice } from "./Notice";
export type { NoticeKind } from "./Notice";
export { ImageSlot } from "./ImageSlot";
export type { ImageSlotLabels } from "./ImageSlot";
export { isTypingTarget, optionKey, useEnterToSubmit } from "./keys";
export { AUTO_ADVANCE_MS, OptionList, keysHintFor } from "./Option";
export type { OptionItem } from "./Option";
export { Orb } from "./Orb";
export { TOAST_MS, Toast } from "./Toast";
