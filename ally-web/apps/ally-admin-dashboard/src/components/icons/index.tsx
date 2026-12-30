/**
 * Central icon library for the admin dashboard.
 *
 * All generic UI icons are backed by lucide-react. Brand / domain-specific
 * icons continue to render the custom SVGs under `src/assets/svg/`.
 *
 * The legacy `@assets` barrel (`src/assets/svg/index.ts`) re-exports everything
 * from here, so existing `import { Add } from "@assets"` call sites resolve to
 * these components with no edits.
 *
 * `createIcon` adapts the legacy SVGR prop surface (`width`/`height`,
 * `className`, `onClick`) onto lucide's single `size` prop. Colour is driven
 * by CSS `color` / Tailwind text-colour classes.
 */
import type { SVGProps } from "react";

import {
  AlarmClock as LAlarmClock,
  Archive as LArchive,
  ArrowDownNarrowWide as LArrowDownNarrowWide,
  ArrowLeft as LArrowLeft,
  ArrowRight as LArrowRight,
  ArrowUpNarrowWide as LArrowUpNarrowWide,
  Badge as LBadge,
  Bell as LBell,
  Bold as LBold,
  Book as LBook,
  BookOpen as LBookOpen,
  Bot as LBot,
  BrainCircuit as LBrainCircuit,
  Bug as LBug,
  Calendar as LCalendar,
  ChartColumn as LChartColumn,
  Check as LCheck,
  ChevronDown as LChevronDown,
  ChevronRight as LChevronRight,
  ChevronUp as LChevronUp,
  CircleCheck as LCircleCheck,
  CircleDollarSign as LCircleDollarSign,
  CircleDot as LCircleDot,
  CircleHelp as LCircleHelp,
  CircleUser as LCircleUser,
  CircleX as LCircleX,
  Clock as LClock,
  CloudUpload as LCloudUpload,
  Copy as LCopy,
  Dot as LDot,
  Download as LDownload,
  Ellipsis as LEllipsis,
  ExternalLink as LExternalLink,
  Eye as LEye,
  EyeOff as LEyeOff,
  FileText as LFileText,
  Filter as LFilter,
  Flag as LFlag,
  FlaskConical as LFlaskConical,
  GitBranch as LGitBranch,
  GitMerge as LGitMerge,
  GitPullRequest as LGitPullRequest,
  Github as LGithub,
  Globe as LGlobe,
  GripVertical as LGripVertical,
  Heading1 as LHeading1,
  Heading2 as LHeading2,
  Heading3 as LHeading3,
  Image as LImage,
  Info as LInfo,
  Italic as LItalic,
  Languages as LLanguages,
  LayoutTemplate as LLayoutTemplate,
  Lightbulb as LLightbulb,
  Link as LLink,
  List as LList,
  ListOrdered as LListOrdered,
  ListTree as LListTree,
  Lock as LLock,
  LogOut as LLogOut,
  Map as LMap,
  Maximize2 as LMaximize2,
  Megaphone as LMegaphone,
  Menu as LMenu,
  MessageSquare as LMessageSquare,
  Mic as LMic,
  Minimize2 as LMinimize2,
  Minus as LMinus,
  Moon as LMoon,
  PanelRight as LPanelRight,
  Pause as LPause,
  Pencil as LPencil,
  Pin as LPin,
  Play as LPlay,
  Plug as LPlug,
  Plus as LPlus,
  Quote as LQuote,
  RefreshCw as LRefreshCw,
  RotateCcw as LRotateCcw,
  Save as LSave,
  Search as LSearch,
  Settings as LSettings,
  ShieldCheck as LShieldCheck,
  Signal as LSignal,
  Smartphone as LSmartphone,
  Smile as LSmile,
  Speech as LSpeech,
  Split as LSplit,
  Star as LStar,
  Strikethrough as LStrikethrough,
  Sun as LSun,
  Table as LTable,
  Terminal as LTerminal,
  ThumbsDown as LThumbsDown,
  ThumbsUp as LThumbsUp,
  Trash2 as LTrash2,
  TriangleAlert as LTriangleAlert,
  Underline as LUnderline,
  Upload as LUpload,
  Users as LUsers,
  Video as LVideo,
  Workflow as LWorkflow,
  Wrench as LWrench,
  X as LX,
  Zap as LZap,
  ZoomIn as LZoomIn,
  type LucideIcon,
} from "lucide-react";

