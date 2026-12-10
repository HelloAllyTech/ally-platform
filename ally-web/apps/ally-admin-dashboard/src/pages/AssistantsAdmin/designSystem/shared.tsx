import React, { useState } from "react";

import {
  Button as CarbonButton,
  RadioButton,
  RadioButtonGroup,
  TextInput as CarbonTextInput,
  Tile,
  Tooltip,
} from "@ally-ui-mono/ui-shared";
import { TooltipIcon } from "@assets";
import { Button as TailwindButton } from "@components/button";
import { Input as TailwindInput } from "@components/input";
import { HelpTip } from "@components/knowledge-book/HelpTip";
import { ButtonVariant } from "@components/types";
import { Button, StatusPill } from "@components/v2";

import "../../../botPage/page.css";
import {
  ErrorText,
  FocusHeadings,
  PrimaryButton as VisitorPrimaryButton,
  SafetyNotice,
  ScreenHeading,
  TestOnly,
  TextButton,
} from "../../../botPage/components/parts";
import { Collapsed, Group, LinesField, SectionHead, TextField } from "../../AssistantHome/fields";
import { HelpToggle } from "../../AssistantHome/ui/Help";
import {
  InlineConfirm,
  ListError,
  ListRow,
  ListRows,
  ListSkeleton,
  RemoveButton,
} from "../../AssistantHome/ui/List";
import { MoreMenu } from "../../AssistantHome/ui/Menu";
import { Parts } from "../../AssistantHome/ui/Parts";
import { Sheet } from "../../AssistantHome/ui/Sheet";
import { ReadingLine } from "../../Onboarding/flow/ReadingLine";

import type { ComponentEntry, ComponentGroup } from "./types";
import type { HomeField } from "../../AssistantHome/useHomeField";

/**
 * What Good Bots screens use that is not in `components/v2`. The rule on the Rules tab is "use
 * v2", but the screens still lean on Carbon and Tailwind controls and on pieces defined inside one
 * screen, and a design system that hides them is not the system the product runs on.
 *
 * `__tests__/coverage.test.ts` keeps this list complete: a component rendered by two or more Good
 * Bots files must have an entry here, matched on `name` + `file` (the module the files import it
 * from, plus `alsoFiles`). A component used by one file is part of that screen and is not listed.
 * `sample: null` needs a `usedIn`.
 */
const noop = () => undefined;

const Row: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="ds-row">{children}</div>
);

/** A `HomeField` with no server behind it, so the home's self-saving fields can be shown alone. */
const useSampleField = <T,>(initial: T): HomeField<T> => {
  const [value, setValue] = useState(initial);
  return { value, set: v => setValue(v), flush: noop, saving: false, error: null, notice: null };
};

// ── Carbon & Tailwind ────────────────────────────────────────────────────────────────────────
const TailwindButtonSample: React.FC = () => (
  <Row>
    {[
      ButtonVariant.PRIMARY,
      ButtonVariant.SECONDARY,
      ButtonVariant.TERTIARY,
      ButtonVariant.TEXT,
      ButtonVariant.DESTRUCTIVE,
    ].map(variant => (
      <TailwindButton key={variant} variant={variant}>
        {variant}
      </TailwindButton>
    ))}
  </Row>
);
const TailwindInputSample: React.FC = () => (
  <TailwindInput className="w-full" placeholder="Tailwind input" aria-label="Sample input" />
);
const CarbonButtonSample: React.FC = () => (
  <Row>
    {(["primary", "secondary", "tertiary", "ghost"] as const).map(kind => (
      <CarbonButton key={kind} kind={kind} size="sm">
        {kind}
      </CarbonButton>
    ))}
  </Row>
);
const RadioSample: React.FC = () => {
  const [v, setV] = useState("a");
  return (
    <RadioButtonGroup
      name="ds-carbon-radio"
      legendText="Reply length"
      orientation="vertical"
      valueSelected={v}
      onChange={value => setV(String(value))}
    >
      <RadioButton id="ds-carbon-radio-a" labelText="Short" value="a" />
      <RadioButton id="ds-carbon-radio-b" labelText="Detailed" value="b" />
    </RadioButtonGroup>
  );
};
const CarbonTextInputSample: React.FC = () => {
  const [v, setV] = useState("");
  return (
    <CarbonTextInput
      id="ds-carbon-text"
      labelText="Your question"
      size="sm"
      value={v}
      onChange={(event: React.ChangeEvent<HTMLInputElement>) => setV(event.target.value)}
    />
  );
};
const TileSample: React.FC = () => (
  <Tile>A Carbon tile: a plain surface with a heading and text.</Tile>
);
const TooltipSample: React.FC = () => (
  <Tooltip label="One or two sentences, written for the person filling the form in." align="top">
    <button type="button" className="ally-help" aria-label="What is this?">
      <TooltipIcon />
    </button>
  </Tooltip>
);

