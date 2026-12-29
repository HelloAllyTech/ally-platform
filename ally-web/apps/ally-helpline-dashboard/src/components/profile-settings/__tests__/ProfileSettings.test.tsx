import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi } from "vitest";

import { ProfileSettings } from "../ProfileSettings";

// Keep the test focused on the component's own markup — stub the heavy children.
vi.mock("../../image-upload-field/ImageUploadField", () => ({
  ImageUploadField: () => <div data-testid="image-upload" />,
}));

const baseProps = {
  isOpen: true,
  onClose: vi.fn(),
  userData: { name: "Test", email: "test@example.com" } as any,
  onButtonClick: vi.fn(),
};

describe("ProfileSettings", () => {
  it("renders the dialog with title and action buttons when open", () => {
    render(<ProfileSettings {...baseProps} />);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Profile Settings" })).toBeInTheDocument();
    expect(screen.getByText("Cancel")).toBeInTheDocument();
    expect(screen.getByText("Done")).toBeInTheDocument();
  });

  it("does not render the dialog content when isOpen is false", () => {
    render(<ProfileSettings {...baseProps} isOpen={false} />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByText("Profile Settings")).not.toBeInTheDocument();
  });

  it("calls onClose when the cancel button is clicked", () => {
    const onClose = vi.fn();
    render(<ProfileSettings {...baseProps} onClose={onClose} />);
    fireEvent.click(screen.getByText("Cancel"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("calls onClose when the close icon is clicked", () => {
    const onClose = vi.fn();
    render(<ProfileSettings {...baseProps} onClose={onClose} />);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("calls onButtonClick when the done button is clicked", () => {
    const onButtonClick = vi.fn();
    render(<ProfileSettings {...baseProps} onButtonClick={onButtonClick} />);
    fireEvent.click(screen.getByText("Done"));
    expect(onButtonClick).toHaveBeenCalledTimes(1);
  });
});