const DEFAULT_SIZE = 16;

type BaseIconProps = {
  size?: number | string;
} & Omit<SVGProps<SVGSVGElement>, "ref">;

/** Superset of the legacy SVGR prop surface used across the app. */
export type IconProps = BaseIconProps & {
  width?: number | string;
  height?: number | string;
};

/**
 * Wrap a lucide icon so it accepts the legacy `width`/`height` props and an
 * optional baked-in className (used to preserve the colour of variant icons
 * such as `TrashRed`) and fill (for the solid variants).
 */
function createIcon(IconComp: LucideIcon, options?: { className?: string; fill?: string }) {
  function Icon({ size, width, height, className, ...rest }: IconProps) {
    const resolvedSize = size ?? width ?? height ?? DEFAULT_SIZE;
    const mergedClassName = [options?.className, className].filter(Boolean).join(" ") || undefined;
    return (
      <IconComp
        size={resolvedSize}
        className={mergedClassName}
        // Only when a solid variant asks for it: passing `fill={undefined}` would overwrite lucide's
        // own fill="none" and draw every outline icon as a filled blob.
        {...(options?.fill ? { fill: options.fill } : {})}
        {...(rest as object)}
      />
    );
  }
  Icon.displayName = IconComp.displayName ?? "Icon";
  return Icon;
}

/* -------------------------------------------------------------------------- */
/* Generic UI icons (lucide outline)                                          */
/* -------------------------------------------------------------------------- */

export const AccountTree = createIcon(LListTree);
export const Add = createIcon(LPlus);
export const AlarmOn = createIcon(LAlarmClock);
export const Archive = createIcon(LArchive);
export const ArrowDown = createIcon(LChevronDown);
export const ArrowDownFilled = createIcon(LChevronDown);
export const ArrowUp = createIcon(LChevronUp);
export const ArrowSolid = createIcon(LArrowRight);
export const BackCircle = createIcon(LArrowLeft);
export const BackIcon = createIcon(LArrowLeft);
export const Badge = createIcon(LBadge);
export const Bolt = createIcon(LZap);
export const Book = createIcon(LBook);
export const Branch = createIcon(LGitBranch);
/** "Opens elsewhere" — the icon a link to GitHub wears instead of a "View PR" label. */
export const Launch = createIcon(LExternalLink);
export const Calendar = createIcon(LCalendar);
export const Cancel = createIcon(LX);
export const Chat = createIcon(LMessageSquare);
/** Ally Console tab — the companion, distinct from the plain Chat bubble the WhatsApp Bot wears. */
export const ChatBot = createIcon(LBot);
export const Chemistry = createIcon(LFlaskConical);
export const Roadmap = createIcon(LMap);
export const Tools = createIcon(LWrench);
export const Idea = createIcon(LLightbulb);
export const Debug = createIcon(LBug);
export const Pin = createIcon(LPin);
export const PinFilled = createIcon(LPin, { fill: "currentColor" });
export const Split = createIcon(LSplit);
export const Merge = createIcon(LGitMerge);
export const Bullhorn = createIcon(LMegaphone);
export const Link = createIcon(LLink);
export const Locked = createIcon(LLock);
export const SortAscending = createIcon(LArrowUpNarrowWide);
export const SortDescending = createIcon(LArrowDownNarrowWide);
export const Currency = createIcon(LCircleDollarSign);
export const CheckCircle = createIcon(LCircleCheck);
export const Close = createIcon(LX);
export const Menu = createIcon(LMenu);
/** Top-bar colour-mode switch: the moon offers dark mode, the sun offers light mode. */
export const Moon = createIcon(LMoon);
export const Sun = createIcon(LSun);
export const Compress = createIcon(LMinimize2);
export const Copy = createIcon(LCopy);
export const Delete = createIcon(LTrash2);
export const DockToRight = createIcon(LPanelRight);
export const Document = createIcon(LFileText);
export const Dot = createIcon(LDot);
export const DoubleArrowRight = createIcon(LChevronRight);
export const Download = createIcon(LDownload);
export const DragIndicator = createIcon(LGripVertical);
export const DragUpload = createIcon(LUpload);
export const Edit = createIcon(LPencil);
export const Eye = createIcon(LEye);
export const FailIcon = createIcon(LCircleX);
export const Filter = createIcon(LFilter);
export const FocusLens = createIcon(LZoomIn);
export const Globe = createIcon(LGlobe);
/** Voices (TTS) — a persona with a speaker, i.e. the side that talks. The
 *  microphone belongs to Speech Recognition, the side that listens. */
