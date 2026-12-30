import React from "react";

import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// `@constants` first: the admin app's barrel does module-load-time work.
import "@constants";
import type { AssistantConfigField } from "@types";

const h = vi.hoisted(() => ({
  check: vi.fn(),
  signOff: vi.fn(),
  documents: { current: [] as unknown[] },
}));

vi.mock("@assets", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  TooltipIcon: () => <svg />,
}));
vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useCheckSessionScriptMutation: () => [(args: unknown) => ({ unwrap: () => h.check(args) })],
  useSignOffSessionMutation: () => [
    (args: unknown) => ({ unwrap: () => h.signOff(args) }),
    { isLoading: false },
  ],
  useGetChatbotDocumentsQuery: () => ({ data: h.documents.current }),
}));

// eslint-disable-next-line import/first
import type { SaveOutcome } from "../RegistryField";
// eslint-disable-next-line import/first
import { AlwaysReadPicker } from "../session/AlwaysReadPicker";
// eslint-disable-next-line import/first
import { SESSION_COPY as S } from "../session/copy";
// eslint-disable-next-line import/first
import { CHECK_DELAY_MS, SessionEditor } from "../session/SessionEditor";

/** A copy string with its {n} (or every named value) filled in. */
const fill = (text: string, values: number | Record<string, string | number>) =>
  text.replace(/\{(\w+)\}/g, (_m, key: string) =>
    String(typeof values === "number" ? values : (values[key] ?? "")),
  );

const SCRIPT = {
  version: 1,
  key: "small_steps",
  title: "Small steps",
  language: "en",
  steps: [
    { id: "welcome", kind: "say", text: "Welcome." },
    { id: "feel", kind: "ask", text: "How do you feel?", choices: ["Low", "Okay"] },
    { id: "help", kind: "safety", text: "Call the helpline." },
  ],
};

const field = (name: string, value: unknown, version = "v1"): AssistantConfigField => ({
  name,
  label: name === "session" ? "Guided session" : "Documents read on every answer",
  group: name === "session" ? "answering" : "knowledge",
  value,
  version,
  staged: false,
  confirm: false,
  role: "build",
  readOnly: null,
  costRaising: false,
  affectsAnswers: true,
  hint: null,
});

const editor = (
  value: unknown,
  {
    save = vi.fn(),
    isOwner = true,
    disabledReason = null as string | null,
    practice = false,
    orgName = undefined as string | undefined,
  } = {},
) =>
  render(
    <SessionEditor
      chatbotId="b1"
      field={field("session", value)}
      disabledReason={disabledReason}
      save={save}
      isOwner={isOwner}
      practice={practice}
      orgName={orgName}
    />,
  );

