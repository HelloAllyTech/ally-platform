import React, { useState } from "react";

import {
  AssistantLine,
  Button,
  Chip,
  ColourPicker,
  Combobox,
  DatePicker,
  FindingLine,
  HelpTip,
  Input,
  Kbd,
  Loading,
  Notice,
  OptionList,
  Orb,
  PrimaryButton,
  ProgressBar,
  Question,
  Segmented,
  Select,
  Skeleton,
  SourceChip,
  StatusPill,
  Switch,
  TimePicker,
  Textarea,
  BuildSteps,
  ChoiceRows,
  SwatchPicker,
  type SelectOption,
  type StatusTone,
} from "@components/v2";

import { DESIGN_SYSTEM_COPY as C } from "./copy";
import { SHARED_COMPONENTS } from "./shared";

import type { ComponentEntry, ComponentGroup } from "./types";

const OPTIONS: SelectOption[] = [
  { value: "warm", label: "Warm" },
  { value: "balanced", label: "Balanced" },
  { value: "formal", label: "Formal" },
];
const TONES: StatusTone[] = ["new", "active", "done", "stopped", "neutral"];
const noop = () => undefined;
// ds-ok: sample data for the colour pickers, not styling
const SWATCHES = [
  { hex: "#a5522f", name: "Clay" }, // ds-ok: sample data
  { hex: "#4e5f3a", name: "Olive" }, // ds-ok: sample data
]; // ds-ok: sample data

const Row: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="ds-row">{children}</div>
);