// ── Home blocks ──────────────────────────────────────────────────────────────────────────────
const GroupSample: React.FC = () => (
  <Group title="Greeting" hint="The first thing people see.">
    <p className="ally-body">Fields and rows sit inside a group.</p>
  </Group>
);
const SectionHeadSample: React.FC = () => (
  <SectionHead
    title="Safety"
    subtitle="What it will and won't do."
    help="A short explainer, opened by the question mark."
  />
);
const TextFieldSample: React.FC = () => {
  const field = useSampleField("Hi, how can I help?");
  return <TextField label="Greeting" hint="Saves itself as you type." field={field} />;
};
const LinesFieldSample: React.FC = () => {
  const field = useSampleField(["What are your hours?", "Where are you?"]);
  return (
    <LinesField
      label="Suggested questions"
      addLabel="Add a question"
      removeLabel="Remove"
      field={field}
      max={5}
    />
  );
};
const CollapsedSample: React.FC = () => (
  <Collapsed summary="Extra instructions">
    <p className="ally-body">Closed until the owner opens it.</p>
  </Collapsed>
);

// ── Lists, panels & help ─────────────────────────────────────────────────────────────────────
const ListSample: React.FC = () => (
  <ListRows label="Sample list">
    <ListRow
      title="Opening hours"
      meta="Added 3 Dec"
      badge={<StatusPill tone="done" label="Ready" />}
      actions={<RemoveButton label="Remove opening hours" onClick={noop} />}
    />
    <ListRow title="Refund policy" meta="Added 5 Dec" />
  </ListRows>
);
const InlineConfirmSample: React.FC = () => (
  <InlineConfirm
    question="Remove this entry?"
    confirmLabel="Remove"
    cancelLabel="Keep"
    onConfirm={noop}
    onCancel={noop}
  />
);
const ListErrorSample: React.FC = () => <ListError error="We couldn't save that. Try again." />;
const ListSkeletonSample: React.FC = () => <ListSkeleton rows={2} />;
const SheetSample: React.FC = () => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>Open a sheet</Button>
      {open && (
        <Sheet label="Sample sheet" onClose={() => setOpen(false)}>
          <p className="ally-body">A panel over the page. Esc or the scrim closes it.</p>
          <Button onClick={() => setOpen(false)}>Close</Button>
        </Sheet>
      )}
    </>
  );
};
const PartsSample: React.FC = () => {
  const [part, setPart] = useState("one");
  return (
    <Parts
      parts={["one", "two", "three"] as const}
      value={part}
      onChange={setPart}
      labels={{ one: "Build", two: "Knowledge", three: "Channels" }}
    />
  );
};
const HelpToggleSample: React.FC = () => (
  <HelpToggle label="What is this?">A short explainer, opened by the question mark.</HelpToggle>
);
const MoreMenuSample: React.FC = () => (
  <MoreMenu
    label="More"
    items={[
      { label: "How it answers", onSelect: noop },
      { label: "Settings", onSelect: noop },
    ]}
  />
);
const HelpTipSample: React.FC = () => (
  <HelpTip label="Opens on hover and on keyboard focus." name="What is this?" />
);

// ── Onboarding ───────────────────────────────────────────────────────────────────────────────
const ReadingLineSample: React.FC = () => (
  <ReadingLine
    what="example.com"
    pages={2}
    facts={4}
    items={[
      { key: "a", title: "example.com/about", state: "done" },
      { key: "b", title: "example.com/contact", state: "busy" },
    ]}
  />
);