export const UserSpeaker = createIcon(LSpeech);
/** Language Model (LLM) registry. */
export const MachineLearningModel = createIcon(LBrainCircuit);
/** Model Catalog tab — the list of models, distinct from Language Model configs. */
export const Catalog = createIcon(LBookOpen);
/** Guardrails tab — the legacy system's shield-with-a-checkmark, the same metaphor as the
 *  Material Symbols glyph it replaces. Not left as a custom SVG: that one was
 *  drawn on a 24-unit grid with 2-unit strokes and sized 21x23, so in the
 *  sidebar it rendered visibly heavier than the thin-line legacy glyphs around
 *  it. */
export const Guardrails = createIcon(LShieldCheck);
export const GroupBranch = createIcon(LWorkflow);
export const HappyEmoji = createIcon(LSmile);
export const ImageIcon = createIcon(LImage);
export const InfoIcon = createIcon(LInfo);
export const Logout = createIcon(LLogOut);
export const ManageAccounts = createIcon(LUsers);
export const Maximize = createIcon(LMaximize2);
export const Mic = createIcon(LMic);
export const PauseIcon = createIcon(LPause);
export const Play = createIcon(LPlay);
export const PlayIcon = createIcon(LPlay);
export const Plus = createIcon(LPlus);
export const Refresh = createIcon(LRefreshCw);
export const Save = createIcon(LSave);
export const Search = createIcon(LSearch);
export const TableIcon = createIcon(LTable);
export const ThumbsUp = createIcon(LThumbsUp);
export const ThumbsDown = createIcon(LThumbsDown);
export const ThreeDot = createIcon(LEllipsis);
export const Tick = createIcon(LCheck);
export const Timer = createIcon(LClock);
export const Trash = createIcon(LTrash2);
export const Unarchive = createIcon(LArchive);
export const Unpublish = createIcon(LEyeOff);
export const Upload = createIcon(LUpload);
export const UploadImage = createIcon(LUpload);
export const User = createIcon(LCircleUser);
export const Users = createIcon(LUsers);
export const VideoCamera = createIcon(LVideo);
export const WarningAlt = createIcon(LTriangleAlert);

/* -------------------------------------------------------------------------- */
/* Colour variants — same lucide glyph, original colour preserved via CSS     */
/* -------------------------------------------------------------------------- */

export const AddBlue = createIcon(LPlus, { className: "text-blue-600" });
export const BlueAdd = createIcon(LPlus, { className: "text-blue-600" });
export const CloseRed = createIcon(LX, { className: "text-ds-danger" });
export const TrashRed = createIcon(LTrash2, { className: "text-ds-danger" });
export const BookWhite = createIcon(LBook, { className: "text-white" });
export const BlackTick = createIcon(LCheck, { className: "text-typography-900" });
export const TickGreenBackground = createIcon(LCircleCheck, {
  className: "text-ds-success stroke-white",
  fill: "currentColor",
});

