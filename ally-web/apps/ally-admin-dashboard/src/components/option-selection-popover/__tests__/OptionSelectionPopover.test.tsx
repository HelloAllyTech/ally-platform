import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { vi, describe, it, expect, beforeEach } from "vitest";

vi.mock("@src/assets", () => ({
  Tick: () => <svg data-testid="tick-icon">Tick</svg>,
}));

import { OptionSelectionPopover, Option } from "../OptionSelectionPopover";

const MockIcon = ({ className }: { className?: string }) => (
  <svg data-testid="mock-icon" className={className}>
    MockIcon
  </svg>
);

describe("OptionSelectionPopover", () => {
  const mockOnClose = vi.fn();
  const mockOnSelect = vi.fn();

  const mockOptions: Option[] = [
    {
      value: "option1",
      label: "Option 1",
      description: "Description for option 1",
      icon: MockIcon,
    },
    {
      value: "option2",
      label: "Option 2",
      description: "Description for option 2",
      icon: MockIcon,
    },
    {
      value: "option3",
      label: "Option 3",
      description: "Description for option 3",
      icon: MockIcon,
    },
  ];

  const defaultProps = {
    isOpen: true,
    onClose: mockOnClose,
    onSelect: mockOnSelect,
    options: mockOptions,
    title: "Test Title",
    description: "Test Description",
    buttonText: "Confirm",
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("Rendering", () => {
    it("renders a dialog with title and description when open", () => {
      render(<OptionSelectionPopover {...defaultProps} />);

      expect(screen.getByRole("dialog")).toBeInTheDocument();
      expect(screen.getByText("Test Title")).toBeInTheDocument();
      expect(screen.getByText("Test Description")).toBeInTheDocument();
    });

    it("renders nothing when closed", () => {
      render(<OptionSelectionPopover {...defaultProps} isOpen={false} />);

      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(screen.queryByText("Test Title")).not.toBeInTheDocument();
    });

    it("renders every option with its label, description and icon", () => {
      render(<OptionSelectionPopover {...defaultProps} />);

      mockOptions.forEach(option => {
        expect(screen.getByText(option.label)).toBeInTheDocument();
        expect(screen.getByText(option.description)).toBeInTheDocument();
      });
      expect(screen.getAllByTestId("mock-icon")).toHaveLength(mockOptions.length);
    });

    it("renders a close button and a confirm button with custom text", () => {
      render(<OptionSelectionPopover {...defaultProps} buttonText="Create" />);

      expect(screen.getByRole("button", { name: "Close" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Create" })).toBeInTheDocument();
    });

    it("handles an empty options array", () => {
      render(<OptionSelectionPopover {...defaultProps} options={[]} />);

      expect(screen.getByText("Test Title")).toBeInTheDocument();
      expect(screen.queryByTestId("mock-icon")).not.toBeInTheDocument();
    });
  });

  describe("Option selection", () => {
    it("disables the confirm button until an option is selected", () => {
      render(<OptionSelectionPopover {...defaultProps} />);

      expect(screen.getByRole("button", { name: "Confirm" })).toBeDisabled();
      fireEvent.click(screen.getByText("Option 1"));
      expect(screen.getByRole("button", { name: "Confirm" })).toBeEnabled();
    });

    it("marks only the selected option as pressed and shows one tick", () => {
      render(<OptionSelectionPopover {...defaultProps} />);

      fireEvent.click(screen.getByText("Option 1"));
      fireEvent.click(screen.getByText("Option 2"));

      expect(screen.getByText("Option 1").closest("button")).toHaveAttribute(
        "aria-pressed",
        "false",
      );
      expect(screen.getByText("Option 2").closest("button")).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      expect(screen.getAllByTestId("tick-icon")).toHaveLength(1);
    });

    it("calls onSelect with the selected value and onClose on confirm", () => {
      render(<OptionSelectionPopover {...defaultProps} />);

      fireEvent.click(screen.getByText("Option 3"));
      fireEvent.click(screen.getByRole("button", { name: "Confirm" }));

      expect(mockOnSelect).toHaveBeenCalledWith("option3");
      expect(mockOnClose).toHaveBeenCalledTimes(1);
    });

    it("does not call onSelect when confirm is clicked without a selection", () => {
      render(<OptionSelectionPopover {...defaultProps} />);

      fireEvent.click(screen.getByRole("button", { name: "Confirm" }));

      expect(mockOnSelect).not.toHaveBeenCalled();
      expect(mockOnClose).not.toHaveBeenCalled();
    });

    it("keeps the selection while open and resets it after closing and reopening", async () => {
      const { rerender } = render(<OptionSelectionPopover {...defaultProps} />);

      fireEvent.click(screen.getByText("Option 1"));
      expect(screen.getByRole("button", { name: "Confirm" })).toBeEnabled();

      rerender(<OptionSelectionPopover {...defaultProps} isOpen={false} />);
      rerender(<OptionSelectionPopover {...defaultProps} isOpen />);

      await waitFor(() => {
        expect(screen.getByRole("button", { name: "Confirm" })).toBeDisabled();
      });
    });
  });

  describe("Closing", () => {
    it("calls onClose when the close button is clicked", () => {
      render(<OptionSelectionPopover {...defaultProps} />);

      fireEvent.click(screen.getByRole("button", { name: "Close" }));

      expect(mockOnClose).toHaveBeenCalledTimes(1);
      expect(mockOnSelect).not.toHaveBeenCalled();
    });

    it("calls onClose when Escape is pressed", () => {
      render(<OptionSelectionPopover {...defaultProps} />);

      fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });

      expect(mockOnClose).toHaveBeenCalledTimes(1);
    });

    it("does not call onClose when clicking inside the dialog", () => {
      render(<OptionSelectionPopover {...defaultProps} />);

      fireEvent.click(screen.getByText("Test Title"));

      expect(mockOnClose).not.toHaveBeenCalled();
    });
  });

  describe("Accessibility", () => {
    it("renders options and actions as buttons", () => {
      render(<OptionSelectionPopover {...defaultProps} />);

      mockOptions.forEach(option => {
        expect(screen.getByText(option.label).closest("button")).toBeInTheDocument();
      });
    });
  });
});
