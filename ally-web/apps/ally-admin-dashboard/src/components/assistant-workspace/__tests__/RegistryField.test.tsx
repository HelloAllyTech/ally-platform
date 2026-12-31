import React from "react";

import userEvent from "@testing-library/user-event";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { AssistantConfigField } from "@types";

import { RegistryField, type SaveOutcome } from "../RegistryField";

vi.mock("@assets", () => ({ TooltipIcon: () => <svg /> }));

const tone = (value: string, version: string): AssistantConfigField => ({
  name: "tone",
  label: "Tone",
  group: "personality",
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

const saved = (version: string): SaveOutcome => ({ status: "saved", version, value: null });

describe("RegistryField (book plan P6)", () => {
  it("saves when you leave the field, with the version it started from", async () => {
    const save = vi.fn(async () => saved("v2"));
    render(<RegistryField field={tone("warm", "v1")} disabledReason={null} save={save} />);
    const box = screen.getByLabelText("Tone");
    fireEvent.change(box, { target: { value: "formal" } });
    fireEvent.blur(box);
    await waitFor(() => expect(save).toHaveBeenCalledWith("formal", "v1", false));
    expect(await screen.findByText("Saved")).toBeTruthy();
  });

  it("shows a setting whose hint lists its values as a dropdown, never a native select, and saves the pick", async () => {
    const save = vi.fn(async () => saved("v2"));
    const field = { ...tone("friendly", "v1"), hint: "warm | professional | friendly | formal" };
    const { container } = render(<RegistryField field={field} disabledReason={null} save={save} />);
    expect(container.querySelector("select")).toBeNull();

    await userEvent.click(screen.getByRole("combobox", { name: "Tone" }));
    expect((await screen.findAllByRole("option")).map(o => o.textContent)).toEqual([
      "warm",
      "professional",
      "friendly",
      "formal",
    ]);
    await userEvent.click(screen.getByRole("option", { name: "formal" }));
    await waitFor(() => expect(save).toHaveBeenCalledWith("formal", "v1", false));
  });

  it("keeps an older saved value that is not in the list visible until one is picked", () => {
    const field = {
      ...tone("warm and plain", "v1"),
      hint: "warm | professional | friendly | formal",
    };
    render(<RegistryField field={field} disabledReason={null} save={vi.fn()} />);
    expect(screen.getByRole("combobox", { name: "Tone" })).toHaveTextContent("warm and plain");
  });

  it("takes a copilot change at once when you are not typing, and says so", () => {
    const { rerender } = render(
      <RegistryField field={tone("warm", "v1")} disabledReason={null} save={vi.fn()} />,
    );
    rerender(<RegistryField field={tone("plain", "v2")} disabledReason={null} save={vi.fn()} />);
    expect((screen.getByLabelText("Tone") as HTMLInputElement).value).toBe("plain");
    expect(screen.getByText("Changed just now")).toBeTruthy();
  });

  it("never overwrites your typing: holds the change with Use and Dismiss (story C9)", async () => {
    const save = vi.fn(async () => saved("v3"));
    const { rerender } = render(
      <RegistryField field={tone("warm", "v1")} disabledReason={null} save={save} />,
    );
    const box = screen.getByLabelText("Tone") as HTMLInputElement;
    fireEvent.change(box, { target: { value: "half typed" } });
    rerender(<RegistryField field={tone("plain", "v2")} disabledReason={null} save={save} />);
    expect(box.value).toBe("half typed");
    expect(screen.getByText("plain")).toBeTruthy();

    // Dismiss: my text stays and my save goes on top of the newer version.
    fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(screen.getByText(/Your text will replace that change/)).toBeTruthy();
    fireEvent.blur(box);
    await waitFor(() => expect(save).toHaveBeenCalledWith("half typed", "v2", false));
  });

  it("Use takes the held value instead of mine", () => {
    const { rerender } = render(
      <RegistryField field={tone("warm", "v1")} disabledReason={null} save={vi.fn()} />,
    );
    const box = screen.getByLabelText("Tone") as HTMLInputElement;
    fireEvent.change(box, { target: { value: "mine" } });
    rerender(<RegistryField field={tone("plain", "v2")} disabledReason={null} save={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Use" }));
    expect(box.value).toBe("plain");
  });

  it("holds the server's value when a save was stale", async () => {
    const save = vi.fn(
      async (): Promise<SaveOutcome> => ({ status: "stale", value: "theirs", version: "v9" }),
    );
    render(<RegistryField field={tone("warm", "v1")} disabledReason={null} save={save} />);
    const box = screen.getByLabelText("Tone") as HTMLInputElement;
    fireEvent.change(box, { target: { value: "mine" } });
    fireEvent.blur(box);
    expect(await screen.findByText("theirs")).toBeTruthy();
    expect(box.value).toBe("mine");
  });

  it("asks first when the server says so, and resends confirmed", async () => {
    const save = vi
      .fn<(...a: unknown[]) => Promise<SaveOutcome>>()
      .mockResolvedValueOnce({ status: "confirm" })
      .mockResolvedValueOnce(saved("v2"));
    render(
      <RegistryField
        field={{ ...tone("", "v1"), name: "disclaimer", label: "Start notice", confirm: true }}
        disabledReason={null}
        save={save}
      />,
    );
    const box = screen.getByLabelText("Start notice");
    fireEvent.change(box, { target: { value: "Not a crisis line." } });
    fireEvent.blur(box);
    fireEvent.click(await screen.findByRole("button", { name: "Confirm" }));
    await waitFor(() => expect(save).toHaveBeenLastCalledWith("Not a crisis line.", "v1", true));
  });

  it("is read-only with its reason when locked", () => {
    render(
      <RegistryField
        field={tone("warm", "v1")}
        disabledReason="An Author has locked the cost settings."
        save={vi.fn()}
      />,
    );
    expect((screen.getByLabelText("Tone") as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByText("An Author has locked the cost settings.")).toBeTruthy();
  });
});
