import React from "react";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { AssistantConfigField } from "@types";

import { LeverField } from "../LeverField";
import type { SaveOutcome } from "../RegistryField";

vi.mock("@assets", () => ({ TooltipIcon: () => <svg /> }));

const base = {
  version: "v1",
  staged: false,
  confirm: false,
  role: "build" as const,
  readOnly: null,
  costRaising: false,
  affectsAnswers: true,
  hint: null,
};

const whoCanChat = (value: unknown, version = "v1"): AssistantConfigField => ({
  ...base,
  name: "accessMode",
  label: "Who can chat",
  group: "channels",
  value,
  version,
  confirm: true,
  form: [
    {
      key: "whatsapp",
      label: "On WhatsApp",
      kind: "choice",
      choices: [
        { value: "anyone", label: "Anyone" },
        { value: "recognised", label: "People Ally recognises" },
        { value: "listed", label: "Only people on its list" },
      ],
    },
    {
      key: "chatPage",
      label: "On the chat page",
      kind: "choice",
      choices: [
        { value: "public", label: "Anyone with the link" },
        { value: "organisation", label: "People in the organisations on its list" },
        { value: "invite", label: "Only invited emails" },
      ],
    },
  ],
});

const reaching = (value: unknown, version = "v1"): AssistantConfigField => ({
  ...base,
  name: "handover",
  label: "Reaching a person",
  group: "channels",
  value,
  version,
  form: [
    { key: "phone", label: "Phone", kind: "text" },
    { key: "replyWithin", label: "The team usually replies within", kind: "text" },
    {
      key: "handBackAfterMinutes",
      label: "Back after (minutes)",
      kind: "number",
      min: 5,
      max: 720,
    },
  ],
});

const reading = (value: string, readOnly: string | null = null): AssistantConfigField => ({
  ...base,
  name: "retrieval",
  label: "How much it reads",
  group: "answering",
  value,
  readOnly,
  form: [
    {
      key: null,
      label: "How much it reads",
      kind: "choice",
      choices: [
        { value: "focused", label: "Focused" },
        { value: "balanced", label: "Balanced" },
        { value: "thorough", label: "Thorough" },
      ],
    },
  ],
});

const saved = (version: string, value: unknown): SaveOutcome => ({
  status: "saved",
  version,
  value,
});