/* -------------------------------------------------------------------------- */
/* lucide / Material-Symbols / inline-SVG replacements (lucide)               */
/* -------------------------------------------------------------------------- */

export const BarChart3 = createIcon(LChartColumn);
export const Info = createIcon(LInfo);
export const HelpIcon = createIcon(LCircleHelp);
export const Languages = createIcon(LLanguages);
export const Settings = createIcon(LSettings);
export const Flag = createIcon(LFlag);
export const Report = createIcon(LFileText);
export const SkillLevel = createIcon(LSignal);
export const Bold = createIcon(LBold);
export const Italic = createIcon(LItalic);
export const Underline = createIcon(LUnderline);
export const Strikethrough = createIcon(LStrikethrough);
export const List = createIcon(LList);
export const ListOrdered = createIcon(LListOrdered);
export const Quote = createIcon(LQuote);
/** Inline article question block — a filled radio reads as "pick one answer". */
export const McqBlock = createIcon(LCircleDot);
export const Minus = createIcon(LMinus);
export const RefreshCw = createIcon(LRefreshCw);
export const RotateCcw = createIcon(LRotateCcw);

/** Line star and filled star — the Prod Director's priority toggle. */
export const StarOutline = createIcon(LStar);
export const StarSolid = createIcon(LStar, { fill: "currentColor" });
export const UploadCloud = createIcon(LCloudUpload);
export const Terminal = createIcon(LTerminal);
// Connect Claude Code (profile menu): plugging an agent into Ally.
export const Plug = createIcon(LPlug);
export const Mobile = createIcon(LSmartphone);
export const Notification = createIcon(LBell);
export const LogoGithub = createIcon(LGithub);
export const PullRequest = createIcon(LGitPullRequest);
// Component Library — a "template" glyph reads directly as "reusable content
// template", which is exactly what the sidebar entry links to.
export const Template = createIcon(LLayoutTemplate);
/** Inline-SVG trash replacement (kept distinct name for the call site). */
export const TrashCan = createIcon(LTrash2);

export const Heading1 = createIcon(LHeading1);
export const Heading2 = createIcon(LHeading2);
export const Heading3 = createIcon(LHeading3);

/* -------------------------------------------------------------------------- */
/* Tooltip trigger glyph — Material Symbols "sticky_note" (thin)               */
/* -------------------------------------------------------------------------- */

/**
 * Material Symbols "vertical_align_top" — the votes-budget glyph in the roadmap header.
 *
 * A Material Symbol rather than a legacy icon because legacy has no equivalent mark: its
 * arrows are directional, and this is "to the top", which is what a vote does to a queue
 * position.
 *
 * TWO THINGS MAKE THIS WORK, and both are easy to miss:
 *  1. `index.html` requests a RESTRICTED subset (`icon_names=…`). A symbol missing from that
 *     list renders as its literal ligature text — "vertical_align_top" in words — not as a
 *     blank. If you add another symbol anywhere, add its name there too.
 *  2. The weight/grade/optical-size come from `.material-symbols-outlined` in styles.css, which
 *     already carries FILL 0 / wght 100 / GRAD -25 / opsz 24. Size is set per use site rather
 *     than globally, so this cannot restyle the tooltip glyph.
 */
/**
 * Renders one Material Symbol.
 *
 * Takes `size` like the icon wrappers above so a symbol and a legacy icon are interchangeable
 * at a call site — `<Icon size={18} />` has to mean the same thing whichever set it came from,
 * or every icon map needs to know which kind each entry is. Size lands as font-size because a
 * symbol is a glyph, not an svg.
 */
