import { render, screen, fireEvent, renderHook, waitFor } from "@testing-library/react";
import { useForm, FormProvider } from "react-hook-form";
import { vi } from "vitest";
import { StatesEditor } from "../StatesEditor";
import "@testing-library/jest-dom";

// Mock the useIsPlaceholderUsed hook
vi.mock("@hooks", () => ({
  useIsPlaceholderUsed: () => ({ isUsed: true }),
  useClickOutside: vi.fn(),
  useDebounce: (fn: any) => fn,
}));

const Wrapper = ({ id, label, formMethods, isMandatory }) => {
  return (
    <FormProvider {...formMethods}>
      <StatesEditor id={id} label={label} formMethods={formMethods} isMandatory={isMandatory} />
    </FormProvider>
  );
};

describe("StatesEditor", () => {
  it("should render the dialogue length dropdown", () => {
    const { result } = renderHook(() => useForm());
    render(<Wrapper id="states" label="States" formMethods={result.current} isMandatory={false} />);

    expect(screen.getByRole("combobox", { name: "Dialogue Length" })).toBeInTheDocument();
  });

  it("should display the correct options in the dropdown", async () => {
    const { result } = renderHook(() => useForm());
    render(<Wrapper id="states" label="States" formMethods={result.current} isMandatory={false} />);

    const dropdown = screen.getByRole("combobox", { name: "Dialogue Length" });
    expect(dropdown).toHaveTextContent("No length rule");
    fireEvent.click(dropdown);

    await waitFor(() => {
      expect(screen.getByRole("option", { name: "Short" })).toBeInTheDocument();
      expect(screen.getByRole("option", { name: "Medium" })).toBeInTheDocument();
      expect(screen.getByRole("option", { name: "Long" })).toBeInTheDocument();
    });
  });

  it("should update the form value when an option is selected", async () => {
    const { result } = renderHook(() => useForm());
    const setValue = vi.spyOn(result.current, "setValue");

    render(<Wrapper id="states" label="States" formMethods={result.current} isMandatory={false} />);

    fireEvent.click(screen.getByRole("combobox", { name: "Dialogue Length" }));

    const shortOption = await screen.findByRole("option", { name: "Short" });
    fireEvent.click(shortOption);

    expect(setValue).toHaveBeenCalledWith("states", expect.any(Array), expect.any(Object));
  });
});