const ButtonSample: React.FC = () => (
  <Row>
    <Button variant="primary">Primary</Button>
    <Button>Secondary</Button>
    <Button variant="ghost">Ghost</Button>
    <Button variant="danger">Delete</Button>
    <Button variant="icon" aria-label="Close">
      ×
    </Button>
    <Button variant="primary" disabled>
      Disabled
    </Button>
  </Row>
);
const InputSample: React.FC = () => (
  <Input placeholder="Type here" aria-label="Sample text field" />
);
const TextareaSample: React.FC = () => (
  <Textarea placeholder="Longer text" aria-label="Sample text area" />
);
const HelpTipSample: React.FC = () => <HelpTip label="Opens on hover and on keyboard focus." />;
const NoticeSample: React.FC = () => (
  <div className="ds-stack">
    <Notice kind="error" title="That didn't save. Try again." />
    <Notice kind="warning" title="Two changes are waiting for you." onClose={() => undefined} />
  </div>
);
const LoadingSample: React.FC = () => <Loading label="Writing…" />;
const PrimaryButtonSample: React.FC = () => (
  <PrimaryButton enterHint="press Enter ↵">Continue</PrimaryButton>
);
const ChipSample: React.FC = () => {
  const [on, setOn] = useState(["a"]);
  const toggle = (id: string) =>
    setOn(s => (s.includes(id) ? s.filter(x => x !== id) : [...s, id]));
  return (
    <Row>
      {["a", "b", "c"].map(id => (
        <Chip key={id} selected={on.includes(id)} onToggle={() => toggle(id)}>
          Topic {id.toUpperCase()}
        </Chip>
      ))}
      <Chip outline>Outline</Chip>
    </Row>
  );
};
const OptionSample: React.FC = () => (
  <OptionList
    label="Pick one"
    keysHint="Press A, B or C"
    letterKeys={false}
    onChoose={noop}
    options={[
      { id: "a", label: "Answer questions", hint: "From your documents" },
      { id: "b", label: "Take bookings" },
      { id: "c", label: "Not available", disabled: true },
    ]}
  />
);
const SegmentedSample: React.FC = () => {
  const [v, setV] = useState("balanced");
  return (
    <Segmented
      label="Tone"
      value={v}
      onChange={setV}
      options={OPTIONS.map(o => ({ id: o.value, label: o.label }))}
    />
  );
};
const SelectSample: React.FC = () => {
  const [v, setV] = useState("warm");
  return <Select label="Tone of voice" value={v} options={OPTIONS} onChange={setV} />;
};
const ComboboxSample: React.FC = () => {
  const [v, setV] = useState<SelectOption | null>(null);
  return (
    <Combobox
      label="Find a topic"
      value={v}
      options={OPTIONS}
      onSearch={noop}
      onChange={setV}
      emptyText="No matches"
    />
  );
};
const SwitchSample: React.FC = () => {
  const [on, setOn] = useState(true);
  return (
    <Switch
      label="Reply on WhatsApp"
      hint="Turn off to pause the bot"
      checked={on}
      onChange={setOn}
    />
  );
};
const DateSample: React.FC = () => {
  const [d, setD] = useState("2026-12-09");
  const [t, setT] = useState("10:30");
  return (
    <Row>
      <DatePicker
        label="Date"
        value={d}
        onChange={setD}
        today="2026-12-09"
        format={v => v}
        labels={{
          date: "Date",
          time: "Time",
          previousMonth: "Previous month",
          nextMonth: "Next month",
          today: "Today",
        }}
      />
      <TimePicker label="Time" value={t} onChange={setT} />
    </Row>
  );
};
const FieldSample: React.FC = () => (
  <div className="ds-stack">
    <Input placeholder="Input: text field" aria-label="Sample text field" />
    <div className="ally-card">ally-card: a plain surface</div>
  </div>
);
const StatusSample: React.FC = () => (
  <Row>
    {TONES.map(t => (
      <StatusPill key={t} tone={t} label={t} />
    ))}
  </Row>
);
const SkeletonSample: React.FC = () => (
  <div className="ds-stack">
    <Skeleton width="60%" />
    <Skeleton width="90%" />
  </div>
);
const ProgressSample: React.FC = () => <ProgressBar value={60} label="Setup progress" />;
const OrbSample: React.FC = () => (
  <Row>
    <Orb />
    <Orb working />
  </Row>
);
const AssistantLineSample: React.FC = () => (
  <AssistantLine>I read your site and found three topics.</AssistantLine>
);
const QuestionSample: React.FC = () => (
  <Question
    eyebrow="Step 2"
    title="What should people call your bot?"
    subtitle="You can change this later."
    as="h2"
  />
);
const TypeSample: React.FC = () => (
  <div className="ds-stack">
    <span className="ally-label">ally-label</span>
    <span className="ally-display">ally-display</span>
    <span className="ally-heading">ally-heading</span>
    <span className="ally-body">ally-body: the paragraph text.</span>
    <span className="ally-small">ally-small: captions and hints.</span>
  </div>
);
const KbdSample: React.FC = () => (
  <Row>
    <Kbd>A</Kbd>
    <Kbd>Enter ↵</Kbd>
  </Row>
);
const FindingSample: React.FC = () => (
  <div className="ds-stack">
    <FindingLine index={0}>Opening hours are on the contact page.</FindingLine>
    <SourceChip label="example.com/contact" />
  </div>
);
const BuildStepsSample: React.FC = () => <BuildSteps steps={["Read", "Draft", "Check"]} done={1} />;
const ColourSample: React.FC = () => {
  const [hex, setHex] = useState(SWATCHES[0].hex);
  return (
    <ColourPicker
      label="Brand colour"
      value={hex}
      onChange={setHex}
      swatches={SWATCHES.map(w => w.hex)}
      customLabel="Custom"
    />
  );
};
const SwatchSample: React.FC = () => {
  const [hex, setHex] = useState(SWATCHES[0].hex);
  return <SwatchPicker label="Colour" value={hex} onChange={setHex} swatches={SWATCHES} />;
};
const ChoiceSample: React.FC = () => {
  const [v, setV] = useState("a");
  return (
    <ChoiceRows
      label="Reply length"
      radio
      value={v}
      onChange={setV}
      rows={[
        { id: "a", name: "Short" },
        { id: "b", name: "Detailed" },
      ]}
    />
  );
};

const E = (
  name: string,
  group: ComponentGroup,
  does: string,
  sample: React.FC | null,
  extra: Partial<ComponentEntry> = {},
): ComponentEntry => ({ name, group, from: "@components/v2", does, sample, ...extra });

/**
 * Every exported member of `components/v2` has one entry here. `__tests__/registry.test.tsx` fails
 * when a component is exported and not listed, so a new component cannot reach Good Bots without
 * appearing on the Design system tab. `sample: null` means "no live sample yet" and needs a
 * `usedIn` so a reader knows where to see it.
 *
 * What screens use from outside `components/v2` is in `shared.tsx`, kept complete by
 * `__tests__/coverage.test.ts`; `COMPONENTS` is both lists.
 */
