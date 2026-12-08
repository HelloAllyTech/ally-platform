import React from "react";

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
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
  { save = vi.fn(), isOwner = true, disabledReason = null as string | null } = {},
) =>
  render(
    <SessionEditor
      chatbotId="b1"
      field={field("session", value)}
      disabledReason={disabledReason}
      save={save}
      isOwner={isOwner}
    />,
  );

describe("SessionEditor (SS1 S11)", () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    h.check.mockReset().mockResolvedValue({ problems: [] });
    h.signOff.mockReset();
  });
  afterEach(() => {
    vi.useRealTimers();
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

  it("shows a review, and never offers one to someone who isn't an owner", () => {
    editor({ ...SCRIPT, signedOff: { by: "Asha", at: "2026-12-08T10:00:00Z" } });
    expect(screen.getByText(/Reviewed by Asha/)).toBeTruthy();
    expect(screen.queryByText(S.signOff)).toBeNull();
    editor(SCRIPT, { isOwner: false });
    expect(screen.queryByText(S.signOff)).toBeNull();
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
    expect((screen.getByLabelText("Getting help") as HTMLInputElement).checked).toBe(false);
  });
});