// ── Visitor page: drawn on the owner's brand, not the Good Bots look ────────────────────────
const Visitor: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="brand-surface ds-visitor">
    <FocusHeadings.Provider value={false}>{children}</FocusHeadings.Provider>
  </div>
);
const VisitorHeadingSample: React.FC = () => (
  <Visitor>
    <ScreenHeading>What would you like to ask?</ScreenHeading>
  </Visitor>
);
const VisitorButtonsSample: React.FC = () => (
  <Visitor>
    <Row>
      <VisitorPrimaryButton>Start</VisitorPrimaryButton>
      <TextButton>Not now</TextButton>
    </Row>
  </Visitor>
);
const VisitorErrorSample: React.FC = () => (
  <Visitor>
    <ErrorText>Something went wrong. Try again.</ErrorText>
  </Visitor>
);
const VisitorNoticeSample: React.FC = () => (
  <Visitor>
    <SafetyNotice
      label="About this chat"
      notice="This is an AI. People on the team may read this chat."
      disclaimer="It is not a substitute for professional advice."
    />
  </Visitor>
);
const VisitorTestOnlySample: React.FC = () => (
  <Visitor>
    <TestOnly text="Test only: nothing here is saved." />
  </Visitor>
);

// ── Entries ──────────────────────────────────────────────────────────────────────────────────
const fromOf = (file: string) => file.replace(/\/index\.tsx?$/, "").replace(/\.tsx?$/, "");

const X = (
  name: string,
  group: ComponentGroup,
  file: string,
  does: string,
  sample: React.FC | null,
  extra: Partial<ComponentEntry> = {},
): ComponentEntry => ({ name, group, file, from: fromOf(file), does, sample, ...extra });

const PREFER_V2 = "Prefer the v2 component. Listed because screens still use this one.";
const UI_SHARED = "@ally-ui-mono/ui-shared";