describe("SessionEditor (SS1 S11)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    h.check.mockReset().mockResolvedValue({ problems: [] });
    h.signOff.mockReset();
    window.sessionStorage.clear();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("brings back an unsaved edit after leaving the editor, and saves it on the old version (S-163)", async () => {
    const save = vi.fn(
      async (): Promise<SaveOutcome> => ({
        status: "saved",
        version: "v3",
        value: { ...SCRIPT, title: "Smaller steps" },
      }),
    );
    const first = editor(SCRIPT);
    fireEvent.change(screen.getByDisplayValue("Small steps"), {
      target: { value: "Smaller steps" },
    });
    // Leaving (History from the ⋯ menu, another section) unmounts the editor; the edit used to go.
    first.unmount();

    editor(SCRIPT, { save });
    expect(screen.getByDisplayValue("Smaller steps")).toBeTruthy();
    expect(screen.getByText(S.restored)).toBeTruthy();
    await act(async () => {
      vi.advanceTimersByTime(CHECK_DELAY_MS);
    });
    fireEvent.click(screen.getByText(S.save));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    expect((save.mock.calls[0] as unknown as [unknown, string])[1]).toBe("v1");
    // Saved, nothing is kept: the next visit shows what was saved.
    await waitFor(() => expect(window.sessionStorage.length).toBe(0));
  });

  it("keeps nothing once the edit is undone", () => {
    editor(SCRIPT);
    fireEvent.change(screen.getByDisplayValue("Small steps"), {
      target: { value: "Smaller steps" },
    });
    expect(window.sessionStorage.length).toBe(1);
    fireEvent.click(screen.getByText(S.discard));
    expect(window.sessionStorage.length).toBe(0);
  });

  // FX15 N10: "This is a short session from {name}" in the preview, with nothing saying what it is.
  it("says what {name} becomes under a step that uses it, and the preview shows the name", () => {
    editor(
      {
        ...SCRIPT,
        steps: [
          { ...SCRIPT.steps[0], text: "This is a short session from {name}." },
          ...SCRIPT.steps.slice(1),
        ],
      },
      { orgName: "Saathi Trust" },
    );
    expect(
      screen.getByText("{name} becomes “Saathi Trust” when it is sent, and follows a rename."),
    ).toBeTruthy();
    expect(screen.getByText("This is a short session from Saathi Trust.")).toBeTruthy();
  });

  it("offers to start a session when there is none, and not to someone who can't edit", () => {
    editor(null);
    fireEvent.click(screen.getByText(S.start));
    expect(screen.getByTestId("session-step-0")).toBeTruthy();
    expect(screen.getByTestId("session-step-2")).toBeTruthy();
    const { container } = editor(null, { disabledReason: "View only" });
    expect(container.textContent).toContain("View only");
    expect(screen.queryAllByText(S.start)).toHaveLength(0);
  });

  it("shows each step with its own options, and what a person sees", () => {
    editor(SCRIPT);
    expect((screen.getByDisplayValue("How do you feel?") as HTMLTextAreaElement).value).toBe(
      "How do you feel?",
    );
    expect((screen.getByLabelText(S.choices) as HTMLTextAreaElement).value).toBe("Low\nOkay");
    const preview = screen.getByLabelText(S.preview);
    expect(preview.textContent).toContain("Welcome.");
    expect(preview.textContent).toContain("Low");
  });

  it("checks a change with the server once typing pauses, and lists its problems by step", async () => {
    h.check.mockResolvedValue({
      problems: [{ path: "steps[1].text", message: "Write what the step says." }],
    });
    editor(SCRIPT);
    fireEvent.change(screen.getByDisplayValue("How do you feel?"), { target: { value: "" } });
    expect(h.check).not.toHaveBeenCalled();
    await act(async () => {
      vi.advanceTimersByTime(CHECK_DELAY_MS);
    });
    await waitFor(() => expect(h.check).toHaveBeenCalledTimes(1));
    const sent = h.check.mock.calls[0][0] as { chatbotId: string; session: typeof SCRIPT };
    expect(sent.chatbotId).toBe("b1");
    expect(sent.session.steps[1].text).toBe("");
    expect(await screen.findByTestId("session-problems")).toBeTruthy();
    expect(screen.getByText("Step 2: Write what the step says.")).toBeTruthy();
    expect((screen.getByText(S.save).closest("button") as HTMLButtonElement).disabled).toBe(true);
  });

  it("saves the draft with the version it started from, without any sign-off", async () => {
    const save = vi.fn(
      async (): Promise<SaveOutcome> => ({
        status: "saved",
        version: "v2",
        value: { ...SCRIPT, title: "Smaller steps" },
      }),
    );
    editor({ ...SCRIPT, signedOff: { by: "Asha", at: "2026-12-08" } }, { save });
    fireEvent.change(screen.getByDisplayValue("Small steps"), {
      target: { value: "Smaller steps" },
    });
    await act(async () => {
      vi.advanceTimersByTime(CHECK_DELAY_MS);
    });
    fireEvent.click(screen.getByText(S.save));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    const [value, version] = save.mock.calls[0] as unknown as [Record<string, unknown>, string];
    expect(version).toBe("v1");
    expect(value.title).toBe("Smaller steps");
    expect("signedOff" in value).toBe(false);
    expect(await screen.findByText(S.saved)).toBeTruthy();
  });

  it("lets an owner mark the saved session reviewed, and shows who did", async () => {
    h.signOff.mockResolvedValue({
      version: "v2",
      after: { ...SCRIPT, signedOff: { by: "Asha", at: "2026-12-08T10:00:00Z" } },
    });
    editor(SCRIPT);
    expect(screen.getByText(S.notSignedOff)).toBeTruthy();
    fireEvent.click(screen.getByText(S.signOff));
    await waitFor(() => expect(h.signOff).toHaveBeenCalledWith({ chatbotId: "b1", version: "v1" }));
  });

  // RX1 D1: the Hindi and Hinglish versions Ally drafted wait for a reader's check.
  it("says when the Hindi and Hinglish versions need a reader's check, and keeps them on save", async () => {
    const translation = (review: string) => ({
      review,
      basedOn: "abc",
      steps: SCRIPT.steps.map(s => ({ id: s.id, text: `${s.text} (hi)` })),
    });
    const save = vi.fn(
      async (): Promise<SaveOutcome> => ({ status: "saved", version: "v2", value: SCRIPT }),
    );
    editor(
      {
        ...SCRIPT,
        translations: { hi: translation("needs_reader"), "hi-Latn": translation("reviewed") },
      },
      { save },
    );
    expect(screen.getByTestId("session-translations").textContent).toContain(
      S.translations.needsReader,
    );
    fireEvent.change(screen.getByDisplayValue("Small steps"), {
      target: { value: "Smaller steps" },
    });
    await act(async () => {
      vi.advanceTimersByTime(CHECK_DELAY_MS);
    });
    fireEvent.click(screen.getByText(S.save));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    const [value] = save.mock.calls[0] as unknown as [Record<string, unknown>];
    expect(value.translations).toBeTruthy();

    editor({
      ...SCRIPT,
      translations: { hi: translation("reviewed"), "hi-Latn": translation("reviewed") },
    });
    expect(screen.getAllByTestId("session-translations").at(-1)?.textContent).toContain(
      S.translations.reviewed,
    );
  });

  it("says nothing about other languages for a script without them", () => {
    editor(SCRIPT);
    expect(screen.queryByTestId("session-translations")).toBeNull();
  });

  it("shows a review, and never offers one to someone who isn't an owner", () => {
    editor({ ...SCRIPT, signedOff: { by: "Asha", at: "2026-12-08T10:00:00Z" } });
    expect(screen.getByText(/Reviewed by Asha/)).toBeTruthy();
    expect(screen.queryByText(S.signOff)).toBeNull();
    editor(SCRIPT, { isOwner: false });
    expect(screen.queryByText(S.signOff)).toBeNull();
  });
});

