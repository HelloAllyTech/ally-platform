import { useState, type ReactNode } from "react";

import {
  Accordion,
  Avatar,
  Badge,
  BarChart,
  Banner,
  Button,
  CallRoom,
  Callout,
  ChatMessage,
  ChatThread,
  Checkbox,
  CodeBlock,
  Combobox,
  DateField,
  Dialog,
  EmptyState,
  Field,
  FilterBar,
  InlineMessage,
  Input,
  LiveBadge,
  MediaCard,
  Menu,
  PageHeader,
  Pagination,
  Progress,
  Prose,
  RadioGroup,
  Select,
  Skeleton,
  StatTile,
  Streak,
  Switch,
  Table,
  TabNav,
  Tabs,
  Tag,
  Textarea,
  Tooltip,
  TooltipProvider,
  ToastProvider,
  Upload,
  colorTokens,
  useToast,
} from "@ally-ui-mono/design-system";
import { useDesignSystemV2 } from "@hooks/useDesignSystemV2";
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

const people = [
  { id: "1", name: "Asha Rao", role: "Trainer" },
  { id: "2", name: "आशा राव", role: "Supervisor" },
];

export const DesignSystemTab = () => {
  const v2 = useDesignSystemV2();
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [density, setDensity] = useState<"comfortable" | "compact">("comfortable");
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [combo, setCombo] = useState<string>();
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
            description={`The one design system for every Ally web screen. This page is read-only: each example is the live component. To change the system, change the library. The new design system toggle is ${v2 ? "ON" : "OFF"} for your account.`}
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
              <p key={t} className={`ds-type-${t}`}>
                {t}: Source Serif 4 reads well in long text. हिन्दी भी साफ़ दिखती है.
              </p>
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
            <Row>
              <Button size="sm">Small</Button>
              <Button size="md">Medium</Button>
              <Button size="lg">Large</Button>
            </Row>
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
              <Field label="City (searchable, 8 or more options)">
                <Combobox
                  aria-label="City"
                  options={cities}
                  value={combo}
                  onValueChange={setCombo}
                />
              </Field>
              <Field label="Start date">
                <DateField />
              </Field>
              <Checkbox label="Send me a weekly summary" />
              <Switch label="Notifications" />
              <RadioGroup
                label="Plan"
                display="cards"
                options={[
                  { value: "a", label: "Starter", description: "For one team" },
                  { value: "b", label: "Scale", description: "For many teams" },
                ]}
              />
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
            <Table
              caption="People"
              rows={people}
              rowKey={p => p.id}
              columns={[
                { key: "n", header: "Name", render: p => p.name },
                { key: "r", header: "Role", render: p => p.role },
              ]}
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

          <Section id="feedback" title="Feedback and loading">
            <Banner tone="warning">Planned maintenance tonight at 22:00.</Banner>
            <InlineMessage tone="danger" title="Couldn't save">
              Check the highlighted fields and try again.
            </InlineMessage>
            <InlineMessage tone="success">Saved.</InlineMessage>
            <Row>
              <ToastDemo />
              <Button variant="secondary" onClick={() => setOpen(true)}>
                Open dialog
              </Button>
              <Tooltip label="A short explanation on hover or focus">
                <Button variant="ghost">Hover me</Button>
              </Tooltip>
              <Menu
                trigger={<Button variant="secondary">Actions</Button>}
                items={[
                  { id: "e", label: "Edit", onSelect: () => undefined },
                  { id: "d", label: "Delete", danger: true, onSelect: () => undefined },
                ]}
              />
            </Row>
            <Dialog
              open={open}
              onOpenChange={setOpen}
              title="Delete this bot?"
              description="This cannot be undone."
              footer={
                <Button variant="danger" onClick={() => setOpen(false)}>
                  Delete
                </Button>
              }
            >
              Learners lose access immediately.
            </Dialog>
            <Progress value={64} label="Import" />
            <Skeleton lines={3} />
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
