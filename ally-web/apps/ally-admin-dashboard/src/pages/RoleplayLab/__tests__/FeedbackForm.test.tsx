import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@constants";

const mockAdd = vi.fn();

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useAddRoleplayLabFeedbackMutation: () => [mockAdd, { isLoading: false }],
}));

import { FeedbackForm } from "../FeedbackForm";

describe("FeedbackForm", () => {
  beforeEach(() => {
    mockAdd.mockReset();
    mockAdd.mockReturnValue({ unwrap: () => Promise.resolve({ id: "f1" }) });
  });

  it("asks for something before saving", async () => {
    render(<FeedbackForm runRef="LAB-001-R12" />);
    await userEvent.click(screen.getByRole("button", { name: "Save feedback" }));
    // The legacy system's text areas carry their own (empty) live regions, so find the message by its words.
    expect(screen.getByText(/Give a rating/)).toHaveAttribute("role", "alert");
    expect(mockAdd).not.toHaveBeenCalled();
  });

  it("saves, then offers to add more without editing what was saved", async () => {
    render(<FeedbackForm runRef="LAB-001-R12" />);
    await userEvent.type(screen.getByLabelText("What worked"), "Felt real");
    await userEvent.click(screen.getByRole("button", { name: "Save feedback" }));

    expect(mockAdd).toHaveBeenCalledWith({ ref: "LAB-001-R12", whatWorked: "Felt real" });
    expect(await screen.findByRole("status")).toHaveTextContent("LAB-001-R12");

    await userEvent.click(screen.getByRole("button", { name: "Add more feedback" }));
    expect(screen.getByLabelText("What worked")).toHaveValue("");
  });

  it("lets a rating be picked and unpicked", async () => {
    render(<FeedbackForm runRef="LAB-001-R12" />);
    const five = screen.getByRole("radio", { name: "5 out of 5" });
    await userEvent.click(five);
    expect(five).toHaveAttribute("aria-checked", "true");
    await userEvent.click(five);
    expect(five).toHaveAttribute("aria-checked", "false");
  });

  it("keeps what was typed when saving fails", async () => {
    mockAdd.mockReturnValue({ unwrap: () => Promise.reject(new Error("500")) });
    render(<FeedbackForm runRef="LAB-001-R12" />);
    await userEvent.type(screen.getByLabelText("What should change"), "Slower");
    await userEvent.click(screen.getByRole("button", { name: "Save feedback" }));
    expect(await screen.findByText(/wasn't saved/)).toHaveAttribute("role", "alert");
    expect(screen.getByLabelText("What should change")).toHaveValue("Slower");
  });
});