const P = S.practice;

/** Opens a library dropdown: jsdom has no pointer events, so Radix opens it on a plain click. */
const openSelect = (trigger: HTMLElement) =>
  act(async () => {
    fireEvent.click(trigger);
  });
const ADD_PRACTICE = `+ ${S.kinds.practice}`;

/** A session with a practice step, as stored. */
const PRACTICE_SCRIPT = {
  ...SCRIPT,
  steps: [
    SCRIPT.steps[0],
    {
      id: "say_no",
      kind: "practice",
      text: "Your manager asks you to stay late again. You want to say no, kindly.",
      character: {
        name: "Ravi, your manager",
        brief: "Busy and a little pushy.",
        snags: ["The deadline moved up."],
      },
      difficulty: "hard",
      turns: 5,
    },
    SCRIPT.steps[2],
  ],
};

describe("SessionEditor: practice steps (Good Bots phase 5)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    h.check.mockReset().mockResolvedValue({ problems: [] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("never offers a practice step while practice steps are off", async () => {
    vi.useRealTimers();
    editor(SCRIPT);
    expect(screen.queryByText(ADD_PRACTICE)).toBeNull();
    await openSelect(screen.getByRole("combobox", { name: fill(S.kindOf, 1) }));
    expect(screen.getAllByRole("option")).not.toHaveLength(0);
    expect(screen.queryByRole("option", { name: S.kinds.practice })).toBeNull();
  });

  it("adds one, with its character, difficulty, turns and twists, and saves them", async () => {
    vi.useRealTimers();
    const save = vi.fn(
      async (value: unknown): Promise<SaveOutcome> => ({ status: "saved", version: "v2", value }),
    );
    editor(SCRIPT, { practice: true, save });
    fireEvent.click(screen.getByText(ADD_PRACTICE));
    const step = within(screen.getByTestId("session-step-2"));
    fireEvent.change(step.getByLabelText(P.setup), {
      target: { value: "Your friend wants to borrow money again." },
    });
    fireEvent.change(step.getByLabelText(P.name), { target: { value: "Meera, your friend" } });
    fireEvent.change(step.getByLabelText(P.brief), {
      target: { value: "Kind, but keeps asking." },
    });
    fireEvent.change(step.getByLabelText(P.snags), {
      target: { value: "She says it's urgent.\n\n" },
    });
    await openSelect(step.getByRole("combobox", { name: P.turns }));
    fireEvent.click(screen.getByRole("option", { name: fill(P.turnsOption, 6) }));
    await waitFor(() => expect(h.check).toHaveBeenCalled(), { timeout: CHECK_DELAY_MS * 4 });
    fireEvent.click(screen.getByText(S.save));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    const [value] = save.mock.calls[0] as unknown as [{ steps: Record<string, unknown>[] }];
    expect(value.steps.map(s => s.kind)).toEqual(["say", "ask", "practice", "safety"]);
    expect(value.steps[2]).toEqual({
      id: "practice",
      kind: "practice",
      text: "Your friend wants to borrow money again.",
      character: {
        name: "Meera, your friend",
        brief: "Kind, but keeps asking.",
        snags: ["She says it's urgent."],
      },
      difficulty: "realistic",
      turns: 6,
    });
  });

  it("shows the server's problems on the part they name", async () => {
    h.check.mockResolvedValue({
      problems: [
        {
          path: "steps[1].character.brief",
          message: "Describe the character in up to 600 characters.",
        },
      ],
    });
    editor(PRACTICE_SCRIPT, { practice: true });
    const step = within(screen.getByTestId("session-step-1"));
    fireEvent.change(step.getByLabelText(P.brief), { target: { value: "" } });
    await act(async () => {
      vi.advanceTimersByTime(CHECK_DELAY_MS);
    });
    expect(await step.findByText("Describe the character in up to 600 characters.")).toBeTruthy();
    expect(step.getByLabelText(P.brief).getAttribute("aria-invalid")).toBe("true");
    expect(step.getByLabelText(P.name).getAttribute("aria-invalid")).toBeNull();
  });

  it("shows what a person meets: a labelled role-play, with whom, how long, and the feedback", () => {
    editor(PRACTICE_SCRIPT, { practice: true });
    const preview = within(screen.getByTestId("practice-preview"));
    expect(preview.getByText(P.preview.label)).toBeTruthy();
    expect(
      preview.getByText(
        fill(P.preview.summary, {
          turns: 5,
          name: "Ravi, your manager",
          difficulty: P.difficulties.hard,
        }),
      ),
    ).toBeTruthy();
    expect(preview.getByText(P.preview.tryAgain)).toBeTruthy();
    expect(preview.getByText(P.preview.continue)).toBeTruthy();
  });

  it("keeps a stored practice step readable but locked while practice steps are off, and lets it go", () => {
    editor(PRACTICE_SCRIPT);
    const step = within(screen.getByTestId("session-step-1"));
    expect(step.getByText(P.off)).toBeTruthy();
    expect((step.getByLabelText(P.name) as HTMLInputElement).value).toBe("Ravi, your manager");
    expect((step.getByLabelText(P.name) as HTMLInputElement).disabled).toBe(true);
    expect((step.getByLabelText(P.brief) as HTMLTextAreaElement).disabled).toBe(true);
    expect((step.getByLabelText(P.setup) as HTMLTextAreaElement).disabled).toBe(true);
    fireEvent.click(step.getByText(fill(S.remove, 2)));
    expect(screen.queryByText(P.off)).toBeNull();
    expect(screen.getAllByTestId(/^session-step-/)).toHaveLength(2);
  });
});