const materialSymbol = (name: string) => {
  function Symbol({ size, width, height, className }: IconProps) {
    // size ?? width ?? height, the same precedence createIcon uses — so a call site can
    // pass whichever it likes and a legacy icon, an SVGR asset and a symbol stay interchangeable.
    const resolved = size ?? width ?? height ?? DEFAULT_SIZE;
    return (
      <span
        className={["material-symbols-outlined leading-none", className].filter(Boolean).join(" ")}
        style={{ fontSize: typeof resolved === "number" ? `${resolved}px` : resolved }}
        aria-hidden="true"
      >
        {name}
      </span>
    );
  }
  Symbol.displayName = `MaterialSymbol(${name})`;
  return Symbol;
};

export const VerticalAlignTopIcon = materialSymbol("vertical_align_top");

/*
 * Material Symbol twins for two legacy glyphs, used where a row of icons has to read as one
 * weight. The legacy system's icons are FILLED PATHS, not strokes, so there is no thickness to turn down —
 * next to a `wght 100` symbol they look like a different family, because they are. These carry
 * the same variation settings as every other symbol (see .material-symbols-outlined in
 * styles.css), so a row built from them is uniformly thin-line.
 *
 * Added rather than swapped into `Idea`/`Debug`: those two are the app-wide legacy exports with
 * call sites well outside the roadmap, and changing them would restyle every one of those.
 *
 * Both names MUST stay in index.html's `icon_names` subset. The font is requested with an
 * explicit glyph list, so a symbol missing from it renders as its own name in words.
 */
/**
 * "New opportunity" — a bulb with a spark on it, which opens the guided interview, the only way
 * to file one. Material's own name for the glyph is "tips_and_updates". The plain `lightbulb`
 * that used to sit beside it opened the retired blank form and was removed with it.
 */
export const LightbulbGuidedIcon = materialSymbol("tips_and_updates");
export const BugReportIcon = materialSymbol("bug_report");
/*
 * An OUTLINED triangle. The Material Symbols name for it is "change_history", which has nothing
 * to do with what it draws — the glyph is a plain equilateral triangle and the name is a relic of
 * its original use. Aliased here so call sites read as what they render.
 *
 * Not "arrow_drop_up": that one is a solid wedge, and a filled shape ignores the `wght 100` the
 * rest of this row is drawn at, so it lands noticeably heavier than its neighbours.
 */
export const TriangleIcon = materialSymbol("change_history");

/*
 * Thin-line glyphs for the roadmap Queue's collapsed toolbar controls.
 *
 * Material Symbols rather than the legacy `Filter` / `Flag` / `SortAscending` already exported
 * above, for the reason given on LightbulbGuidedIcon: legacy draws filled paths with no weight to turn
 * down, and this toolbar sits under a header row drawn at `wght 100`.
 *
 * BackArrowIcon is the collapse affordance, NOT navigation — it returns an expanded control to
 * its icon. Named for the glyph rather than for "collapse" so a future call site that wants a
 * back arrow for something else is not misled by the name.
 */
export const SortIcon = materialSymbol("sort");
export const GoalIcon = materialSymbol("flag");
export const PersonIcon = materialSymbol("person");
export const BackArrowIcon = materialSymbol("arrow_back");
/**
 * The Builder agent — "auto_awesome", the sparkles that read as AI across most products people
 * already use, rather than a robot. Named for the thing it opens, not the glyph, so swapping the
 * symbol again does not mean touching every call site.
 */
export const BuilderAgentIcon = materialSymbol("auto_awesome");
/**
 * The roadmap's admin drawer — product goals, strategy & ranking, merge and split.
 *
 * A Material Symbol, not the legacy `Settings` exported above, because this sits in the roadmap
 * header beside LightbulbGuidedIcon and BugReportIcon: legacy draws filled paths with no weight to turn
 * down, so a legacy gear lands visibly heavier than the `wght 100` symbols either side of it.
 *
 * REPLACES StrategyRankIcon (`materialSymbol("balance")`), which was removed rather than left
 * unused — "balance" was never added to index.html's `icon_names` subset, so for as long as it
 * shipped it rendered as the literal word BALANCE next to the Product Roadmap title. "settings"
 * IS in that list; adding it there is the other half of this change, and the reason this file's
 * warning about the subset is not decoration.
 */