const V2_COMPONENTS: ComponentEntry[] = [
  E(
    "Button",
    "Actions",
    "Every button, one height. primary, secondary, ghost, danger, icon; bare for a clickable tab, row or card the screen draws.",
    ButtonSample,
    {
      rule: C.rules.oneButton,
    },
  ),
  E(
    "PrimaryButton",
    "Actions",
    "The screen's main action with the Enter hint.",
    PrimaryButtonSample,
  ),
  E("Kbd", "Actions", "Key cap for shortcuts.", KbdSample),
  E("Chip", "Choices", "Pill toggle for multi-select.", ChipSample),
  E("OptionList", "Choices", "Lettered single choice with auto-advance.", OptionSample),
  E("Segmented", "Choices", "Two to four mutually exclusive choices.", SegmentedSample),
  E("ChoiceRows", "Choices", "Rows with a title and detail; single or multi.", ChoiceSample),
  E("SwatchPicker", "Choices", "Named colour swatches.", SwatchSample),
  E("ColourPicker", "Choices", "Swatches plus a custom colour.", ColourSample),
  E("PresetPicker", "Choices", "Look presets as light/dark cards.", null, {
    usedIn: "Look tab (Good Bots home → Look)",
  }),
  E("Input", "Fields", "Single-line text field (text, number, search, url...).", InputSample),
  E("Textarea", "Fields", "Multi-line text field.", TextareaSample),
  E("Select", "Fields", "Listbox select. Never a native <select>.", SelectSample, {
    rule: C.rules.noNative,
  }),
  E("Combobox", "Fields", "Searchable select.", ComboboxSample, { rule: C.rules.noNative }),
  E("DatePicker", "Fields", "Day picker with month grid.", DateSample, { rule: C.rules.noNative }),
  E("TimePicker", "Fields", "Time of day, every N minutes.", null, {
    usedIn: "Shown beside DatePicker above",
    rule: C.rules.noNative,
  }),
  E("Switch", "Fields", "On/off with its words beside it.", SwitchSample),
  E(
    "StatusPill",
    "Status & feedback",
    "Status as a coloured pill; tone follows list order.",
    StatusSample,
  ),
  E("Skeleton", "Status & feedback", "Grey bar while loading.", SkeletonSample),
  E(
    "Notice",
    "Status & feedback",
    "A message that stays until dealt with: error, warning or info.",
    NoticeSample,
  ),
  E("Loading", "Status & feedback", "A spinner with its words, for a short wait.", LoadingSample),
  E(
    "HelpTip",
    "Status & feedback",
    "A ? beside a control whose effect isn't obvious. Shows on hover and focus.",
    HelpTipSample,
  ),
  E("ProgressBar", "Status & feedback", "Thin determinate progress.", ProgressSample),
  E("Orb", "Status & feedback", "The signature element beside builder lines.", OrbSample),
  E("Toast", "Status & feedback", "Ink pill confirmation with Undo; auto-dismisses.", null, {
    usedIn: "Any save or change confirmation",
  }),
  E("AssistantLine", "Content", "The builder speaking, with the orb.", AssistantLineSample),
  E(
    "Question",
    "Content",
    "A screen's question: eyebrow, display title, subtitle.",
    QuestionSample,
  ),
  E("FindingLine", "Content", "One numbered finding.", FindingSample),
  E("SourceChip", "Content", "Where a finding came from.", null, {
    usedIn: "Shown under FindingLine above",
  }),
  E("BuildSteps", "Content", "Read, draft, check progress list.", BuildStepsSample),
  E("ImageSlot", "Content", "Drop-or-pick image slot with progress.", null, {
    usedIn: "Look tab, media library",
  }),
  E("LearnedCard", "Composites", "What the bot learned from a source.", null, {
    usedIn: "Setup flow → Read",
  }),
  E("SafetyCard", "Composites", "A safety decision to confirm.", null, {
    usedIn: "Setup flow → Safety",
  }),
  E("DesignCard", "Composites", "A look proposal.", null, { usedIn: "Setup flow → Look" }),
  E("CheckRow", "Composites", "One checkup line with status.", null, { usedIn: "Checkup" }),
  E("GapCard", "Composites", "A gap found by the checkup.", null, { usedIn: "Checkup" }),
  E("MeasureCard", "Composites", "A measured number with context.", null, { usedIn: "Checkup" }),
  E("PhonePreview", "Composites", "The bot inside a phone frame.", null, {
    usedIn: "Look tab, create flow",
  }),
  E("SplitBuild", "Composites", "Build and test side by side; stacks when narrow.", null, {
    usedIn: "Create and build",
  }),
  E("StepFrame", "Composites", "The frame around every setup step.", null, {
    usedIn: "Setup flow",
  }),
  E("TellMeSomethingElse", "Composites", "The free-text escape hatch under choices.", null, {
    usedIn: "Setup flow",
  }),
  E("Typography", "Content", "The text classes. Never set font size by hand.", TypeSample),
  E(
    "Field & Card classes",
    "Fields",
    "`ally-input`, `ally-card`: the plain field and surface.",
    FieldSample,
  ),
];

export const COMPONENTS: ComponentEntry[] = [...V2_COMPONENTS, ...SHARED_COMPONENTS];
