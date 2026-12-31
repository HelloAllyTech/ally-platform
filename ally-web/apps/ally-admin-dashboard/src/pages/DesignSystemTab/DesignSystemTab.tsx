import { useRef, useState, type ReactNode } from "react";

import { Mic, Pause, Square, X } from "lucide-react";

import {
  Accordion,
  Avatar,
  Badge,
  BarChart,
  Banner,
  BugReportForm,
  Button,
  CallControlButton,
  CallScreen,
  type CallScreenProps,
  CallRoom,
  Callout,
  ChatMessage,
  ChatThread,
  Checkbox,
  CodeBlock,
  ColorField,
  Combobox,
  MultiCombobox,
  DateField,
  Dialog,
  Dropdown,
  FullScreenOverlay,
  EmptyState,
  Field,
  FileInput,
  FilePicker,
  FilterBar,
  InlineMessage,
  GoogleSignInButton,
  EventFeed,
  ScoreMeter,
  ParticipantCard,
  CallControls,
  ListNav,
  AssistantLine,
  OptionList,
  PrimaryAction,
  Question,
  ToggleChip,
  RichText,
  ArtifactMarker,
  ArtifactLabelPalette,
  SimulationDetailsDialog,
  CallSidebar,
  TextChatPanel,
  StateStepper,
  Checklist,
  ChecklistMode,
  TurnState,
  SessionTimeBar,
  Image,
  ImagePicker,
  InfiniteScroll,
  MaxActiveUsersDialog,
  Input,
  LandingPageView,
  type LandingPageConfig,
  LiveBadge,
  MediaCard,
  Menu,
  NumberField,
  Link,
  Popover,
  PageHeader,
  DataTable,
  Pagination,
  Progress,
  StepList,
  StepTick,
  Prose,
  RadioGroup,
  RowButton,
  Scrim,
  Select,
  SearchField,
  ExpandableCard,
  Skeleton,
  Spinner,
  Slider,
  StatTile,
  Streak,
  Swatch,
  SwipeAction,
  BarButton,
  OptionCard,
  OrbButton,
  PagerDots,
  PickTile,
  RadioCard,
  StepButton,
  StretchedButton,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableFrame,
  TableHead,
  TableHeader,
  TableRow,
  TabNav,
  TabStrip,
  Tabs,
  Tag,
  TagList,
  Textarea,
  Tooltip,
  TooltipProvider,
  Video,
  ToastProvider,
  Upload,
  colorTokens,
  useToast,
  type FileInputHandle,
} from "@ally-ui-mono/design-system";
import {
  AreaChart,
  ColumnChart,
  ComboChart,
  DonutChart,
  LineChart,
  ScatterChart,
} from "@ally-ui-mono/design-system/charts";
import { en } from "@constants";
import { useDocumentTitle } from "@routes/useDocumentTitle";
import "@ally-ui-mono/design-system/tokens.css";
import "@ally-ui-mono/design-system/fonts.css";

/**
 * The one place the Ally design system is shown. Read-only: every example is the real component
 * from `libs/design-system`, so what you see here is what ships. Change the system there, not here.
 */
const Section = ({ id, title, children }: { id: string; title: string; children: ReactNode }) => (
  <section
    id={id}
    aria-labelledby={`${id}-h`}
    className="flex flex-col gap-ds-4 border-t border-ds-line py-ds-8"
  >
    <h2 id={`${id}-h`} className="ds-type-h2 text-ds-ink">
      {title}
    </h2>
    {children}
  </section>
);

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri"];
const trend = (series: string, values: number[]) =>
  values.map((y, i) => ({ x: DAYS[i] as string, y, series }));
const CHART_SERIES = {
  Chats: { tone: 1 as const },
  Escalations: { tone: "danger" as const },
};
const LINE_DATA = [...trend("Chats", [8, 12, 5, 14, 11]), ...trend("Escalations", [1, 0, 2, 1, 0])];
const COLUMN_DATA = [
  ...trend("Chats", [8, 12, 5, 14, 11]),
  ...trend("Escalations", [1, 0, 2, 1, 0]),
];
const SCATTER_DATA = [
  { x: 2, y: 61, series: "Counsellors" },
  { x: 5, y: 72, series: "Counsellors" },
  { x: 9, y: 84, series: "Counsellors" },
  { x: 3, y: 58, series: "Supervisors" },
  { x: 8, y: 77, series: "Supervisors" },
];

const Row = ({ children }: { children: ReactNode }) => (
  <div className="flex flex-wrap items-center gap-ds-3">{children}</div>
);

const ToastDemo = () => {
  const toast = useToast();
  return (
    <Button variant="secondary" onClick={() => toast("Saved. Everyone can see the change.")}>
      Show a toast
    </Button>
  );
};

const BugReportDemo = () => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        Report a problem
      </Button>
      <BugReportForm
        open={open}
        onClose={() => setOpen(false)}
        onSubmit={() => Promise.resolve()}
        onSuccess={() => setOpen(false)}
      />
    </>
  );
};

