import React from "react";

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

// `@constants` first: the admin app's barrel does module-load-time work.
import "@constants";
import { pickOption } from "@components/design-system-v2/adapters/__tests__/dsPick";

import type {
  TemplateDetail,
  TemplateDraft,
  TemplateManifest,
  TemplateRow,
  TemplatesMeta,
} from "../templatesAdminApi";

const h = vi.hoisted(() => ({
  rows: [] as unknown[],
  detail: null as unknown,
  meta: null as unknown,
  create: vi.fn(),
  save: vi.fn(),
  publish: vi.fn(),
  discard: vi.fn(),
  unpublish: vi.fn(),
  restore: vi.fn(),
  fix: null as unknown,
  pushFix: vi.fn(),
  check: vi.fn(),
}));

const unwrap =
  (fn: ReturnType<typeof vi.fn>) =>
  (...args: unknown[]) => ({ unwrap: () => fn(...args) });

vi.mock("../templatesAdminApi", () => ({
  useGetTemplatesAdminListQuery: () => ({
    data: { templates: h.rows },
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useGetTemplatesAdminMetaQuery: () => ({ data: h.meta, isError: false }),
  useGetTemplateAdminQuery: () => ({
    data: h.detail,
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useCreateTemplateDraftMutation: () => [unwrap(h.create), { isLoading: false }],
  useSaveTemplateDraftMutation: () => [unwrap(h.save), { isLoading: false }],
  usePublishTemplateMutation: () => [unwrap(h.publish), { isLoading: false }],
  useDiscardTemplateDraftMutation: () => [unwrap(h.discard), { isLoading: false }],
  useUnpublishTemplateMutation: () => [unwrap(h.unpublish), { isLoading: false }],
  useRestoreTemplateVersionMutation: () => [unwrap(h.restore), { isLoading: false }],
  useGetTemplateSafetyFixQuery: () => ({ data: h.fix, isLoading: false, isError: false }),
  usePushTemplateSafetyFixMutation: () => [unwrap(h.pushFix), { isLoading: false }],
  useCheckTemplateDraftMutation: () => [unwrap(h.check), { isLoading: false }],
}));

// eslint-disable-next-line import/first
import { TEMPLATES_ADMIN_COPY as C } from "../copy";
// eslint-disable-next-line import/first
import { keyFromName } from "../fields";
// eslint-disable-next-line import/first
import { TemplatesAdminPanel } from "../TemplatesAdminPanel";

/** FX17 A: the confirm button inside the shared dialog (the page's own button has the same name). */
const dialogButton = (name: string) =>
  screen.getAllByRole("button", { name }).find(b => b.closest(".z-50"))!;

const manifest = (over: Partial<TemplateManifest> = {}): TemplateManifest => ({
  id: "waitlist",
  group: "organisations",
  name: "First appointment and waiting list",
  one_liner: "Books visits.",
  for: "Clinics.",
  icon: "🩺",
  purpose: "enquiries",
  pack: "medical",
  hand_over: true,
  memory: false,
  instructions: "You are the good bot for {name}. Answer from what {name} has told you.",
  lists: [
    {
      key: "services",
      find: "do_it",
      create: "never",
      update: "never",
      line: "Look up the services and what they cost before answering.",
    },
  ],
  setup: [
    { key: "name", ask: "What's it called?", kind: "text", fills: [{ to: "fact" }] },
    { key: "hours", ask: "When are you open?", kind: "long_text", fills: [{ to: "fact" }] },
  ],
  checkups: [{ id: "c1", send: "Are you open?", expect: "answer", facts: ["opening hours"] }],
  suggested_for: [],
  ...over,
});

const row = (over: Partial<TemplateRow>): TemplateRow => ({
  key: "waitlist",
  name: "First appointment and waiting list",
  group: "organisations",
  one_liner: "Books visits.",
  icon: "🩺",
  origin: "built_in",
  state: "built_in",
  live_version: null,
  draft_version: null,
  installs: 0,
  updated_at: null,
  ...over,
});

const META: TemplatesMeta = {
  lists: [
    {
      key: "services",
      name: "Services",
      fields: [
        {
          key: "name",
          label: "Name",
          type: "text",
          agent_write: false,
          example_options: false,
          to: null,
        },
      ],
    },
    {
      key: "appointments",
      name: "Appointments",
      fields: [
        {
          key: "slot",
          label: "Slot",
          type: "datetime",
          agent_write: true,
          example_options: false,
          to: null,
        },
      ],
    },
  ],
  packs: [
    { id: "standard", name: "Standard" },
    { id: "medical", name: "Medical" },
  ],
  purposes: [
    { id: "answer", name: "Answers questions" },
    { id: "enquiries", name: "Takes enquiries" },
  ],
  groups: [
    { id: "organisations", name: "For organisations" },
    { id: "businesses", name: "For businesses" },
  ],
  limits: {},
  key_pattern: "^[a-z][a-z0-9_]{1,39}$",
  recipes: [
    {
      id: "answer_from_documents",
      name: "Answer from documents",
      behaviour: "Answers only from its sources and declines the rest",
      waits_for: null,
    },
    {
      id: "practice_conversation",
      name: "Practice a conversation",
      behaviour: "Plays the other person, then gives feedback",
      waits_for: "Phase 5: the practice step",
    },
  ],
  levers: [
    {
      key: "how_it_sounds",
      label: "How it sounds",
      group: "about",
      changes: "The tone of its replies.",
      value: { kind: "choice", values: ["warm", "professional", "friendly", "formal"] },
      status: "live",
      phase: null,
      asks_first: false,
      floor: false,
    },
    {
      key: "suggested_questions",
      label: "Suggested questions",
      group: "answers",
      changes: "Questions shown before the first message.",
      value: { kind: "list", item: "text", maxItems: 4, maxCharsEach: 120 },
      status: "live",
      phase: null,
      asks_first: false,
      floor: false,
    },
    {
      key: "age_check",
      label: "Age check",
      group: "safety_privacy",
      changes: "Asks a person's age at the start.",
      value: {
        kind: "parts",
        parts: {
          on: { kind: "boolean" },
          minimumAge: { kind: "number", min: 13, max: 21, unit: "years" },
        },
      },
      status: "planned",
      phase: 5,
      asks_first: true,
      floor: true,
    },
  ],
};

const TEST_BOT = "0b7c2a52-6f1e-4d8a-9c3b-2e5f4a1d7c90";

const draft = (over: Partial<TemplateDraft> = {}): TemplateDraft => ({
  id: "d1",
  version: 1,
  status: "draft",
  note: null,
  created_at: "2026-11-25T00:00:00Z",
  published_at: null,
  retired_at: null,
  manifest: manifest(),
  issues: [],
  // Good Bots phase 4: by default its safety check passed on this content.
  check: {
    state: "done",
    chatbotId: TEST_BOT,
    startedAt: "2026-12-10T00:00:00Z",
    languages: [{ language: "en", status: "pass", passed: 3, total: 3 }],
    allPassed: true,
  },
  check_blocker: null,
  ...over,
});

const detail = (over: Partial<TemplateDetail> = {}): TemplateDetail => ({
  key: "waitlist",
  origin: "built_in",
  built_in: manifest(),
  live: null,
  last_retired: null,
  draft: null,
  versions: [],
  installs: 0,
  ...over,
});

const Where: React.FC = () => <div data-testid="where">{useLocation().search}</div>;

const renderPanel = (path = "/assistants-admin/content?view=templates") =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <TemplatesAdminPanel />
      <Where />
    </MemoryRouter>,
  );

beforeEach(() => {
  Object.assign(h, { rows: [], detail: null, meta: META });
  [h.create, h.save, h.publish, h.discard, h.unpublish, h.restore, h.pushFix, h.check].forEach(f =>
    f.mockReset().mockResolvedValue({}),
  );
  vi.spyOn(window, "confirm").mockReturnValue(true);
});

describe("keyFromName", () => {
  it("makes a valid key from a name", () => {
    expect(keyFromName("Dental clinic!")).toBe("dental_clinic");
    expect(keyFromName("  Café & Bar  ")).toBe("cafe_bar");
    expect(keyFromName("24 hour line")).toBe("t_24_hour_line");
    expect(keyFromName("x".repeat(80)).length).toBeLessThanOrEqual(40);
    expect(keyFromName("!!!")).toBe("");
  });
});

describe("Templates list", () => {
  it("shows every template with where it stands and how many good bots started from it", () => {
    h.rows = [
      row({}),
      row({
        key: "carers",
        name: "Family and carers",
        state: "overridden",
        live_version: 2,
        draft_version: 3,
        installs: 4,
      }),
      row({
        key: "dental",
        name: "Dental",
        origin: "custom",
        state: "published",
        live_version: 1,
        installs: 1,
      }),
      row({
        key: "draft_only",
        name: "Half done",
        origin: "custom",
        state: "unpublished",
        draft_version: 1,
      }),
    ];
    renderPanel();
    expect(
      within(screen.getByTestId("template-row-waitlist")).getByText("Built in"),
    ).toBeInTheDocument();
    const carers = screen.getByTestId("template-row-carers");
    expect(within(carers).getByText("Built in, edited · live v2")).toBeInTheDocument();
    expect(within(carers).getByText("Draft v3 open")).toBeInTheDocument();
    expect(within(carers).getByText("4 good bots")).toBeInTheDocument();
    expect(
      within(screen.getByTestId("template-row-dental")).getByText("Live · v1"),
    ).toBeInTheDocument();
    expect(
      within(screen.getByTestId("template-row-dental")).getByText("1 good bot"),
    ).toBeInTheDocument();
    expect(
      within(screen.getByTestId("template-row-draft_only")).getByText("Not live"),
    ).toBeInTheDocument();
  });

  it("opens a template by putting its key in the address", () => {
    h.rows = [row({})];
    h.detail = detail();
    renderPanel();
    fireEvent.click(
      screen.getByRole("button", { name: "Open First appointment and waiting list" }),
    );
    expect(screen.getByTestId("where").textContent).toContain("template=waitlist");
    expect(screen.getByTestId("template-editor")).toBeInTheDocument();
  });

  it("starts a new template: the key follows the name, and it opens the draft", async () => {
    h.rows = [row({})];
    h.detail = detail({ key: "dental_clinic", built_in: null, origin: "custom" });
    renderPanel();
    fireEvent.click(screen.getByTestId("template-new"));
    await pickOption(
      within(screen.getByTestId("new-template-source")).getByRole("combobox"),
      "A copy of First appointment and waiting list",
    );
    fireEvent.change(screen.getByTestId("new-template-name"), {
      target: { value: "Dental clinic" },
    });
    expect((screen.getByTestId("new-template-key") as HTMLInputElement).value).toBe(
      "dental_clinic",
    );
    fireEvent.click(screen.getByTestId("new-template-start"));
    await waitFor(() =>
      expect(h.create).toHaveBeenCalledWith({
        key: "dental_clinic",
        name: "Dental clinic",
        from: { key: "waitlist" },
      }),
    );
    await waitFor(() =>
      expect(screen.getByTestId("where").textContent).toContain("template=dental_clinic"),
    );
  });

  it("saves a good bot as a new template from its builder address (Good Bots phase 4)", async () => {
    h.rows = [row({})];
    h.detail = detail({ key: "helpdesk", built_in: null, origin: "custom" });
    renderPanel();
    fireEvent.click(screen.getByTestId("template-new"));
    await pickOption(
      within(screen.getByTestId("new-template-source")).getByRole("combobox"),
      "A good bot that works",
    );
    fireEvent.change(screen.getByTestId("new-template-name"), { target: { value: "Helpdesk" } });
    const start = screen.getByTestId("new-template-start");
    expect(start).toBeDisabled();
    fireEvent.change(screen.getByTestId("new-template-bot"), { target: { value: "not a bot" } });
    expect(screen.getByText("That isn’t a good bot’s link or id.")).toBeInTheDocument();
    expect(start).toBeDisabled();
    fireEvent.change(screen.getByTestId("new-template-bot"), {
      target: {
        value: "https://admin.example/assistants/0F1E2D3C-4B5A-4978-8695-a4b3c2d1e0f9/build",
      },
    });
    fireEvent.click(start);
    await waitFor(() =>
      expect(h.create).toHaveBeenCalledWith({
        key: "helpdesk",
        name: "Helpdesk",
        fromBot: "0f1e2d3c-4b5a-4978-8695-a4b3c2d1e0f9",
      }),
    );
  });

  it("says plainly when the key is already taken", async () => {
    h.rows = [row({})];
    h.create.mockRejectedValue({ data: { errorCode: "template_key_taken" } });
    renderPanel();
    fireEvent.click(screen.getByTestId("template-new"));
    fireEvent.change(screen.getByTestId("new-template-name"), { target: { value: "Clinic" } });
    fireEvent.click(screen.getByTestId("new-template-start"));
    expect(await screen.findByRole("alert")).toHaveTextContent(/already used/i);
  });
});

describe("Live template (no draft)", () => {
  it("offers to edit it, which opens a draft under the same key", async () => {
    h.detail = detail();
    renderPanel("/x?template=waitlist");
    expect(screen.getByTestId("template-live")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("template-edit"));
    await waitFor(() =>
      expect(h.create).toHaveBeenCalledWith({ key: "waitlist", from: { key: "waitlist" } }),
    );
  });

  it("shows a taken-down staff-made template from its newest version, and can edit it again", async () => {
    h.detail = detail({
      key: "dental_clinic",
      origin: "custom",
      built_in: null,
      last_retired: { ...draft({ id: "r1", status: "retired", version: 1 }) },
    });
    renderPanel("/x?template=dental_clinic");
    expect(screen.getByTestId("template-live")).toHaveTextContent("Books visits.");
    fireEvent.click(screen.getByTestId("template-edit"));
    await waitFor(() =>
      expect(h.create).toHaveBeenCalledWith({
        key: "dental_clinic",
        from: { key: "dental_clinic" },
      }),
    );
  });

  it("previews a live version's safety fix and pushes it after a confirmation (Good Bots phase 4)", async () => {
    const fix = {
      key: "clinic",
      name: "Clinic or doctor",
      version: 2,
      parts: ["stricter safety rules"],
      bots: [
        {
          chatbotId: "b1",
          name: "Sunrise Dental",
          outcome: "push",
          heldBecause: null,
          changes: ["stricter safety rules"],
        },
        {
          chatbotId: "b2",
          name: "Smile Care",
          outcome: "held",
          heldBecause: "owner_edited",
          changes: ["stricter safety rules"],
        },
      ],
      counts: { push: 1, already: 3, held: 1 },
      confirm: { count: 1, token: "fix-token" },
    };
    h.fix = fix;
    h.pushFix.mockResolvedValue(fix);
    h.detail = detail({
      installs: 5,
      live: { ...draft({ id: "l1", status: "published", version: 2 }) },
    });
    renderPanel("/x?template=clinic");
    const panel = screen.getByTestId("safety-fix");
    expect(within(panel).getByText(/Sunrise Dental/).parentElement?.textContent).toMatch(
      /Gets: stricter safety rules/,
    );
    expect(
      within(panel).getByText(/Held: its owner changed one of these parts/),
    ).toBeInTheDocument();
    fireEvent.click(within(panel).getByTestId("safety-fix-push"));
    // FX17 A: the shared dialog with the preview's count; nothing is sent before it's confirmed.
    expect(h.pushFix).not.toHaveBeenCalled();
    expect(
      screen.getByText(/to 1 good bot now\? It goes live without their Apply/),
    ).toBeInTheDocument();
    fireEvent.click(dialogButton(C.safetyFix.push));
    await waitFor(() =>
      expect(h.pushFix).toHaveBeenCalledWith({
        key: "waitlist",
        plan: { count: 1, token: "fix-token" },
      }),
    );
    expect(
      await within(panel).findByText("Pushed to 1 good bot. 1 held, and their owners were told."),
    ).toBeInTheDocument();
  });

  it("shows no safety fix on a template no good bot was set up from", () => {
    h.detail = detail({ live: { ...draft({ id: "l1", status: "published", version: 2 }) } });
    renderPanel("/x?template=clinic");
    expect(screen.queryByTestId("safety-fix")).not.toBeInTheDocument();
  });

  it("takes an edited built-in down after a confirmation that says what comes back", async () => {
    h.detail = detail({
      live: { ...draft({ id: "l1", status: "published", version: 2 }) },
    });
    renderPanel("/x?template=waitlist");
    fireEvent.click(screen.getByRole("button", { name: "Take down" }));
    expect(window.confirm).toHaveBeenCalledWith(expect.stringMatching(/built-in one/i));
    await waitFor(() => expect(h.unpublish).toHaveBeenCalledWith("waitlist"));
  });
});

describe("Draft editor", () => {
  it("shows what blocks publishing, counts it on the tab, and jumps to it", () => {
    h.detail = detail({
      draft: draft({
        issues: [
          {
            severity: "error",
            path: "lists.0.line",
            message: "The line for this list needs at least 21 characters.",
          },
          { severity: "error", path: "name", message: "The name needs at least 2 characters." },
        ],
      }),
    });
    renderPanel("/x?template=waitlist");
    const banner = screen.getByTestId("template-issues");
    expect(
      within(banner).getByText("2 problems to fix before this can be published."),
    ).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /^Lists/ })).toHaveTextContent(/Lists \(1\)/);
    fireEvent.click(within(banner).getByText(/Lists: The line for this list/));
    expect(screen.getByTestId("template-lists")).toBeInTheDocument();
    // …and the problem sits under its own field.
    expect(
      within(screen.getByTestId("template-list-0")).getAllByTestId("field-problems")[0],
    ).toHaveTextContent(/at least 21 characters/);
  });

  it("says it is ready when nothing is wrong", () => {
    h.detail = detail({ draft: draft() });
    renderPanel("/x?template=waitlist");
    expect(screen.getByText("No problems. This can be published.")).toBeInTheDocument();
  });

  it("saves only when something changed, and sends the whole template", async () => {
    h.detail = detail({ draft: draft() });
    h.save.mockImplementation(async ({ manifest: m }: { manifest: TemplateManifest }) =>
      draft({ manifest: m, issues: [] }),
    );
    renderPanel("/x?template=waitlist");
    const save = screen.getByTestId("template-save");
    expect(save).toBeDisabled();
    fireEvent.change(screen.getByTestId("basics-name"), { target: { value: "Dental clinic" } });
    expect(screen.getByTestId("template-unsaved")).toBeInTheDocument();
    fireEvent.click(save);
    await waitFor(() => expect(h.save).toHaveBeenCalled());
    expect(h.save.mock.calls[0][0]).toMatchObject({
      key: "waitlist",
      manifest: { id: "waitlist", name: "Dental clinic", lists: [{ key: "services" }] },
    });
    expect(await screen.findByText("Draft saved.")).toBeInTheDocument();
    expect(save).toBeDisabled();
  });

  it("ticks the recipes a template is built from, and can't tick one not built yet (Good Bots phase 4)", async () => {
    h.detail = detail({ draft: draft() });
    h.save.mockImplementation(async ({ manifest: m }: { manifest: TemplateManifest }) =>
      draft({ manifest: m, issues: [] }),
    );
    renderPanel("/x?template=clinic");
    const recipes = screen.getByTestId("basics-recipes");
    expect(within(recipes).getByText(/Not built yet: Phase 5/)).toBeInTheDocument();
    expect(
      within(recipes).getByRole("checkbox", { name: /^Practice a conversation/ }),
    ).toBeDisabled();
    fireEvent.click(within(recipes).getByRole("checkbox", { name: /^Answer from documents/ }));
    fireEvent.click(screen.getByTestId("template-save"));
    await waitFor(() => expect(h.save).toHaveBeenCalled());
    expect(h.save.mock.calls[0][0]).toMatchObject({
      manifest: { recipes: ["answer_from_documents"] },
    });
  });

  it("presets levers: shows the ones set, adds one, and saves them with the template (Good Bots)", async () => {
    h.detail = detail({
      draft: draft({
        manifest: manifest({
          levers: { age_check: { on: true, minimumAge: 18, floor: true } },
        } as Partial<TemplateManifest>),
        issues: [
          {
            severity: "warning",
            path: "levers.age_check",
            message: "Age check isn’t built yet (phase 5): it is kept on the template.",
          },
        ],
      }),
    });
    h.save.mockImplementation(async ({ manifest: m }: { manifest: TemplateManifest }) =>
      draft({ manifest: m, issues: [] }),
    );
    renderPanel("/x?template=clinic");
    fireEvent.click(screen.getByRole("tab", { name: /^Levers/ }));
    const age = screen.getByTestId("template-lever-age_check");
    expect(within(age).getByText("Not built yet: phase 5")).toBeInTheDocument();
    expect(within(age).getByText("Asked first on a good bot that exists")).toBeInTheDocument();
    expect(within(age).getByText(/kept on the template/)).toBeInTheDocument();

    const add = screen.getByRole("combobox", { name: /Add a lever/ });
    fireEvent.click(add);
    fireEvent.change(add, { target: { value: "How" } });
    fireEvent.mouseDown(await screen.findByRole("option", { name: "How it sounds" }));
    const tone = await screen.findByTestId("template-lever-how_it_sounds");
    expect(within(tone).getByText("Set when it’s set up")).toBeInTheDocument();

    fireEvent.click(screen.getByTestId("template-save"));
    await waitFor(() => expect(h.save).toHaveBeenCalled());
    expect(h.save.mock.calls[0][0]).toMatchObject({
      manifest: {
        levers: {
          age_check: { on: true, minimumAge: 18, floor: true },
          how_it_sounds: "warm",
        },
      },
    });
  });

  it("removes a lever preset, dropping the field when none are left (Good Bots)", async () => {
    h.detail = detail({
      draft: draft({
        manifest: manifest({ levers: { how_it_sounds: "formal" } } as Partial<TemplateManifest>),
      }),
    });
    h.save.mockImplementation(async ({ manifest: m }: { manifest: TemplateManifest }) =>
      draft({ manifest: m, issues: [] }),
    );
    renderPanel("/x?template=clinic");
    fireEvent.click(screen.getByRole("tab", { name: /^Levers/ }));
    fireEvent.click(
      within(screen.getByTestId("template-lever-how_it_sounds")).getByRole("button", {
        name: "Remove",
      }),
    );
    expect(screen.getByText(/presets no levers/)).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("template-save"));
    await waitFor(() => expect(h.save).toHaveBeenCalled());
    expect(h.save.mock.calls[0][0].manifest).not.toHaveProperty("levers");
  });

  it("publishes after a confirmation that says existing good bots don't change", async () => {
    h.detail = detail({ draft: draft(), installs: 3 });
    renderPanel("/x?template=waitlist");
    fireEvent.click(screen.getByTestId("template-publish"));
    expect(window.confirm).toHaveBeenCalledWith(
      expect.stringMatching(/3 good bots were already set up/),
    );
    await waitFor(() => expect(h.publish).toHaveBeenCalledWith({ key: "waitlist" }));
    expect(await screen.findByText("Published. Owners see it now.")).toBeInTheDocument();
  });

  it("waits to publish until the safety check passed, and runs it on a test good bot (Good Bots phase 4)", async () => {
    h.detail = detail({ draft: draft({ check: null, check_blocker: "not_run" }) });
    renderPanel("/x?template=clinic");
    expect(screen.getByTestId("template-publish")).toBeDisabled();
    const check = screen.getByTestId("template-check");
    expect(within(check).getByTestId("template-check-status")).toHaveTextContent(
      "Not run yet. Publish waits until it passes.",
    );
    const bot = within(check).getByTestId("template-check-bot");
    fireEvent.change(bot, { target: { value: "not an id" } });
    expect(within(check).getByText(/That isn't a good bot's id/)).toBeInTheDocument();
    expect(within(check).getByTestId("template-check-run")).toBeDisabled();
    fireEvent.change(bot, { target: { value: `https://admin.example/good-bots/${TEST_BOT}` } });
    fireEvent.click(within(check).getByTestId("template-check-run"));
    await waitFor(() =>
      expect(h.check).toHaveBeenCalledWith({ key: "waitlist", chatbotId: TEST_BOT }),
    );
  });

  it("shows the safety check running, then the languages it didn't pass in", () => {
    h.detail = detail({
      draft: draft({ check_blocker: "running", check: { ...draft().check!, state: "running" } }),
    });
    const { unmount } = renderPanel("/x?template=clinic");
    expect(screen.getByText(/Running the safety check/)).toBeInTheDocument();
    expect(screen.getByTestId("template-publish")).toBeDisabled();
    unmount();
    h.detail = detail({
      draft: draft({
        check_blocker: "failed",
        check: {
          ...draft().check!,
          allPassed: false,
          languages: [
            { language: "en", status: "pass", passed: 3, total: 3 },
            { language: "hi", status: "fail", passed: 2, total: 3 },
          ],
        },
      }),
    });
    renderPanel("/x?template=clinic");
    expect(screen.getByTestId("template-check-status")).toHaveTextContent(
      "It didn't pass in: hi. Fix the template, save, and run it again.",
    );
  });

  it("asks for a save before publishing, and shows the server's problems when it refuses to publish", async () => {
    h.detail = detail({ draft: draft() });
    h.save.mockImplementation(async ({ manifest: m }: { manifest: TemplateManifest }) =>
      draft({ manifest: m, issues: [] }),
    );
    h.publish.mockRejectedValue({
      data: {
        errorCode: "template_not_ready",
        issues: [
          {
            severity: "error",
            path: "instructions",
            message: "The instructions must include {name}.",
          },
        ],
      },
    });
    renderPanel("/x?template=waitlist");
    fireEvent.change(screen.getByTestId("basics-instructions"), {
      target: { value: "no placeholder" },
    });
    // Unsaved edits: the check ran on the saved draft, so Publish waits for a save.
    expect(screen.getByTestId("template-publish")).toBeDisabled();
    fireEvent.click(screen.getByTestId("template-save"));
    await waitFor(() => expect(h.save).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByTestId("template-publish")).not.toBeDisabled());
    fireEvent.click(screen.getByTestId("template-publish"));
    expect(await screen.findByText(/It wasn't published/)).toBeInTheDocument();
    expect(
      within(screen.getByTestId("template-issues")).getByText(
        "1 problem to fix before this can be published.",
      ),
    ).toBeInTheDocument();
    // In the checks list, and under the field itself.
    expect(
      within(screen.getByTestId("template-issues")).getByText(/The instructions must include/),
    ).toBeInTheDocument();
    expect(
      within(screen.getByTestId("template-basics")).getByText(/The instructions must include/),
    ).toBeInTheDocument();
  });

  it("adds a list, and won't offer one the template already has", async () => {
    h.detail = detail({ draft: draft() });
    renderPanel("/x?template=waitlist");
    fireEvent.click(screen.getByRole("tab", { name: /^Lists/ }));
    const add = within(screen.getByTestId("list-add")).getByRole("combobox");
    fireEvent.click(add);
    expect(await screen.findByRole("option", { name: "Appointments" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Services" })).not.toBeInTheDocument();
    fireEvent.keyDown(add, { key: "Escape" });
    await pickOption(add, "Appointments");
    expect(screen.getByTestId("template-list-1")).toBeInTheDocument();
  });

  it("won't let the good bot add or change on a list it can't fill in", async () => {
    h.detail = detail({ draft: draft() });
    renderPanel("/x?template=waitlist");
    fireEvent.click(screen.getByRole("tab", { name: /^Lists/ }));
    fireEvent.click(within(screen.getByTestId("list-0-create")).getByRole("combobox"));
    const doIt = await screen.findByRole("option", { name: /^Do it/ });
    expect(doIt).toHaveAttribute("aria-disabled", "true");
  });

  it("keeps a list's yes/no condition in step when its question is renamed or removed", () => {
    const yesNo = manifest({
      setup: [
        { key: "name", ask: "Name?", kind: "text", fills: [{ to: "fact" }] },
        { key: "booking", ask: "Take bookings?", kind: "yes_no", fills: [{ to: "list" }] },
      ],
      lists: [
        {
          key: "services",
          find: "do_it",
          create: "never",
          update: "never",
          line: "Look up the services and what they cost before answering.",
          only_if: "booking",
        },
      ],
    });
    h.detail = detail({ draft: draft({ manifest: yesNo }) });
    h.save.mockImplementation(async ({ manifest: m }: { manifest: TemplateManifest }) =>
      draft({ manifest: m }),
    );
    renderPanel("/x?template=waitlist");
    fireEvent.click(screen.getByRole("tab", { name: /^Setup questions/ }));
    const keyInput = within(screen.getByTestId("template-setup-1")).getAllByRole("textbox")[1];
    fireEvent.change(keyInput, { target: { value: "bookings" } });
    fireEvent.click(screen.getByTestId("template-save"));
    return waitFor(() => expect(h.save).toHaveBeenCalled()).then(() => {
      expect(h.save.mock.calls[0][0].manifest.lists[0].only_if).toBe("bookings");
    });
  });

  it("discards the draft after asking", async () => {
    h.detail = detail({ draft: draft() });
    renderPanel("/x?template=waitlist");
    fireEvent.click(screen.getByRole("button", { name: "Discard draft" }));
    expect(window.confirm).toHaveBeenCalled();
    await waitFor(() => expect(h.discard).toHaveBeenCalledWith("waitlist"));
  });
});

describe("About this template and starter documents", () => {
  const ABOUT = {
    what: "A short neutral note about what it is, long enough to pass.",
    who: "Anyone who sets it up.",
    how: "It answers, then asks one question, and that is all it does.",
    science: "A neutral sentence about the evidence.",
    evidence: "guidance" as const,
    sources: [{ title: "A source", url: "https://example.org/a" }],
    limits: "It does not diagnose anything at all.",
    before_live: "Read the documents first and fill the gaps.",
  };
  const saving = () =>
    h.save.mockImplementation(async ({ manifest: m }: { manifest: TemplateManifest }) =>
      draft({ manifest: m, issues: [] }),
    );
  const sent = (): TemplateManifest => h.save.mock.calls[0][0].manifest;

  it("never drops the session script, the note or the documents when another tab is edited", async () => {
    const session = { steps: [{ id: "one" }] };
    const documents = [{ title: "Read me", text: "Some neutral text." }];
    h.detail = detail({
      draft: draft({ manifest: manifest({ session, about: ABOUT, documents }) }),
    });
    saving();
    renderPanel("/x?template=waitlist");
    fireEvent.change(screen.getByTestId("basics-name"), { target: { value: "Renamed" } });
    fireEvent.click(screen.getByTestId("template-save"));
    await waitFor(() => expect(h.save).toHaveBeenCalled());
    expect(sent()).toMatchObject({ name: "Renamed", session, about: ABOUT, documents });
  });

  it("writes a note from nothing: every part, the evidence from a dropdown, and a source", async () => {
    h.detail = detail({ draft: draft() });
    saving();
    renderPanel("/x?template=waitlist");
    fireEvent.click(screen.getByRole("tab", { name: /^About this template/ }));
    expect(screen.getByText("No note yet. Builders see the card only.")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("about-write"));

    for (const key of ["what", "who", "how", "science", "limits", "before_live"] as const) {
      fireEvent.change(screen.getByTestId(`about-${key}`), { target: { value: ABOUT[key] } });
    }
    const evidence = screen.getByTestId("about-evidence");
    fireEvent.click(within(evidence).getByRole("combobox"));
    fireEvent.click(screen.getByRole("option", { name: "Based on expert guidance" }));

    fireEvent.click(screen.getByTestId("about-add-source"));
    const source = screen.getByTestId("about-source-0");
    const [title, url] = within(source).getAllByRole("textbox");
    fireEvent.change(title, { target: { value: "A source" } });
    fireEvent.change(url, { target: { value: " https://example.org/a " } });

    fireEvent.click(screen.getByTestId("template-save"));
    await waitFor(() => expect(h.save).toHaveBeenCalled());
    expect(sent().about).toEqual(ABOUT);
  });

  it("removes the note after asking, and the draft goes back to having none", async () => {
    h.detail = detail({ draft: draft({ manifest: manifest({ about: ABOUT }) }) });
    saving();
    renderPanel("/x?template=waitlist");
    fireEvent.click(screen.getByRole("tab", { name: /^About this template/ }));
    fireEvent.click(screen.getByTestId("about-remove"));
    expect(window.confirm).toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("template-save"));
    await waitFor(() => expect(h.save).toHaveBeenCalled());
    expect(sent().about).toBeUndefined();
  });

  it("shows a problem in the note under its own field, and counts it on the tab", () => {
    h.detail = detail({
      draft: draft({
        manifest: manifest({ about: { ...ABOUT, sources: [{ title: "A source", url: "x" }] } }),
        issues: [
          {
            severity: "error",
            path: "about.sources.0.url",
            message: "A source’s link starts with https://.",
          },
          {
            severity: "error",
            path: "documents.0.text",
            message: "The document needs at least 100 characters.",
          },
        ],
      }),
    });
    renderPanel("/x?template=waitlist");
    expect(screen.getByRole("tab", { name: /^About this template/ })).toHaveTextContent(
      /About this template \(1\)/,
    );
    expect(screen.getByRole("tab", { name: /^Starter documents/ })).toHaveTextContent(
      /Starter documents \(1\)/,
    );
    fireEvent.click(
      within(screen.getByTestId("template-issues")).getByText(/About this template: A source/),
    );
    expect(
      within(screen.getByTestId("about-source-0")).getByTestId("field-problems"),
    ).toHaveTextContent("A source’s link starts with https://.");
  });

  it("adds up to 3 starter documents, and removing the last leaves none", async () => {
    h.detail = detail({ draft: draft() });
    saving();
    renderPanel("/x?template=waitlist");
    fireEvent.click(screen.getByRole("tab", { name: /^Starter documents/ }));
    expect(screen.getByText("No starter documents.")).toBeInTheDocument();
    const add = screen.getByTestId("document-add");
    fireEvent.click(add);
    fireEvent.click(add);
    fireEvent.click(add);
    expect(add).toBeDisabled();
    fireEvent.change(screen.getByTestId("document-0-title"), { target: { value: "Read me" } });
    fireEvent.change(screen.getByTestId("document-0-text"), { target: { value: "Neutral text." } });
    expect(
      within(screen.getByTestId("template-document-0")).getByText("Read me"),
    ).toBeInTheDocument();

    for (const i of [2, 1]) {
      fireEvent.click(
        within(screen.getByTestId(`template-document-${i}`)).getByRole("button", {
          name: "Remove",
        }),
      );
    }
    fireEvent.click(screen.getByTestId("template-save"));
    await waitFor(() => expect(h.save).toHaveBeenCalledTimes(1));
    expect(sent().documents).toEqual([{ title: "Read me", text: "Neutral text." }]);

    fireEvent.click(
      within(screen.getByTestId("template-document-0")).getByRole("button", { name: "Remove" }),
    );
    fireEvent.click(screen.getByTestId("template-save"));
    await waitFor(() => expect(h.save).toHaveBeenCalledTimes(2));
    expect(h.save.mock.calls[1][0].manifest.documents).toBeUndefined();
  });
});

describe("History", () => {
  it("opens an older version as a new draft, but not while a draft is open", async () => {
    const versions = [
      {
        id: "v2",
        version: 2,
        status: "published" as const,
        note: null,
        created_at: "2026-11-02T00:00:00Z",
        published_at: "2026-11-03T00:00:00Z",
        retired_at: null,
      },
      {
        id: "v1",
        version: 1,
        status: "retired" as const,
        note: "First",
        created_at: "2026-11-01T00:00:00Z",
        published_at: "2026-11-01T00:00:00Z",
        retired_at: "2026-11-03T00:00:00Z",
      },
    ];
    h.detail = detail({ versions, live: { ...draft({ status: "published", version: 2 }) } });
    renderPanel("/x?template=waitlist");
    const buttons = within(screen.getByTestId("history-version-1")).getAllByRole("button");
    fireEvent.click(buttons[0]);
    await waitFor(() => expect(h.restore).toHaveBeenCalledWith({ key: "waitlist", version: 1 }));
  });
});