describe("LeverField (Good Bots phase 1)", () => {
  it("shows each part with v2 controls, never a native select", () => {
    const { container } = render(
      <LeverField
        field={whoCanChat({ whatsapp: "listed", chatPage: "invite" })}
        disabledReason={null}
        save={vi.fn()}
      />,
    );
    expect(container.querySelector("select")).toBeNull();
    expect(screen.getByRole("group", { name: "Who can chat" })).toBeTruthy();
    expect(screen.getByRole("radio", { name: "Only people on its list" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Only invited emails" })).toBeChecked();
  });

  it("saves only the part that changed", async () => {
    const save = vi.fn(async () => saved("v2", { whatsapp: "listed", chatPage: "public" }));
    render(
      <LeverField
        field={whoCanChat({ whatsapp: "listed", chatPage: "invite" })}
        disabledReason={null}
        save={save}
      />,
    );
    fireEvent.click(screen.getByRole("radio", { name: "Anyone with the link" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith({ chatPage: "public" }, "v1", false));
    expect(await screen.findByText("Saved")).toBeTruthy();
  });

  it("asks first when the server says so, and saves the same part on Confirm", async () => {
    const save = vi
      .fn<(value: unknown, version: string, confirmed?: boolean) => Promise<SaveOutcome>>()
      .mockResolvedValueOnce({ status: "confirm" })
      .mockResolvedValueOnce(saved("v2", { whatsapp: "anyone", chatPage: "invite" }));
    render(
      <LeverField
        field={whoCanChat({ whatsapp: "listed", chatPage: "invite" })}
        disabledReason={null}
        save={save}
      />,
    );
    fireEvent.click(screen.getByRole("radio", { name: "Anyone" }));
    fireEvent.click(await screen.findByRole("button", { name: "Confirm" }));
    await waitFor(() => expect(save).toHaveBeenLastCalledWith({ whatsapp: "anyone" }, "v1", true));
  });

  it("saves a text part when you leave it, and a number as a number", async () => {
    const value = { phone: "", replyWithin: "a few hours", handBackAfterMinutes: 30 };
    const save = vi.fn(async (part: unknown) => saved("v2", { ...value, ...(part as object) }));
    render(<LeverField field={reaching(value)} disabledReason={null} save={save} />);
    const phone = screen.getByLabelText("Phone");
    fireEvent.change(phone, { target: { value: "+91 98765 43210" } });
    fireEvent.blur(phone);
    await waitFor(() =>
      expect(save).toHaveBeenCalledWith({ phone: "+91 98765 43210" }, "v1", false),
    );

    const minutes = screen.getByLabelText("Back after (minutes)");
    fireEvent.change(minutes, { target: { value: "60" } });
    fireEvent.blur(minutes);
    await waitFor(() =>
      expect(save).toHaveBeenLastCalledWith({ handBackAfterMinutes: 60 }, "v2", false),
    );
  });

  it("saves the part again over a newer version when another part changed meanwhile", async () => {
    const save = vi
      .fn<(value: unknown, version: string, confirmed?: boolean) => Promise<SaveOutcome>>()
      .mockResolvedValueOnce({ status: "stale", value: {}, version: "v2" })
      .mockResolvedValueOnce(
        saved("v3", { phone: "1", replyWithin: "an hour", handBackAfterMinutes: 30 }),
      );
    render(
      <LeverField
        field={reaching({ phone: "", replyWithin: "a few hours", handBackAfterMinutes: 30 })}
        disabledReason={null}
        save={save}
      />,
    );
    const reply = screen.getByLabelText("The team usually replies within");
    fireEvent.change(reply, { target: { value: "an hour" } });
    fireEvent.blur(reply);
    await waitFor(() =>
      expect(save).toHaveBeenLastCalledWith({ replyWithin: "an hour" }, "v2", false),
    );
  });

  it("keeps the part being typed in when a newer value arrives, and takes the rest", () => {
    const { rerender } = render(
      <LeverField
        field={reaching({ phone: "", replyWithin: "a few hours", handBackAfterMinutes: 30 })}
        disabledReason={null}
        save={vi.fn()}
      />,
    );
    fireEvent.change(screen.getByLabelText("Phone"), { target: { value: "+91 9" } });
    rerender(
      <LeverField
        field={reaching({ phone: "", replyWithin: "an hour", handBackAfterMinutes: 30 }, "v2")}
        disabledReason={null}
        save={vi.fn()}
      />,
    );
    expect((screen.getByLabelText("Phone") as HTMLInputElement).value).toBe("+91 9");
    expect(
      (screen.getByLabelText("The team usually replies within") as HTMLInputElement).value,
    ).toBe("an hour");
  });

  it("shows Ally's own reading level as Custom, read-only, and never offers it", () => {
    render(
      <LeverField
        field={reading("custom", "Set by Ally.")}
        disabledReason="Set by Ally."
        save={vi.fn()}
      />,
    );
    expect(screen.getByText("Custom")).toBeTruthy();
    expect(screen.getByText("Set by Ally.")).toBeTruthy();
    expect(screen.queryByRole("radio", { name: "Custom" })).toBeNull();
    for (const label of ["Focused", "Balanced", "Thorough"]) {
      const radio = screen.getByRole("radio", { name: label });
      expect(radio).not.toBeChecked();
      expect(radio).toBeDisabled();
    }
  });

  it("saves a single-value lever as the value itself", async () => {
    const save = vi.fn(async () => saved("v2", "thorough"));
    render(<LeverField field={reading("balanced")} disabledReason={null} save={save} />);
    fireEvent.click(screen.getByRole("radio", { name: "Thorough" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith("thorough", "v1", false));
  });
});

/** Good Bots phase 2: the success measure, suggested while nothing is set. */
const measure = (value: string | null): AssistantConfigField => ({
  ...base,
  name: "successMeasure",
  label: "Success measure",
  group: "settings",
  value,
  hint: "answered | booked, or null for the suggestion (booked)",
  suggested: value === null ? { value: "booked", why: "It can add entries to a list." } : null,
  form: [
    {
      key: null,
      label: "Success measure",
      kind: "choice",
      choices: [
        { value: "answered", label: "Answered" },
        { value: "booked", label: "Booked" },
      ],
    },
  ],
});

describe("LeverField: a suggested value (Good Bots phase 2)", () => {
  it("shows the suggestion picked, says it is suggested and why, and Keep this sets it", async () => {
    const save = vi.fn(async () => saved("v2", "booked"));
    render(<LeverField field={measure(null)} disabledReason={null} save={save} />);
    expect(screen.getByRole("radio", { name: "Booked" })).toBeChecked();
    expect(screen.getByTestId("ws-suggested-successMeasure").textContent).toContain(
      "Suggested from what it's for. It can add entries to a list.",
    );
    expect(screen.queryByText("Custom")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Keep this" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith("booked", "v1", false));
  });

  it("saves another choice as usual, and says nothing of a suggestion once one is set", async () => {
    const save = vi.fn(async () => saved("v2", "answered"));
    const { unmount } = render(
      <LeverField field={measure(null)} disabledReason={null} save={save} />,
    );
    fireEvent.click(screen.getByRole("radio", { name: "Answered" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith("answered", "v1", false));
    unmount();
    render(<LeverField field={measure("answered")} disabledReason={null} save={save} />);
    expect(screen.queryByTestId("ws-suggested-successMeasure")).toBeNull();
    expect(screen.getByRole("radio", { name: "Answered" })).toBeChecked();
  });

  it("offers no Keep this while the form is locked", () => {
    render(
      <LeverField
        field={measure(null)}
        disabledReason="Only an Author can change this."
        save={vi.fn()}
      />,
    );
    expect(screen.getByTestId("ws-suggested-successMeasure")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Keep this" })).toBeNull();
  });
});

/** TE1 UI audit (W7): the lever's small heading is dropped when a part already says it. */
describe("LeverField: no heading that repeats a field's label", () => {
  const named = (form: AssistantConfigField["form"]): AssistantConfigField => ({
    ...base,
    name: "name",
    label: "Name",
    group: "about",
    value: { name: "Sunrise" },
    form,
  });

  it("drops the small heading when a part carries the same label", () => {
    render(
      <LeverField
        field={named([
          { key: "name", label: "Name", kind: "text" },
          { key: "nameInChat", label: "Name it uses in chat", kind: "text" },
        ])}
        disabledReason={null}
        save={vi.fn()}
      />,
    );
    expect(document.querySelector(".ally-ws__field-head .ds-type-label")).toBeNull();
    // The group is still named, and each part keeps its own label.
    expect(screen.getByRole("group", { name: "Name" })).toBeTruthy();
    expect(screen.getByLabelText("Name it uses in chat")).toBeTruthy();
  });

  it("drops it for a lever of one part", () => {
    render(
      <LeverField
        field={named([{ key: "introduction", label: "Greeting", kind: "long" }])}
        disabledReason={null}
        save={vi.fn()}
      />,
    );
    expect(document.querySelector(".ally-ws__field-head .ds-type-label")).toBeNull();
  });

  it("keeps it over parts with labels of their own", () => {
    render(<LeverField field={whoCanChat({})} disabledReason={null} save={vi.fn()} />);
    expect(document.querySelector(".ally-ws__field-head .ds-type-label")?.textContent).toBe(
      "Who can chat",
    );
  });
});