const landingSample: LandingPageConfig = {
  version: 1,
  template: "standard",
  languages: { enabled: ["en", "hi"], default: "en" },
  signUp: { enabled: false },
  logo: { source: "tenant", url: null, alt: {} },
  headings: {
    first: { en: "Practise hard conversations" },
    second: { en: "Short courses and safe practice" },
    third: {},
  },
  hero: { enabled: false, imageUrl: null, imageAlt: {} },
  helpline: { enabled: true, text: { en: "In danger now? Call your local helpline." } },
  slider: { enabled: false, slides: [] },
  cards: {
    enabled: true,
    items: (["practice", "courses", "resources"] as const).map(key => ({
      key,
      enabled: true,
      title: { en: key.charAt(0).toUpperCase() + key.slice(1) },
      intro: { en: "What visitors find here." },
      entries: [],
    })),
  },
  footer: {
    disclaimer: { enabled: true, text: { en: "Not an emergency service." } },
    showAllyLogo: true,
    showTenantLogo: false,
    partners: [],
  },
};

const LandingDemo = () => {
  const [config, setConfig] = useState(landingSample);
  const [language, setLanguage] = useState<LandingPageConfig["languages"]["default"]>("en");
  return (
    <LandingPageView
      config={config}
      branding={{ displayName: "Sample organization", logoUrl: null }}
      language={language}
      onLanguageChange={setLanguage}
      section={null}
      onSectionChange={() => undefined}
      editable
      onConfigChange={setConfig}
    />
  );
};

const noop = () => undefined;
const asyncNoop = async () => undefined;
const labSample: CallScreenProps["lab"] = {
  phase: "live",
  error: null,
  errorDetail: null,
  sessionId: null,
  endedByRoleplay: false,
  room: null,
  roleplay: { id: "sample", title: "Priya, the night before a test", portrait: false },
  run: null,
  captions: [],
  activity: [
    { seq: 1, t: 1, agent: "coach", kind: "note", text: "Try a reflection", data: { turn: 1 } },
  ],
  report: null,
  micEnabled: true,
  micTrack: null,
  characterSpeaking: true,
  paused: false,
  coachEnabled: true,
  coach: { enabled: true, maxNotes: 10 },
  voice: null,
  clock: { liveSince: null, pausedAt: null, pausedMs: 0, endedAt: null },
  stop: asyncNoop,
  toggleMic: asyncNoop,
  togglePause: asyncNoop,
  setCoachEnabled: noop,
  reset: noop,
};

const people = [
  { id: "1", name: "Asha Rao", role: "Trainer" },
  { id: "2", name: "आशा राव", role: "Supervisor" },
];

const artifactSampleLabels = [
  { id: "l1", text: "Minimising", color: "amber" as const },
  { id: "l2", text: "Closed question", color: "teal" as const },
];

