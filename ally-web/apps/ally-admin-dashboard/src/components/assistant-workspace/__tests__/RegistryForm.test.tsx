import React from "react";

import { render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { AssistantConfigField, AssistantConfigSnapshot } from "@types";

import { formGroups, leverGroupOf, toLeverGroup } from "../formGroups";
import { RegistryForm, outcomeOfError } from "../RegistryForm";

const snap = vi.hoisted(() => ({ data: null as unknown }));

vi.mock("@assets", () => ({ TooltipIcon: () => <svg /> }));
vi.mock("@api", () => ({
  useGetAssistantConfigQuery: () => ({ data: snap.data, isLoading: false, refetch: vi.fn() }),
  useSaveAssistantConfigFieldMutation: () => [vi.fn()],
  useSetAssistantCostLockMutation: () => [vi.fn(), { isLoading: false }],
  useCheckSessionScriptMutation: () => [vi.fn()],
  useSignOffSessionMutation: () => [vi.fn(), { isLoading: false }],
  useGetOutboundSettingsQuery: () => ({ data: undefined }),
  // TE1: Ally's switch is off (the rules, prompt and check routes are 404).
  useGetAssistantRulesQuery: () => ({ data: undefined, isError: true, error: { status: 404 } }),
  useGetAssistantPromptQuery: () => ({ data: undefined, isError: true, error: { status: 404 } }),
  useGetAssistantPlanQuery: () => ({ data: undefined }),
  useCheckAssistantInstructionMutation: () => [
    () => ({ unwrap: () => Promise.reject({ status: 404 }) }),
  ],
  useSetAssistantRuleOnMutation: () => [vi.fn(), { isLoading: false }],
  useGetUserListsQuery: () => ({ data: [] }),
}));

const field = (
  name: string,
  label: string,
  group: AssistantConfigField["group"],
  leverGroup?: AssistantConfigField["leverGroup"],
): AssistantConfigField => ({
  name,
  label,
  group,
  leverGroup,
  value: "",
  version: `v-${name}`,
  staged: false,
  confirm: false,
  role: "build",
  readOnly: null,
  costRaising: false,
  affectsAnswers: false,
  hint: null,
});

const snapshot = (over: Partial<AssistantConfigSnapshot> = {}): AssistantConfigSnapshot => ({
  chatbotId: "bot",
  live: false,
  costLocked: false,
  isAuthor: true,
  fields: [
    field("name", "Name", "personality", "about"),
    field("purposeNote", "What it is for, in your words", "personality", "answers"),
    field("prechat", "Questions before the chat", "channels", "conversations"),
    field("busyText", "Message when busy", "channels", "channels"),
    field("ownerNotes", "Notes it knows", "knowledge", "knowledge"),
    // An older server: no lever group, so its registry group decides.
    field("timeZone", "Time zone", "settings"),
  ],
  ...over,
});

beforeEach(() => {
  snap.data = snapshot();
});

const headings = () => screen.getAllByRole("heading", { level: 3 }).map(h => h.textContent ?? "");

describe("RegistryForm in the eight groups (Good Bots phase 2)", () => {
  it("shows the groups in catalogue order, each with its question, and leaves out empty ones", () => {
    render(<RegistryForm chatbotId="bot" canEdit knowledge={<p>sources</p>} />);
    // Actions and Safety and privacy have nothing in this bot, so they are left out.
    expect(headings()).toEqual([
      "About the bot",
      "Knowledge",
      "Answers",
      "Conversations",
      "Channels",
      "Running it",
    ]);
    const about = screen.getByRole("region", { name: "About the bot" });
    expect(within(about).getByText("Who is it, and who is it for?")).toBeTruthy();
    expect(within(about).getByLabelText("Name")).toBeTruthy();
    const answers = screen.getByRole("region", { name: "Answers" });
    expect(within(answers).getByLabelText("What it is for, in your words")).toBeTruthy();
    // The jump links follow the same groups.
    const jump = screen.getByRole("navigation", { name: "Form sections" });
    expect(
      within(jump)
        .getAllByRole("link")
        .map(a => a.getAttribute("href")),
    ).toEqual([
      "#ws-section-about",
      "#ws-section-knowledge",
      "#ws-section-answers",
      "#ws-section-conversations",
      "#ws-section-channels",
      "#ws-section-running",
    ]);
  });

  it("puts the knowledge slot in Knowledge and the Author's cost lock in Running it", () => {
    render(<RegistryForm chatbotId="bot" canEdit knowledge={<p>sources</p>} />);
    const knowledge = screen.getByRole("region", { name: "Knowledge" });
    expect(within(knowledge).getByTestId("workspace-knowledge-slot").textContent).toBe("sources");
    const running = screen.getByRole("region", { name: "Running it" });
    expect(within(running).getByText("Only Authors change cost settings")).toBeTruthy();
    expect(within(running).getByLabelText("Time zone")).toBeTruthy();
  });

  it("keeps a group whose only content is the caller's own", () => {
    snap.data = snapshot({ fields: [field("name", "Name", "personality", "about")] });
    render(<RegistryForm chatbotId="bot" canEdit knowledge={<p>sources</p>} />);
    expect(headings()).toEqual(["About the bot", "Knowledge", "Running it"]);
  });

  it("uses the server's names and questions", () => {
    snap.data = snapshot({
      groups: [{ id: "about", label: "The bot", question: "Who is it?" }],
    });
    render(<RegistryForm chatbotId="bot" canEdit />);
    expect(headings()).toEqual(["The bot"]);
    expect(screen.getByText("Who is it?")).toBeTruthy();
  });

  it("shows one group under an older name, without its question (the centre's head asks it)", () => {
    render(<RegistryForm chatbotId="bot" canEdit groups={["settings"]} />);
    expect(headings()).toEqual(["Running it"]);
    expect(screen.queryByText("Who runs it, what does it cost, and is it working?")).toBeNull();
    expect(screen.queryByRole("navigation")).toBeNull();
  });

  it("says so when the group asked for has nothing to show", () => {
    render(<RegistryForm chatbotId="bot" canEdit={false} groups={["actions"]} />);
    expect(screen.getByText("Nothing to set here yet.")).toBeTruthy();
  });
});

describe("formGroups", () => {
  it("maps today's group names and the older ones", () => {
    expect(toLeverGroup("answers")).toBe("answers");
    expect(toLeverGroup("personality")).toBe("about");
    expect(toLeverGroup("skills")).toBe("answers");
    expect(toLeverGroup("safety")).toBe("safety_privacy");
    expect(toLeverGroup("nowhere")).toBeNull();
    expect(leverGroupOf(field("x", "X", "safety"))).toBe("safety_privacy");
    expect(leverGroupOf(field("x", "X", "safety", "answers"))).toBe("answers");
  });

  it("filters by field, and by fields left out", () => {
    const s = snapshot();
    expect(formGroups(s, { fields: ["busyText"] }).map(g => g.info.id)).toEqual(["channels"]);
    expect(
      formGroups(s, { groups: ["knowledge"], omit: ["ownerNotes"] }).map(g => g.info.id),
    ).toEqual([]);
    expect(
      formGroups(s, { groups: ["knowledge"], omit: ["ownerNotes"] }, { knowledge: true }).map(
        g => g.fields.length,
      ),
    ).toEqual([0]);
  });

  it("leaves out a field only Ally changes (FIX-14DEC 6)", () => {
    const s = snapshot();
    const owned = s.fields.find(f => f.name === "ownerNotes")!;
    const allyOnly = { ...owned, name: "knowledgeSource", allyOnly: true };
    const groups = formGroups({ ...s, fields: [...s.fields, allyOnly] }, { groups: ["knowledge"] });
    const names = groups.flatMap(g => g.fields.map(f => f.name));
    expect(names).toContain("ownerNotes");
    expect(names).not.toContain("knowledgeSource");
  });
});

describe("RegistryForm: Good Bots phase 5 pieces", () => {
  const followUps: AssistantConfigField = {
    ...field("followUps", "Follow-ups", "channels", "channels"),
    form: [{ key: "on", label: "Check in after a session", kind: "toggle" }],
    value: {
      on: true,
      checkIns: [{ id: "next_day", after: "session", delayHours: 24, text: { en: "Hi there." } }],
      nightMode: true,
    },
  };
  const session = (value: unknown): AssistantConfigField => ({
    ...field("session", "Guided session", "answering", "conversations"),
    value,
  });
  const script = {
    version: 1,
    key: "s",
    title: "S",
    language: "en",
    steps: [
      { id: "welcome", kind: "say", text: "Hi" },
      { id: "help", kind: "safety", text: "Call us" },
    ],
  };

  it("shows the follow-ups preview beside the follow-ups setting", () => {
    snap.data = snapshot({ fields: [followUps] });
    render(<RegistryForm chatbotId="bot" canEdit />);
    const box = screen.getByTestId("ws-field-followUps").parentElement as HTMLElement;
    expect(box.className).toBe("ally-ws__beside");
    expect(within(box).getByTestId("follow-ups-preview").textContent).toContain("Hi there.");
  });

  it("offers practice steps in the session editor only when the server says they're available", () => {
    snap.data = snapshot({ fields: [session(script)] });
    const { unmount } = render(<RegistryForm chatbotId="bot" canEdit />);
    expect(screen.queryByText(/Practise a conversation/)).toBeNull();
    unmount();
    snap.data = snapshot({ fields: [session(script)], practiceSteps: true });
    render(<RegistryForm chatbotId="bot" canEdit />);
    expect(screen.getByText("+ Practise a conversation (role-play)")).toBeTruthy();
  });

  it("shows why a save was refused when a practice character fails, or can't get, the safety check", () => {
    expect(
      outcomeOfError({
        status: 422,
        data: {
          errorCode: "safety_conflict",
          message: "The character brief asks for something unsafe.",
        },
      }),
    ).toEqual({ status: "refused", message: "The character brief asks for something unsafe." });
    expect(
      outcomeOfError({
        status: 503,
        data: { errorCode: "check_unavailable", message: "Couldn't check this right now." },
      }),
    ).toEqual({ status: "refused", message: "Couldn't check this right now." });
    expect(outcomeOfError({ status: 503, data: { message: "Down" } })).toEqual({
      status: "failed",
    });
  });
});