export const SHARED_COMPONENTS: ComponentEntry[] = [
  // Carbon & Tailwind
  X(
    "Button",
    "Carbon & Tailwind",
    "components/button/index.ts",
    "The Tailwind button in Carbon's kinds: primary, secondary, tertiary, text, destructive.",
    TailwindButtonSample,
    { from: "@components/button", rule: PREFER_V2 },
  ),
  X(
    "Input",
    "Carbon & Tailwind",
    "components/input/index.ts",
    "The Tailwind underline text input.",
    TailwindInputSample,
    { from: "@components/input", alsoFiles: ["components/input/Input.tsx"], rule: PREFER_V2 },
  ),
  X(
    "Button",
    "Carbon & Tailwind",
    UI_SHARED,
    "Carbon's own button, in the kinds primary, secondary, tertiary and ghost.",
    CarbonButtonSample,
    { from: UI_SHARED, rule: PREFER_V2 },
  ),
  X(
    "RadioButtonGroup",
    "Carbon & Tailwind",
    UI_SHARED,
    "Carbon's radio group: one choice from a few, with a legend.",
    RadioSample,
    { from: UI_SHARED, rule: PREFER_V2 },
  ),
  X("RadioButton", "Carbon & Tailwind", UI_SHARED, "One option inside a RadioButtonGroup.", null, {
    from: UI_SHARED,
    usedIn: "Shown inside RadioButtonGroup above",
  }),
  X(
    "TextInput",
    "Carbon & Tailwind",
    UI_SHARED,
    "Carbon's labelled text input.",
    CarbonTextInputSample,
    { from: UI_SHARED, rule: PREFER_V2 },
  ),
  X(
    "TextArea",
    "Carbon & Tailwind",
    UI_SHARED,
    "Carbon's labelled text area, for more than a line.",
    null,
    {
      from: UI_SHARED,
      rule: PREFER_V2,
      usedIn: "A lever's text field (LeverField) and the copilot's Heads-up card",
    },
  ),
  X("Tile", "Carbon & Tailwind", UI_SHARED, "Carbon's plain surface.", TileSample, {
    from: UI_SHARED,
  }),
  X(
    "Tooltip",
    "Carbon & Tailwind",
    UI_SHARED,
    "A help tooltip for a control that isn't obvious from its label. Opens on hover and focus.",
    TooltipSample,
    { from: UI_SHARED },
  ),
  X(
    "TooltipIcon",
    "Carbon & Tailwind",
    "assets/index.ts",
    "The question-mark icon inside a tooltip's button.",
    null,
    { from: "@assets", usedIn: "Shown inside Tooltip above" },
  ),

  // Home blocks
  X(
    "Group",
    "Home blocks",
    "pages/AssistantHome/fields.tsx",
    "A card holding related fields, with an optional title and hint.",
    GroupSample,
  ),
  X(
    "SectionHead",
    "Home blocks",
    "pages/AssistantHome/fields.tsx",
    "A section's heading, its one line, and its question mark.",
    SectionHeadSample,
  ),
  X(
    "TextField",
    "Home blocks",
    "pages/AssistantHome/fields.tsx",
    "One text field that saves itself on a pause in typing and when it loses focus.",
    TextFieldSample,
  ),
  X(
    "LinesField",
    "Home blocks",
    "pages/AssistantHome/fields.tsx",
    "A short list of lines (suggested questions): edit, remove, add up to a limit.",
    LinesFieldSample,
  ),
  X(
    "Collapsed",
    "Home blocks",
    "pages/AssistantHome/fields.tsx",
    "A group that stays closed until the owner opens it.",
    CollapsedSample,
  ),

  // Lists, panels & help
  X(
    "ListRows",
    "Lists, panels & help",
    "pages/AssistantHome/ui/List.tsx",
    "The list that holds ListRow items.",
    ListSample,
  ),
  X(
    "ListRow",
    "Lists, panels & help",
    "pages/AssistantHome/ui/List.tsx",
    "One row: title, meta, a badge and its actions.",
    null,
    { usedIn: "Shown inside ListRows above" },
  ),
  X(
    "RemoveButton",
    "Lists, panels & help",
    "pages/AssistantHome/ui/List.tsx",
    "Remove, as a small icon button whose name says what goes.",
    null,
    { usedIn: "Shown inside ListRows above" },
  ),
  X(
    "InlineConfirm",
    "Lists, panels & help",
    "pages/AssistantHome/ui/List.tsx",
    "A confirm that sits in place of a row's actions. Never a browser dialog.",
    InlineConfirmSample,
  ),
  X(
    "ListError",
    "Lists, panels & help",
    "pages/AssistantHome/ui/List.tsx",
    "A list's error, under it. Nothing when there is none.",
    ListErrorSample,
  ),
  X(
    "ListSkeleton",
    "Lists, panels & help",
    "pages/AssistantHome/ui/List.tsx",
    "Rows at their final height while a list loads, so nothing below jumps.",
    ListSkeletonSample,
  ),
  X(
    "Sheet",
    "Lists, panels & help",
    "pages/AssistantHome/ui/Sheet.tsx",
    "A panel over the page with a scrim. Esc closes it and focus stays inside.",
    SheetSample,
  ),
  X(
    "Parts",
    "Lists, panels & help",
    "pages/AssistantHome/ui/Parts.tsx",
    "The parts of a section as tabs; the arrow keys move between them.",
    PartsSample,
  ),
  X(
    "HelpToggle",
    "Lists, panels & help",
    "pages/AssistantHome/ui/Help.tsx",
    "A question mark that opens a short explainer under the heading. A disclosure, not a hover tip.",
    HelpToggleSample,
  ),
  X(
    "MoreMenu",
    "Lists, panels & help",
    "pages/AssistantHome/ui/Menu.tsx",
    "The header's ··· menu. Enter or Space opens it, arrows move, Esc closes it.",
    MoreMenuSample,
  ),
  X(
    "HelpTip",
    "Lists, panels & help",
    "components/knowledge-book/HelpTip.tsx",
    "A question-mark tooltip for a knowledge-book control whose effect isn't obvious.",
    HelpTipSample,
  ),
  X(
    "Help",
    "Lists, panels & help",
    "components/assistant-workspace/RegistryField.tsx",
    "The same question-mark tooltip, for the workspace form's settings.",
    null,
    { usedIn: "Workspace: FormStrip, RegistryForm, SessionEditor" },
  ),
  X(
    "LoadFailed",
    "Lists, panels & help",
    "pages/AssistantHome/sections/AccessLists.tsx",
    "A warning note with Retry, for a list that did not load.",
    null,
    { usedIn: "Home lists: ResponderAgreement, DocumentsList, PeopleLists, QuickReplies, Team" },
  ),
  X(
    "ChatbotBuild",
    "Screen parts",
    "pages/Onboarding/create/ChatbotBuild.tsx",
    "The copilot-and-preview screen's builder half, with its own command line.",
    null,
    { usedIn: "Home: Edit (the build screen) and Test it (the checkup)" },
  ),
  X(
    "YourAnswers",
    "Screen parts",
    "pages/AssistantHome/sections/YourAnswers.tsx",
    "The setup answers a good bot was made with, shown where each one belongs.",
    null,
    { usedIn: "Home: What it knows, Settings" },
  ),

  // Onboarding
  X(
    "ReadingLine",
    "Screen parts",
    "pages/Onboarding/flow/ReadingLine.tsx",
    "The one animated motif: a thin line while it reads, what it has read, and the facts counted.",
    ReadingLineSample,
  ),
  X("Qr", "Screen parts", "pages/Onboarding/screens/Live.tsx", "The bot page's QR code.", null, {
    alsoFiles: ["pages/Onboarding/Screens.tsx"],
    usedIn: "Home: LinkQr, WhatsAppSetup. Setup: GoLive, Ready",
  }),

  // Visitor page
  X(
    "ScreenHeading",
    "Visitor page",
    "botPage/components/parts.tsx",
    "A screen's heading, focused when the screen appears so screen readers announce it.",
    VisitorHeadingSample,
  ),
  X(
    "PrimaryButton",
    "Visitor page",
    "botPage/components/parts.tsx",
    "The visitor page's main button, on the owner's brand colour.",
    VisitorButtonsSample,
  ),
  X(
    "TextButton",
    "Visitor page",
    "botPage/components/parts.tsx",
    "The visitor page's quiet button.",
    null,
    { usedIn: "Shown beside PrimaryButton above" },
  ),
  X(
    "ErrorText",
    "Visitor page",
    "botPage/components/parts.tsx",
    "An error the visitor can read, announced as it appears.",
    VisitorErrorSample,
  ),
  X(
    "SafetyNotice",
    "Visitor page",
    "botPage/components/parts.tsx",
    'The fixed "an AI and people may read this chat" notice. Always shown, never dismissed.',
    VisitorNoticeSample,
  ),
  X(
    "TestOnly",
    "Visitor page",
    "botPage/components/parts.tsx",
    "Try it's mark on a card: nothing a test chat confirms is saved.",
    VisitorTestOnlySample,
  ),
  X(
    "PageHeader",
    "Visitor page",
    "botPage/components/parts.tsx",
    "The bar at the top of every screen after the cover: the orb or picture, the name, a status line.",
    null,
    { usedIn: "Bot page screens: Access, Chat, Prechat" },
  ),
  X(
    "ConfirmationCard",
    "Visitor page",
    "botPage/components/parts.tsx",
    "A booking or change made in a reply, from the stored record.",
    null,
    { usedIn: "Bot page Chat; Try it's DraftTestPane" },
  ),
  X(
    "ReplyPartsView",
    "Visitor page",
    "botPage/components/parts.tsx",
    "What a reply carries beside its text: a card to confirm, chips, one entry's card, next questions.",
    null,
    { usedIn: "Bot page Chat; Try it's DraftTestPane" },
  ),
  X(
    "AssistantAvatar",
    "Visitor page",
    "botPage/look/parts.tsx",
    "The assistant's picture beside its replies, or its initials. Never on a crisis reply.",
    null,
    { usedIn: "Bot page: Chat and the shared parts" },
  ),
  X(
    "WelcomeMediaView",
    "Visitor page",
    "botPage/look/LazyWelcomeMedia.tsx",
    "The welcome's picture or sound. Its player loads only when a page has welcome media.",
    null,
    { usedIn: "Bot page: Chat and Cover" },
  ),
  X(
    "Cover",
    "Visitor page",
    "botPage/screens/Cover.tsx",
    "The first screen: the cover image, the logo, the heading, what it isn't, and Start.",
    null,
    { usedIn: "Bot page: BotPageApp and BotPagePreview" },
  ),
  X("Chat", "Visitor page", "botPage/screens/Chat.tsx", "The chat screen.", null, {
    usedIn: "Bot page: BotPageApp, BotPagePreview; Home → Try it",
  }),
  X(
    "CrisisInfo",
    "Visitor page",
    "botPage/screens/Access.tsx",
    "The help-line information shown when a message looks like a crisis.",
    null,
    { usedIn: "Bot page: Chat, Cover, ErrorState" },
  ),
  X(
    "BotPagePreview",
    "Visitor page",
    "botPage/BotPagePreview.tsx",
    "The bot page as a visitor sees it, drawn from the same screens, for the live preview.",
    null,
    { usedIn: "Look tab (LookPreview); setup (BrandPreview)" },
  ),

  // Screen parts: one job each, used by two files
  X(
    "AssistantCopilotPanel",
    "Screen parts",
    "components/assistant-copilot/index.ts",
    "The copilot's panel beside the builder.",
    null,
    { usedIn: "AssistantWorkspace, HomeCopilotPanel, Create and build" },
  ),
  X(
    "KnowledgeBook",
    "Screen parts",
    "components/knowledge-book/index.ts",
    "The knowledge book: chapters of passages the assistant answers from.",
    null,
    { usedIn: "AssistantWorkspace; Home → Knows" },
  ),
  X(
    "ChunkRow",
    "Screen parts",
    "components/knowledge-book/ChunkRow.tsx",
    "One passage: its words, whether it is ready, and Edit and Delete for someone who may change it.",
    null,
    { usedIn: "Knowledge book: ChunkList, RetrievalTester, SearchPanel" },
  ),
  X(
    "AddPassage",
    "Screen parts",
    "components/knowledge-book/AddPassage.tsx",
    "Add a passage by typing it; the system decides where it belongs.",
    null,
    { usedIn: "Knowledge book: ChapterTree, ChunkList" },
  ),
  X(
    "ChangeCentre",
    "Screen parts",
    "components/assistant-workspace/ChangeCentre.tsx",
    'History and "Waiting to go live" as tabs: one place to undo.',
    null,
    { usedIn: "AssistantWorkspace, HomeCopilotPanel" },
  ),
  X(
    "Sparkline",
    "Screen parts",
    "pages/Analytics/chartKit.tsx",
    "A minimal trend line for a tile. Gaps in the data show as gaps.",
    null,
    {
      usedIn:
        "Home: Checkup, HowItsDoing, Scorecard. Not drawn here so the tab does not load the chart library.",
    },
  ),
  X(
    "TemplateSetup",
    "Screen parts",
    "pages/Templates/TemplateSetup.tsx",
    "Start from a template: the cards in two groups, then its setup questions, each skippable.",
    null,
    { usedIn: "Lists (TemplateAdd); setup (StartPanel, DraftTemplate)" },
  ),
  X(
    "SetupQuestion",
    "Screen parts",
    "pages/Templates/TemplateSetup.tsx",
    "One of a template's setup questions.",
    null,
    { usedIn: "Setup: ReadThenAsk, Missing" },
  ),
  X(
    "TemplateResult",
    "Screen parts",
    "pages/Templates/TemplateSetup.tsx",
    "What a template did, in the owner's words: added, kept, the pack, the checkup, the settings it set. On a good bot that exists, the settings it only suggests, each with its own Use this.",
    null,
    { usedIn: "Lists (TemplateAdd); setup (DraftTemplate)" },
  ),
  X(
    "TemplateOriginLine",
    "Screen parts",
    "pages/Templates/TemplateOriginLine.tsx",
    '"Set up from: {template}", and how many example entries are still in a list.',
    null,
    { usedIn: "Home: HowItWorks, Overview" },
  ),
  X(
    "AboutTemplateButton",
    "Screen parts",
    "pages/Templates/TemplateAbout.tsx",
    '"About this template": a quiet button beside a template that opens its builder note and starter documents in a side panel. Renders nothing when the template has neither.',
    null,
    {
      usedIn:
        "Template cards (TemplateSetup); setup (ReadThenAsk, TemplateCatalog, OnboardingFlow)",
    },
  ),
  X(
    "AssistantBlock",
    "Screen parts",
    "pages/AssistantHome/userLists/AssistantBlock.tsx",
    "What the assistant can do with a list: look things up, add entries, change entries.",
    null,
    { usedIn: "Home → Lists: ListsSection, ReadyMadeSetup" },
  ),
  X(
    "BuiltInPanel",
    "Screen parts",
    "pages/AssistantHome/userLists/ListsSection.tsx",
    "The assistant's own tools: what each does, and where it is changed.",
    null,
    { usedIn: "Home: Channels, Settings" },
  ),
  X(
    "EntryForm",
    "Screen parts",
    "pages/AssistantHome/userLists/EntryForm.tsx",
    "Add or edit a list entry: one input per kind of detail.",
    null,
    { usedIn: "Home → Lists: EntriesTable, RulesBlock" },
  ),
  X(
    "RepeatWeekly",
    "Screen parts",
    "pages/AssistantHome/userLists/RepeatWeekly.tsx",
    "Repeat weekly until: days, times, an interval and an end date.",
    null,
    { usedIn: "Home → Lists: EntriesTable, ReadyMadeSetup" },
  ),
  X(
    "AudienceAgeField",
    "Screen parts",
    "pages/AssistantHome/safety/SafetyFields.tsx",
    "Who will use it: adults only, or people who may be under 18. Saves at once.",
    null,
    { usedIn: "Create and build (GoLive); setup (KeepSafe)" },
  ),
  X(
    "HumanContactField",
    "Screen parts",
    "pages/AssistantHome/safety/SafetyFields.tsx",
    "How a customer reaches a person: phone, email and web page; at least one.",
    null,
    { usedIn: "Create and build (GoLive); setup (KeepSafe)" },
  ),
  X(
    "HelplineConfirm",
    "Screen parts",
    "pages/AssistantHome/sections/Safety.tsx",
    "Confirm a helpline number a template wrote before it goes into crisis replies.",
    null,
    { usedIn: "Home → Settings; setup (KeepSafe)" },
  ),
  X(
    "AvoidTopics",
    "Screen parts",
    "pages/AssistantHome/AvoidTopics.tsx",
    '"Anything it shouldn\'t talk about?": the topics the assistant avoids.',
    null,
    { usedIn: "Home → HowItWorks; setup (MakeItYours)" },
  ),
  X(
    "WhoMayChat",
    "Screen parts",
    "pages/AssistantHome/sections/WhoMayChat.tsx",
    "The invite list for who may chat. Removing someone takes effect at once.",
    null,
    { usedIn: "Home → Channels; Create and build (AccessSection)" },
  ),
  X(
    "TryIt",
    "Screen parts",
    "pages/AssistantHome/TryIt.tsx",
    "The real bot page chat, in the page's brand, inside a phone.",
    null,
    { usedIn: "Home; setup (CheckupScreen)" },
  ),
  X(
    "BuildScreen",
    "Screen parts",
    "pages/Onboarding/create/BuildScreen.tsx",
    "Create and build: one screen for a new chatbot and an existing one.",
    null,
    { usedIn: "Setup: OnboardingSession, ChatbotBuild" },
  ),
  X(
    "GoLiveSection",
    "Screen parts",
    "pages/Onboarding/create/GoLive.tsx",
    "The go-live checklist and the Go live button.",
    null,
    { usedIn: "Create and build: BuildScreen, DirectForm" },
  ),
  X(
    "SafetyTermsAgree",
    "Screen parts",
    "pages/Onboarding/create/GoLive.tsx",
    '"Read what we promise each other" and "I agree".',
    null,
    { usedIn: "Home → Settings; setup (KeepSafe)" },
  ),
  X(
    "SourcesSection",
    "Screen parts",
    "pages/Onboarding/create/Sources.tsx",
    "What the chatbot reads from, each with its status, and adding more.",
    null,
    { usedIn: "Create and build: BuildScreen, DirectForm" },
  ),
  X(
    "PurposeInput",
    "Screen parts",
    "pages/Onboarding/create/Fields.tsx",
    'What the chatbot is for: a short list sent at once, and a note for "something else".',
    null,
    { usedIn: "Create and build (GoLive); setup (KeepSafe)" },
  ),
  X(
    "LikelyQuestions",
    "Screen parts",
    "pages/Onboarding/LikelyQuestions.tsx",
    '"Run 10 likely questions": runs once when it opens and can take about 90 seconds.',
    null,
    { usedIn: "Setup: DraftTestPane, CheckupUpFront" },
  ),
];