export const DesignSystemTab = () => {
  useDocumentTitle(en.nav.pages.designSystem);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [density, setDensity] = useState<"comfortable" | "compact">("compact");
  const [open, setOpen] = useState(false);
  const [scenarioOpen, setScenarioOpen] = useState(false);
  const [fullOpen, setFullOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [combo, setCombo] = useState<string>();
  const [kind, setKind] = useState("");
  const [language, setLanguage] = useState("en");
  const [place, setPlace] = useState("");
  const [level, setLevel] = useState(40);
  const [row, setRow] = useState("a");
  const [swatch, setSwatch] = useState("var(--ds-accent)");
  const [option, setOption] = useState("a");
  const [pagerAt, setPagerAt] = useState(0);
  const [scrollCount, setScrollCount] = useState(8);
  const [capacityOpen, setCapacityOpen] = useState(false);
  const [radioCard, setRadioCard] = useState("a");
  const [cardOpen, setCardOpen] = useState(false);
  const [strip, setStrip] = useState("a");
  const [pill, setPill] = useState("a");
  const [seats, setSeats] = useState<number | null>(3);
  const [colour, setColour] = useState("");
  const [picked, setPicked] = useState("No file yet");
  const fileInput = useRef<FileInputHandle>(null);
  const [multi, setMulti] = useState<string[]>(["c1"]);
  const cities = Array.from({ length: 12 }, (_, i) => ({ value: `c${i}`, label: `City ${i + 1}` }));

  return (
    <div
      data-theme={theme}
      data-density={density === "compact" ? "compact" : undefined}
      className="min-h-full bg-ds-paper p-ds-8 text-ds-ink"
    >
      <ToastProvider>
        <TooltipProvider>
          <PageHeader
            title="Design System"
            description={`The one design system for every Ally web screen. This page is read-only: each example is the live component. To change the system, change the library.`}
            actions={
              <>
                <Button
                  variant="secondary"
                  onClick={() => setTheme(theme === "light" ? "dark" : "light")}
                >
                  Theme: {theme}
                </Button>
                <Button
                  variant="secondary"
                  onClick={() => setDensity(density === "compact" ? "comfortable" : "compact")}
                >
                  Density: {density}
                </Button>
              </>
            }
          />

          <Section id="colour" title="Colour">
            <div className="grid grid-cols-2 gap-ds-3 md:grid-cols-4 lg:grid-cols-6">
              {colorTokens.map(t => (
                <div key={t} className="flex flex-col gap-ds-1">
                  <div
                    className="h-12 rounded-ds-control border border-ds-line"
                    style={{ background: `var(--ds-${t})` }}
                  />
                  <code className="ds-type-code text-ds-muted">{t}</code>
                </div>
              ))}
            </div>
          </Section>

          <Section id="type" title="Type">
            {(
              [
                "display",
                "h1",
                "h2",
                "h3",
                "h4",
                "body",
                "body-compact",
                "label",
                "caption",
                "code",
              ] as const
            ).map(t => (
              <div key={t}>
                <p className={`ds-type-${t}`}>
                  {t}: Source Serif 4 reads well in long text. हिन्दी भी साफ़ दिखती है.
                </p>
                <code className="ds-type-code text-ds-muted">
                  .ds-type-{t} · var(--ds-text-{t})
                </code>
              </div>
            ))}
          </Section>

          <Section id="buttons" title="Buttons">
            <Row>
              <Button>Primary</Button>
              <Button variant="secondary">Secondary</Button>
              <Button variant="ghost">Ghost</Button>
              <Button variant="danger">Danger</Button>
              <Button variant="link">Link</Button>
              <Button loading>Saving</Button>
              <Button disabled>Disabled</Button>
            </Row>
            <div className="max-w-sm">
              <Button fullWidth>Full width</Button>
            </div>
            <Row>
              <Button size="sm">Small</Button>
              <Button size="md">Medium</Button>
              <Button size="lg">Large</Button>
            </Row>
            <Row>
              <Button
                size="xs"
                iconOnly
                aria-label="Close"
                variant="ghost"
                icon={<X aria-hidden />}
              />
              <Button size="xs" variant="secondary">
                Extra small
              </Button>
            </Row>
            <Row>
              <div className="w-56">
                <Button variant="secondary" align="start" wrap>
                  Start-aligned label that wraps onto a second line when it is long
                </Button>
              </div>
              <div className="w-56">
                <Button variant="secondary" align="start">
                  Start-aligned
                </Button>
              </div>
            </Row>
            <div className="w-72">
              <GoogleSignInButton onSuccess={() => undefined} />
            </div>
          </Section>

          <Section id="forms" title="Forms">
            <div className="grid max-w-xl gap-ds-4">
              <Field label="Name" hint="As it appears to learners" required>
                <Input placeholder="Asha Rao" />
              </Field>
              <Field label="Email" error="That doesn't look like an email address.">
                <Input defaultValue="asha@" />
              </Field>
              <Field label="Notes">
                <Textarea />
              </Field>
              <Field label="Role">
                <Select
                  aria-label="Role"
                  options={[
                    { value: "t", label: "Trainer" },
                    { value: "s", label: "Supervisor" },
                  ]}
                />
              </Field>
              <Field label="Kind (with an empty option)">
                <Select
                  options={[
                    { value: "", label: "Any kind" },
                    { value: "t", label: "Trainer" },
                    { value: "s", label: "Supervisor" },
                  ]}
                  value={kind}
                  onValueChange={setKind}
                />
              </Field>
              <Field label="City (disabled)">
                <Combobox options={cities} disabled onValueChange={() => undefined} />
              </Field>
              <Field label="Language (Dropdown: under 8 options, a plain list; clearLabel adds a “none” choice)">
                <Dropdown
                  options={[
                    { value: "en", label: "English" },
                    { value: "hi", label: "Hindi" },
                    { value: "kn", label: "Kannada" },
                  ]}
                  value={language}
                  onValueChange={setLanguage}
                  clearLabel="No language"
                />
              </Field>
              <Field label="Empty list (Dropdown: no options shows a short “No options” row; emptyText changes the words)">
                <Dropdown
                  aria-label="Empty list"
                  options={[]}
                  value=""
                  onValueChange={() => undefined}
                  placeholder="Pick a role"
                />
              </Field>
              <Field label="Loading list (Dropdown: loading shows “Loading…” until the options arrive)">
                <Dropdown
                  aria-label="Loading list"
                  options={[]}
                  value=""
                  onValueChange={() => undefined}
                  placeholder="Pick an organization"
                  loading
                />
              </Field>
              <Field label="Place (Dropdown: 8 or more, or searched on the server, becomes searchable)">
                <Dropdown
                  options={cities}
                  value={place}
                  onValueChange={setPlace}
                  onQueryChange={() => undefined}
                />
              </Field>
              <Field label="City (searchable, 8 or more options)">
                <Combobox
                  aria-label="City"
                  options={cities}
                  value={combo}
                  onValueChange={setCombo}
                />
              </Field>
              <Field label="Cities (pick several)">
                <MultiCombobox
                  options={cities}
                  values={multi}
                  onValuesChange={setMulti}
                  removeLabel="Remove city"
                />
              </Field>
              <Field label="Start date">
                <DateField />
              </Field>
              <Checkbox label="Send me a weekly summary" />
              <Checkbox label="Select all (some chosen)" indeterminate />
              <Checkbox aria-label="Select this row" />
              <div
                role="presentation"
                className="flex items-center gap-ds-3 rounded-ds-control border border-ds-line p-ds-3"
                onClick={() => setPicked("Row clicked")}
              >
                <Checkbox aria-label="Select without opening the row" stopPropagation />
                <span className="ds-type-body-compact">
                  A clickable row: the checkbox does not trigger it
                </span>
              </div>
              <Switch label="Notifications" />
              <RadioGroup
                label="Plan"
                display="cards"
                options={[
                  { value: "a", label: "Starter", description: "For one team" },
                  { value: "b", label: "Scale", description: "For many teams" },
                ]}
              />
              <RadioGroup
                label="Plan (disabled)"
                disabled
                options={[
                  { value: "a", label: "Starter" },
                  { value: "b", label: "Scale" },
                ]}
              />
              <Field label="Confidence">
                <Slider
                  value={level}
                  onValueChange={setLevel}
                  showValue
                  formatValue={v => `${v}%`}
                />
              </Field>
              <Field label="Seats">
                <NumberField
                  value={seats}
                  onValueChange={setSeats}
                  min={0}
                  max={20}
                  decrementLabel="Fewer seats"
                  incrementLabel="More seats"
                />
              </Field>
              <Field label="Brand colour">
                <ColorField value={colour} onValueChange={setColour} />
              </Field>
              <Field label="Inline title (bare input)">
                <Input bare defaultValue="Click and edit me" />
              </Field>
              <Field label="Message (bare, grows to 4 rows)">
                <Textarea bare autoGrow maxRows={4} placeholder="Type a long message" />
              </Field>
              <Field label="Notes (grows with its content)">
                <Textarea autoGrow maxRows={6} />
              </Field>
              <FilePicker label="Choose file" onFiles={() => undefined} />
              <Row>
                <Button variant="secondary" onClick={() => fileInput.current?.open()}>
                  Open the chooser from your own button
                </Button>
                <FileInput
                  ref={fileInput}
                  aria-label="Attach a file"
                  onFiles={files => setPicked(files.map(f => f.name).join(", "))}
                />
                <span className="ds-type-caption text-ds-muted">{picked}</span>
              </Row>
              <Upload label="Choose a file" onFiles={() => undefined} />
            </div>
          </Section>

          <Section id="data" title="Data">
            <Row>
              <Tag>Neutral</Tag>
              <Tag tone="accent">Accent</Tag>
              <Tag tone="success">Live</Tag>
              <Tag tone="warning">Review</Tag>
              <Tag tone="danger">Failed</Tag>
              <Avatar name="Asha Rao" />
              <Avatar name="आशा राव" size="lg" />
              <Streak days={4} />
              <Badge name="First chat" earned />
            </Row>
            <Row>
              <div className="h-16 w-24">
                <Image src="" fallbackText="Square" />
              </div>
              <div className="h-16 w-24">
                <Image src="" shape="rounded" fallbackText="Rounded" />
              </div>
              <div className="h-16 w-16">
                <Image src="" shape="circle" fallbackText="Circle" />
              </div>
            </Row>
            <Button variant="secondary" onClick={() => setCapacityOpen(true)}>
              Open the "at capacity" dialog
            </Button>
            <MaxActiveUsersDialog
              open={capacityOpen}
              onClose={() => setCapacityOpen(false)}
              onRetry={() => undefined}
              translations={{
                title: "We're at capacity",
                description: "Too many people are practising right now.",
                retry: "Try again",
                manualRetry: "Next try in {seconds} seconds",
                autoRetry: "Trying again in {seconds} seconds",
              }}
            />
            <div className="h-32 w-56">
              <Video src="" alt="Video sample" />
            </div>
            <div className="flex flex-wrap items-start gap-ds-6 bg-ds-immersive-bg p-ds-6">
              <ScoreMeter score={40} label="Points" />
              <SessionTimeBar
                startTime={new Date(Date.now() - 95_000).toISOString()}
                maxTimeSeconds={600}
              />
              <div className="h-40 w-72">
                <EventFeed
                  events={[
                    {
                      emoji: "🙂",
                      message: "Warm opening",
                      timestamp: new Date(Date.now() - 180_000).toISOString(),
                    },
                    {
                      emoji: "👍",
                      message: "Good open question",
                      timestamp: new Date().toISOString(),
                    },
                  ]}
                />
              </div>
            </div>
            <div className="flex flex-wrap items-start gap-ds-6 bg-ds-immersive-bg p-ds-6">
              <div className="h-48 w-40">
                <ParticipantCard name="Alex" speaking turnState={TurnState.USER_TURN_TO_SPEAK} />
              </div>
              <div className="h-24 w-20">
                <ParticipantCard name="You" muted compact turnState={TurnState.AI_LISTENING} />
              </div>
              <div className="w-64">
                <StateStepper
                  states={[
                    { id: "1", name: "Opening" },
                    { id: "2", name: "Discovery" },
                    { id: "3", name: "Closing" },
                  ]}
                  currentIndex={1}
                  startTime={new Date(Date.now() - 60_000).toISOString()}
                  maxTimeSeconds={600}
                />
              </div>
              <div className="w-64">
                <Checklist
                  mode={ChecklistMode.LIST}
                  items={[
                    { id: "a", name: "Greets the customer", message: "Say hello" },
                    { id: "b", name: "Asks an open question" },
                  ]}
                  triggeredIds={["a"]}
                />
              </div>
            </div>
            <div className="flex flex-wrap items-start gap-ds-6 bg-ds-immersive-bg p-ds-6">
              <CallControls
                controls={[
                  { id: "mute", label: "Mute", icon: <Mic />, onClick: () => undefined },
                  { id: "pause", label: "Pause", icon: <Pause />, onClick: () => undefined },
                  {
                    id: "end",
                    label: "End session",
                    icon: <Square />,
                    tone: "danger",
                    onClick: () => undefined,
                  },
                ]}
              />
              <div className="flex h-56 w-64">
                <CallSidebar
                  tabs={[
                    { id: "reminders", label: "Reminders", content: <p>Stay calm</p> },
                    { id: "live", label: "Live events", content: <p>Nothing yet</p>, badge: 2 },
                  ]}
                />
              </div>
              <div className="h-72 w-80">
                <TextChatPanel
                  clientName="Asha"
                  maxLength={2000}
                  isClientTyping
                  onSend={() => undefined}
                  onRetry={() => undefined}
                  messages={[
                    {
                      id: "1",
                      role: "client",
                      text: "Hello, I'm not sure why I'm here.",
                      status: "sent",
                    },
                    { id: "2", role: "learner", text: "I'm glad you reached out.", status: "sent" },
                  ]}
                />
              </div>
            </div>
            <Button onClick={() => setScenarioOpen(true)}>Scenario details dialog</Button>
            <SimulationDetailsDialog
              open={scenarioOpen}
              onClose={() => setScenarioOpen(false)}
              heading="Simulation Preview"
              title="Difficult conversation"
              description={<p>A learner supports a client who is not sure why they are here.</p>}
              triggerWarnings={[{ id: "1", name: "Grief" }]}
              primary={{ label: "Start session", onClick: () => setScenarioOpen(false) }}
              secondary={{ label: "Close", onClick: () => setScenarioOpen(false) }}
            />
            <div className="flex flex-col gap-ds-4">
              <RichText content="<h2>Scenario</h2><p>A learner supports a <strong>client</strong> who is unsure why they called.</p><ul><li>Stay calm</li><li>Ask open questions</li></ul>" />
              <ArtifactLabelPalette
                labels={artifactSampleLabels}
                armedLabelId={null}
                onArm={() => undefined}
              />
              <ArtifactMarker
                units={[
                  { id: "u1", speaker: "Caller", text: "I don't know why I called." },
                  { id: "u2", speaker: "Volunteer", text: "What's been happening?" },
                ]}
                labels={artifactSampleLabels}
                marks={[{ unitId: "u1", labelId: "l1" }]}
                readOnly
              />
            </div>
            <ImagePicker
              title="Profile image"
              hint="PNG or JPG files only, square (max 2 MB)"
              buttonLabel="Upload"
              removeLabel="Remove image"
              shape="circle"
              onFile={() => undefined}
              onRemove={() => undefined}
            />
            <div
              className="h-24 w-64 overflow-y-auto border border-ds-line p-ds-2 ds-type-body-compact text-ds-ink"
              aria-label="Infinite scroll sample"
              role="region"
              tabIndex={0}
            >
              <InfiniteScroll
                onInfiniteScroll={() => setScrollCount(n => Math.min(n + 6, 40))}
                isLoading={false}
                hasMore={scrollCount < 40}
              >
                {Array.from({ length: scrollCount }, (_, i) => (
                  <p key={i}>Row {i + 1}: scroll down and more rows load</p>
                ))}
              </InfiniteScroll>
            </div>
            <Table
              caption="People"
              rows={people}
              rowKey={p => p.id}
              columns={[
                { key: "n", header: "Name", render: p => p.name },
                { key: "r", header: "Role", render: p => p.role },
              ]}
            />
            <TableFrame aria-label="People, composable parts" dense>
              <TableHead>
                <TableRow header>
                  <TableHeader sort="asc" onSort={() => undefined}>
                    Name
                  </TableHeader>
                  <TableHeader align="right" width="shrink">
                    Role
                  </TableHeader>
                </TableRow>
              </TableHead>
              <TableBody>
                {people.map(p => (
                  <TableRow key={p.id} selected={p.id === people[0]?.id}>
                    <TableCell>{p.name}</TableCell>
                    <TableCell align="right" muted width="shrink">
                      {p.role}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </TableFrame>
            <DataTable<{ name: string; status: string; minutes: number }>
              caption="Calls, sortable and filterable"
              showSelectedFilters
              data={[
                { name: "Asha Rao", status: "done", minutes: 12 },
                { name: "Ravi Kumar", status: "open", minutes: 45 },
              ]}
              columns={[
                {
                  key: "name",
                  header: "Name",
                  sortable: true,
                  filterable: true,
                  filterType: "text",
                },
                {
                  key: "status",
                  header: "Status",
                  filterable: true,
                  filterType: "multiselect",
                  filterOptions: [
                    { label: "Done", value: "done" },
                    { label: "Open", value: "open" },
                  ],
                },
                {
                  key: "minutes",
                  header: "Minutes",
                  sortable: true,
                  filterable: true,
                  filterType: "number",
                  tooltip: "Practice time in minutes",
                },
              ]}
              onLoadMore={() => undefined}
            />
            <Pagination page={page} pageCount={5} onPageChange={setPage} />
            <div className="grid gap-ds-3 md:grid-cols-3">
              <StatTile label="Chats this week" value="1,204" delta="+12%" tone="good" />
              <StatTile label="Avg. rating" value="4.6" />
              <StatTile label="Escalations" value="3" delta="+1" tone="bad" />
            </div>
            <BarChart
              title="Chats per day"
              data={[
                { label: "Mon", value: 8 },
                { label: "Tue", value: 12 },
                { label: "Wed", value: 5 },
              ]}
            />
          </Section>

          <Section id="charts" title="Charts">
            <p className="ds-type-body m-0 max-w-prose text-ds-ink-2">
              Every chart takes the same rows (x, y and an optional series), names itself with a
              title, and carries a table of its numbers for screen readers. Series use the eight
              chart colours, or a meaning colour (accent, success, warning, danger, muted).
            </p>
            <div className="grid gap-ds-6 md:grid-cols-2">
              <LineChart
                title="Line: chats and escalations"
                data={LINE_DATA}
                series={CHART_SERIES}
                height={240}
              />
              <AreaChart
                title="Area, stacked"
                data={LINE_DATA}
                series={CHART_SERIES}
                stacked
                height={240}
              />
              <ColumnChart
                title="Columns, grouped"
                data={COLUMN_DATA}
                series={CHART_SERIES}
                height={240}
              />
              <ColumnChart
                title="Columns, stacked"
                data={COLUMN_DATA}
                series={CHART_SERIES}
                mode="stacked"
                height={240}
              />
              <ColumnChart
                title="Bars, horizontal"
                data={trend("Chats", [8, 12, 5, 14, 11])}
                horizontal
                height={240}
              />
              <ComboChart
                title="Combo: chats as bars, escalations as a line"
                data={COLUMN_DATA}
                series={{
                  Chats: { tone: 1, kind: "bar" },
                  Escalations: { tone: "danger", kind: "line" },
                }}
                height={240}
              />
              <ScatterChart
                title="Scatter: sessions against score"
                data={SCATTER_DATA}
                xTitle="Sessions completed"
                yTitle="Average score"
                height={240}
              />
              <DonutChart
                title="Donut: chats by outcome"
                data={[
                  { label: "Resolved", value: 62, tone: "success" },
                  { label: "Escalated", value: 9, tone: "danger" },
                  { label: "Abandoned", value: 14, tone: "muted" },
                ]}
                centerLabel="chats"
              />
            </div>
          </Section>

          <Section id="search-results" title="Search field and result card">
            <SearchField
              placeholder="Need guidance? Search here.."
              suggestions={["Violence safety plan", "Suicide assessment", "Survivors of abuse"]}
              onSearch={() => undefined}
            />
            <ExpandableCard
              title="Safety planning with a caller at risk"
              description={
                "Start by asking about immediate safety, then agree one next step the caller can take today.\nPlan the follow-up call before ending this one, and note who else can help.\nCheck the plan is realistic for the next 24 hours."
              }
              category="guidelines"
              tags={["crisis", "risk assessment"]}
              expanded={cardOpen}
              onExpandedChange={setCardOpen}
            />
          </Section>

          <Section id="navigation" title="Navigation and layout">
            <TabNav
              label="Page sections as links"
              activeId="home"
              items={[
                { id: "home", label: "Home", href: "#home" },
                {
                  id: "needs",
                  label: "Needs you",
                  href: "#needs",
                  badge: <Tag tone="danger">3</Tag>,
                },
              ]}
              endItems={[{ id: "settings", label: "Settings", href: "#settings" }]}
            />
            <Tabs
              label="Example tabs"
              items={[
                {
                  value: "a",
                  label: "Overview",
                  content: "Underline tabs split a page into sections.",
                },
                { value: "b", label: "Activity", content: "The line glides to the active tab." },
              ]}
            />
            <Tabs
              label="Segmented"
              variant="segmented"
              items={[
                {
                  value: "a",
                  label: "Week",
                  content: "Segmented tabs switch a view of the same data.",
                },
                { value: "b", label: "Month", content: "Month view." },
              ]}
            />
            <TabStrip
              label="Tabs whose panels live elsewhere"
              idPrefix="ds-strip"
              value={strip}
              onValueChange={setStrip}
              items={[
                { value: "a", label: "Overview", "aria-controls": "ds-strip-panel" },
                {
                  value: "b",
                  label: "Activity",
                  "aria-controls": "ds-strip-panel",
                  badge: <Tag>3</Tag>,
                },
                { value: "c", label: "Archived", disabled: true },
              ]}
            />
            <div id="ds-strip-panel" role="tabpanel" aria-labelledby={`ds-strip-${strip}`}>
              <p className="ds-type-body-compact text-ds-muted">Panel for the {strip} tab.</p>
            </div>
            <TabStrip
              label="Pill tabs, small"
              variant="pill"
              size="sm"
              value={pill}
              onValueChange={setPill}
              items={[
                { value: "a", label: "All" },
                { value: "b", label: "Mine" },
              ]}
            />
            <div className="relative h-32 max-w-sm overflow-hidden rounded-ds-card border border-ds-line">
              <Scrim aria-label="Dismiss the layer behind a sheet" onClick={() => undefined} />
              <div className="relative m-ds-4 w-40 rounded-ds-card border border-ds-line bg-ds-surface p-ds-3 ds-type-caption">
                A scrim sits behind this surface and dismisses on click.
              </div>
            </div>
            <div className="h-48 max-w-sm rounded-ds-card border border-ds-line p-ds-3">
              <Tabs
                label="Side panel tabs"
                fill
                items={[
                  { value: "a", label: "Notes", content: "The strip fills its panel and scrolls." },
                  { value: "b", label: "Files", content: "Fill makes the panel scroll by itself." },
                ]}
              />
            </div>
            <div className="max-w-sm">
              {[
                { id: "a", title: "Asha Rao", detail: "Trainer, last seen today" },
                { id: "b", title: "Ravi Menon", detail: "Supervisor, last seen last week" },
              ].map(r => (
                <RowButton key={r.id} selected={row === r.id} onClick={() => setRow(r.id)}>
                  <span className="flex flex-col">
                    <span className="ds-type-label">{r.title}</span>
                    <span className="ds-type-caption text-ds-muted">{r.detail}</span>
                  </span>
                </RowButton>
              ))}
            </div>
            <div className="flex gap-ds-2">
              {[
                "var(--ds-danger)",
                "var(--ds-warning)",
                "var(--ds-success)",
                "var(--ds-accent)",
              ].map(c => (
                <Swatch
                  key={c}
                  color={c}
                  aria-label={c.replace("var(--ds-", "").replace(")", "")}
                  selected={swatch === c}
                  onClick={() => setSwatch(c)}
                />
              ))}
            </div>
            <Accordion
              items={[
                {
                  value: "a",
                  title: "What is the design system?",
                  content: "One library every screen draws from.",
                },
              ]}
            />
            <FilterBar>
              <Field label="Search">
                <Input placeholder="Search bots" />
              </Field>
            </FilterBar>
          </Section>

          <Section id="choice-cards" title="Choice cards and small controls">
            <div className="flex flex-col gap-ds-2">
              {["a", "b"].map(id => (
                <OptionCard key={id} selected={option === id} onClick={() => setOption(id)}>
                  <span className="font-medium">Option {id.toUpperCase()}</span>
                  <span />
                  <span className="ds-type-body-compact col-start-1 text-ds-muted">
                    A choice with a description line.
                  </span>
                </OptionCard>
              ))}
              <OptionCard emphasis>
                <span className="font-medium">Recommended option</span>
              </OptionCard>
            </div>
            <div role="radiogroup" aria-label="Style" className="flex gap-ds-3">
              {["a", "b"].map(id => (
                <RadioCard
                  key={id}
                  name="ds-style"
                  value={id}
                  checked={radioCard === id}
                  onChange={setRadioCard}
                >
                  <span className="block h-16 w-full bg-ds-sunken" />
                  <span className="ds-type-caption px-ds-2 py-ds-1">Style {id.toUpperCase()}</span>
                </RadioCard>
              ))}
            </div>
            <div className="flex w-40">
              <PickTile selected aria-label="Picked image">
                <span className="block aspect-video w-full bg-ds-sunken" />
              </PickTile>
            </div>
            <PagerDots
              aria-label="Pager"
              items={["One", "Two", "Three"].map(l => ({ key: l, label: l }))}
              current={pagerAt}
              onSelect={setPagerAt}
              dwellMs={6000}
              onElapsed={() => setPagerAt(i => (i + 1) % 3)}
            />
            <div className="flex items-center gap-ds-4">
              <StretchedButton>Row link</StretchedButton>
              <StepButton direction="up" aria-label="Up" />
              <StepButton direction="down" aria-label="Down" />
              <div className="h-12 w-32">
                <SwipeAction>Mark read</SwipeAction>
              </div>
              <div className="flex w-24 border border-ds-line">
                <BarButton active>Queue</BarButton>
                <BarButton>More</BarButton>
              </div>
              <div className="bg-ds-immersive-bg p-ds-6">
                <OrbButton aria-label="Record" />
              </div>
            </div>
          </Section>

          <Section id="call-controls" title="Call controls">
            <CallRoom
              title="Call controls"
              controls={
                <>
                  <CallControlButton icon={<Mic aria-hidden />} label="Mute" />
                  <CallControlButton icon={<Mic aria-hidden />} label="Coach" tone="active" />
                  <CallControlButton icon={<X aria-hidden />} label="End call" tone="danger" />
                </>
              }
            >
              Stage
            </CallRoom>
          </Section>

          <Section id="lab-call" title="Roleplay call screen">
            <CallScreen lab={labSample} selfName="Asha Rao" />
          </Section>

          <Section id="tag-list" title="Tag list">
            <TagList
              aria-label="Trigger warnings"
              items={["Self-harm", "Violence", "Grief", "Abuse"].map(n => ({ id: n, name: n }))}
              maxVisible={2}
            />
            <TagList
              size="md"
              aria-label="All tags"
              items={["Self-harm", "Violence", "Grief"].map(n => ({ id: n, name: n }))}
              maxVisible={20}
            />
          </Section>

          <Section id="landing-page" title="Landing page (editable)">
            <LandingDemo />
          </Section>

          <Section id="assistant" title="Assistant screens">
            <Question
              eyebrow="Step 2 of 5"
              title="What is your bot called?"
              subtitle="You can change it later."
            >
              <AssistantLine>I'll read your site first, then suggest a name.</AssistantLine>
              <OptionList
                label="Tone"
                options={[
                  { id: "warm", label: "Warm and friendly", hint: "Good for most owners" },
                  { id: "brisk", label: "Brisk and to the point" },
                ]}
                onChoose={() => undefined}
              />
              <div className="flex flex-wrap gap-ds-2">
                <ToggleChip selected>Mornings</ToggleChip>
                <ToggleChip>Evenings</ToggleChip>
                <ToggleChip outline>Weekends</ToggleChip>
              </div>
              <PrimaryAction enterHint="press Enter ↵">Continue</PrimaryAction>
              <ListNav
                label="Setup sections"
                current="about"
                onSelect={() => undefined}
                items={[
                  { id: "about", label: "About", mark: <Tag tone="warning">Needs you</Tag> },
                  { id: "knowledge", label: "Knowledge" },
                  { id: "exact", label: "Exact answers", indent: true },
                ]}
              />
              <InlineMessage tone="info" onClose={() => undefined} closeLabel="Dismiss">
                A message you can dismiss.
              </InlineMessage>
            </Question>
          </Section>

          <Section id="looks" title="Looks and brand override">
            <p className="ds-type-body-compact text-ds-muted">
              One system, several looks. Put <code>data-look="good-bots"</code> on a screen's root
              and every library component draws in the Good Bots look (ivory, clay, Newsreader). A
              visitor page in its owner's colours puts <code>data-brand</code> on its root and sets{" "}
              <code>--brand-accent</code> and <code>--brand-on-accent</code> inline.
            </p>
            <div className="grid gap-ds-4 md:grid-cols-3">
              {[
                { label: "Default look", attrs: {} },
                { label: "Good Bots look", attrs: { "data-look": "good-bots" } },
                {
                  label: "Owner's brand",
                  attrs: {
                    "data-brand": "",
                    style: {
                      "--brand-accent": "var(--ds-chart-5)",
                      "--brand-on-accent": "var(--ds-on-accent)",
                    },
                  },
                },
              ].map(({ label, attrs }) => (
                <div
                  key={label}
                  {...(attrs as object)}
                  className="flex flex-col gap-ds-3 border border-ds-line bg-ds-paper p-ds-4 text-ds-ink"
                  data-testid={`look-sample-${label.split(" ")[0].toLowerCase()}`}
                >
                  <h3 className="ds-type-h4">{label}</h3>
                  <Field label="Name">
                    <Input defaultValue="Asha" />
                  </Field>
                  <div className="flex gap-ds-2">
                    <Button>Save</Button>
                    <Button variant="secondary">Cancel</Button>
                  </div>
                  <InlineMessage tone="success">Saved.</InlineMessage>
                </div>
              ))}
            </div>
          </Section>

          <Section id="feedback" title="Feedback and loading">
            <Banner tone="warning">Planned maintenance tonight at 22:00.</Banner>
            <InlineMessage tone="danger" title="Couldn't save">
              Check the highlighted fields and try again.
            </InlineMessage>
            <InlineMessage tone="success">Saved.</InlineMessage>
            <Row>
              <ToastDemo />
              <BugReportDemo />
              <Button variant="secondary" onClick={() => setOpen(true)}>
                Open dialog
              </Button>
              <Tooltip label="A short explanation on hover or focus">
                <Button variant="ghost">Hover me</Button>
              </Tooltip>
              <Tooltip
                label={
                  <ul className="m-0 list-disc pl-ds-4">
                    <li>A few points, as markup</li>
                    <li>Still hover or focus only</li>
                  </ul>
                }
              >
                <Button variant="ghost">Hover for a list</Button>
              </Tooltip>
              <p className="ds-type-body text-ds-ink">
                Read the <Link href="#">full guide</Link>, or the{" "}
                <Link href="https://example.com" target="_blank" newTabLabel="opens in a new tab">
                  reference
                </Link>
                .
              </p>
              <Popover trigger={<Button variant="secondary">Open a popover</Button>}>
                <p className="m-0 ds-type-caption">Small forms and pickers open here, on click.</p>
              </Popover>
              <Menu
                trigger={<Button variant="secondary">Actions</Button>}
                items={[
                  { id: "e", label: "Edit", onSelect: () => undefined },
                  { id: "d", label: "Delete", danger: true, onSelect: () => undefined },
                ]}
              />
            </Row>
            <Row>
              <Button variant="secondary" onClick={() => setFullOpen(true)}>
                Open full screen
              </Button>
            </Row>
            <FullScreenOverlay
              open={fullOpen}
              onOpenChange={setFullOpen}
              title="Full-screen example"
            >
              <div className="flex h-full flex-col items-center justify-center gap-ds-4">
                <p className="ds-type-body">Content draws its own controls; Escape also closes.</p>
                <Button onClick={() => setFullOpen(false)}>Done</Button>
              </div>
            </FullScreenOverlay>
            <Dialog
              open={open}
              onOpenChange={setOpen}
              title="Delete this bot?"
              description="This cannot be undone. On a phone its close button is a 44px target."
              footer={
                <Button variant="danger" onClick={() => setOpen(false)}>
                  Delete
                </Button>
              }
            >
              Learners lose access immediately.
            </Dialog>
            <Progress value={64} label="Import" />
            <StepList
              steps={["Reading the answers", "Checking the tone", "Going live"]}
              current={1}
            />
            <StepTick size="lg" />
            <Skeleton lines={3} />
            <Spinner label="Saving" showLabel />
            <EmptyState
              title="No bots yet"
              description="Create your first bot to see it here."
              action={<Button>Create a bot</Button>}
            />
          </Section>

          <Section id="content" title="Chat, reading and media">
            <ChatThread label="Example conversation">
              <ChatMessage role="user">How do I start a session?</ChatMessage>
              <ChatMessage
                role="assistant"
                citations={[{ id: "1", label: "Getting started", href: "#" }]}
              >
                Open the learner view and choose a scenario.
              </ChatMessage>
            </ChatThread>
            <Prose>
              <h3>Reading column</h3>
              <p>
                Long text keeps a comfortable line length. Inline code uses mono:{" "}
                <code>bot_7f3a</code>.
              </p>
            </Prose>
            <Callout title="Tip">Callouts carry an accent edge.</Callout>
            <CodeBlock label="Example">{"npm run start:admin"}</CodeBlock>
            <div className="grid gap-ds-3 md:grid-cols-3">
              <MediaCard title="Active listening" description="Scenario · 12 min" alt="" />
            </div>
            <CallRoom
              title="Live session"
              status={<LiveBadge />}
              controls={<Button variant="secondary">Mute</Button>}
            >
              <Avatar name="Asha Rao" size="lg" />
            </CallRoom>
          </Section>
        </TooltipProvider>
      </ToastProvider>
    </div>
  );
};

export default DesignSystemTab;