export const RoadmapSettingsIcon = materialSymbol("settings");

/**
 * Standard tooltip affordance across the admin. Unlike the legacy icons above
 * this renders the Material Symbols "sticky_note" glyph via a ligature — the
 * font is loaded in index.html (`icon_names=sticky_note,...`) and the thin
 * variation-settings + sizing live in styles.css under `.tooltip-icon`. Colour
 * follows the surrounding `color` (`currentColor`), same as the legacy icons.
 * Drop-in for the old `InfoIcon` tooltip trigger; `width`/`height`/`size` are
 * accepted but ignored (sizing is CSS-driven for visual consistency).
 *
 * The ligature name is NOT a child of the span: styles.css draws it from
 * `data-icon` through `::before`. A ligature is just text until the icon font
 * arrives, so as a child it was readable by anything that reads text — and on a
 * cold load it showed on screen as the word "sticky_note" next to every label.
 * Kept in a pseudo-element it is never in the DOM text, and styles.css gives the
 * icon a stand-in face that draws nothing while the font is on its way.
 */
export const TooltipIcon = ({ className }: IconProps) => (
  <span
    className={["material-symbols-outlined tooltip-icon", className].filter(Boolean).join(" ")}
    data-icon="sticky_note"
    aria-hidden="true"
  />
);

/* -------------------------------------------------------------------------- */
/* Brand / domain-specific icons — preserved as the original custom SVGs      */
/* -------------------------------------------------------------------------- */

/**
 * Illustrated baby (SVG Repo / Noto). Used for the queue's "Latest first" sort.
 *
 * FULL COLOUR, so it does NOT follow `currentColor`: it renders identically whether its button is
 * selected or not. In a set that signals state through colour, that signal is lost for this one
 * icon — `aria-pressed` has to carry it instead.
 *
 * It also carries an `id` on an internal radialGradient. Harmless while it renders once per page;
 * two instances would duplicate that id, which is invalid markup even though browsers tolerate it.
 *
 * Its hardcoded `width`/`height="800px"` were STRIPPED on import — left in, they beat the props a
 * call site passes and the icon renders at 800px.
 */
export { default as Baby } from "@assets/svg/baby.svg?react";

/**
 * Illustrated star (SVG Repo). Used for the queue's "By rank" sort.
 *
 * Full colour, so it does not follow `currentColor` — see the note on Baby above; the same
 * caveats about selection colour apply.
 *
 * Its hardcoded `width`/`height="800px"` were STRIPPED on import. Left in, they beat the props a
 * call site passes and the icon renders at 800px — which it did, once, filling the page.
 */
export { default as Star } from "@assets/svg/star.svg?react";

/**
 * Illustrated older woman (SVG Repo / Emoji One). Used for the queue's "Oldest first" sort.
 *
 * Pairs with Baby: newest ↔ oldest as an age metaphor rather than two sort arrows. Same caveats
 * as the other two illustrations — full colour, so no selection tint, and its pixel `width`/
 * `height` were stripped on import.
 */
export { default as OldWoman } from "@assets/svg/old-woman.svg?react";
export { default as Ally } from "@assets/svg/ally.svg?react";
export { default as BinaryClassification } from "@assets/svg/binaryClassification.svg?react";
export { default as Case } from "@assets/svg/case.svg?react";
export { default as CharacterLibrary } from "@assets/svg/characterLibrary.svg?react";
export { default as Contribution } from "@assets/svg/contribution.svg?react";
export { default as DiamondShine } from "@assets/svg/diamond_shine.svg?react";
export { default as FrameSource } from "@assets/svg/frameSource.svg?react";
export { default as Pathway } from "@assets/svg/pathway.svg?react";
export { default as SemanticSimilarity } from "@assets/svg/semanticSimilarity.svg?react";
export { default as Simulation } from "@assets/svg/simulation.svg?react";
export { default as WandStars } from "@assets/svg/wandStars.svg?react";
