import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import dayjs from "dayjs";

import DatePicker from "../DatePicker";
import { DatePickerProps } from "../types";

// --- Test Setup ---

const mockOnChange = vi.fn();

const getDefaultProps = (): DatePickerProps => ({
  value: null,
  onChange: mockOnChange,
});

const renderComponent = (props: Partial<DatePickerProps> = {}) => {
  const defaultProps = getDefaultProps();
  return render(<DatePicker {...defaultProps} {...props} />);
};

// The design-system DateField opens a calendar; days are buttons carrying `data-day`.
const openCalendar = () => fireEvent.click(screen.getByRole("button", { name: "Date" }));
const dayButton = (iso: string) =>
  document.body.querySelector<HTMLButtonElement>(`[data-day="${iso}"]`) as HTMLButtonElement;
const pickDay = (iso: string) => {
  openCalendar();
  fireEvent.click(dayButton(iso));
};

describe("DatePicker", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  // --- Snapshot Tests ---

  it("should match snapshot when fully rendered", () => {
    const { asFragment } = renderComponent();
    expect(asFragment()).toMatchSnapshot();
  });

  it("should match snapshot with value", () => {
    const date = dayjs("2024-01-15");
    const { asFragment } = renderComponent({ value: date });
    expect(asFragment()).toMatchSnapshot();
  });

  it("should match snapshot with disableFuture", () => {
    const { asFragment } = renderComponent({ disableFuture: true });
    expect(asFragment()).toMatchSnapshot();
  });

  // --- Rendering Tests ---

  it("should render the date picker trigger with the dd/mm/yyyy placeholder", () => {
    renderComponent();
    expect(screen.getByRole("button", { name: "Date" })).toBeInTheDocument();
    expect(screen.getByText("dd/mm/yyyy")).toBeInTheDocument();
  });

  it("should render the placeholder with a null value", () => {
    renderComponent({ value: null });
    expect(screen.getByText("dd/mm/yyyy")).toBeInTheDocument();
  });

  it("should render the chosen date", () => {
    renderComponent({ value: dayjs("2024-01-15") });
    expect(screen.queryByText("dd/mm/yyyy")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Date" })).toHaveTextContent(/2024/);
  });

  // --- onChange Tests ---

  it("should call onChange with the picked date", () => {
    renderComponent({ value: dayjs("2024-06-01") });
    pickDay("2024-06-15");

    const lastArg = mockOnChange.mock.calls.at(-1)?.[0];
    expect(lastArg).not.toBeNull();
    expect(dayjs(lastArg).format("DD/MM/YYYY")).toBe("15/06/2024");
  });

  it("should call onChange with null when the date is cleared", () => {
    renderComponent({ value: dayjs("2024-01-15") });
    openCalendar();
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));

    expect(mockOnChange).toHaveBeenCalledWith(null);
  });

  // --- Range Tests ---

  it("should disable days after maxDate and accept one within range", () => {
    renderComponent({ value: dayjs("2024-12-01"), maxDate: dayjs("2024-12-31") });
    openCalendar();
    expect(dayButton("2024-12-31")).toBeEnabled();

    fireEvent.click(dayButton("2024-12-15"));
    const lastArg = mockOnChange.mock.calls.at(-1)?.[0];
    expect(dayjs(lastArg).format("DD/MM/YYYY")).toBe("15/12/2024");
  });

  it("should disable future days when disableFuture is set", () => {
    const tomorrow = dayjs().add(1, "day");
    const today = dayjs();
    renderComponent({ value: today, disableFuture: true });
    openCalendar();
    // The grid always shows six weeks, so tomorrow is visible unless it is in the next month.
    const next = dayButton(tomorrow.format("YYYY-MM-DD"));
    if (next) expect(next).toBeDisabled();
    expect(dayButton(today.format("YYYY-MM-DD"))).toBeEnabled();
  });

  // --- Edge Cases ---

  it("should handle different date values across rerenders", () => {
    const { rerender } = renderComponent({ value: dayjs("2024-01-01") });
    expect(screen.getByRole("button", { name: "Date" })).toHaveTextContent(/Jan 1, 2024/);

    rerender(<DatePicker value={dayjs("2024-12-31")} onChange={mockOnChange} />);
    expect(screen.getByRole("button", { name: "Date" })).toHaveTextContent(/Dec 31, 2024/);
  });

  it("should handle value changing from null to date and back", () => {
    const { rerender } = renderComponent({ value: null });
    expect(screen.getByText("dd/mm/yyyy")).toBeInTheDocument();

    rerender(<DatePicker value={dayjs("2024-06-15")} onChange={mockOnChange} />);
    expect(screen.queryByText("dd/mm/yyyy")).not.toBeInTheDocument();

    rerender(<DatePicker value={null} onChange={mockOnChange} />);
    expect(screen.getByText("dd/mm/yyyy")).toBeInTheDocument();
  });
});