describe("AlwaysReadPicker (SS1 S11)", () => {
  beforeEach(() => {
    h.documents.current = [
      { id: "d1", title: "About this session", archived: false },
      { id: "d2", title: "Getting help", archived: false },
      { id: "d3", title: "Our programmes", archived: false },
      { id: "d4", title: "Fees", archived: false },
      { id: "d5", title: "Old leaflet", archived: true },
    ];
  });

  it("ticks documents by title and saves the list, up to 3", async () => {
    const save = vi.fn(
      async (value: unknown): Promise<SaveOutcome> => ({ status: "saved", version: "v2", value }),
    );
    render(
      <AlwaysReadPicker
        chatbotId="b1"
        field={field("alwaysRead", ["d1", "d2"])}
        disabledReason={null}
        save={save}
      />,
    );
    expect(screen.queryByText("Old leaflet")).toBeNull();
    fireEvent.click(screen.getByLabelText("Our programmes"));
    await waitFor(() => expect(save).toHaveBeenCalledWith(["d1", "d2", "d3"], "v1"));
    expect((screen.getByLabelText("Fees") as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByText(S.alwaysRead.max)).toBeTruthy();
  });

  it("saves none as empty, and puts the tick back when the save is refused", async () => {
    const save = vi
      .fn()
      .mockResolvedValueOnce({ status: "saved", version: "v2", value: null })
      .mockResolvedValueOnce({ status: "refused", message: "Not that one." });
    render(
      <AlwaysReadPicker
        chatbotId="b1"
        field={field("alwaysRead", ["d1"])}
        disabledReason={null}
        save={save}
      />,
    );
    fireEvent.click(screen.getByLabelText("About this session"));
    await waitFor(() => expect(save).toHaveBeenCalledWith(null, "v1"));
    fireEvent.click(screen.getByLabelText("Getting help"));
    expect(await screen.findByText("Not that one.")).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: "Getting help" })).not.toBeChecked();
  });
});
