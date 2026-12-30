import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { Dropdown, Field } from "../index";

const few = [
  { value: "en", label: "English" },
  { value: "hi", label: "Hindi" },
  { value: "kn", label: "Kannada" },
];
const many = Array.from({ length: 9 }, (_, i) => ({ value: `v${i}`, label: `Option ${i}` }));

describe("Dropdown", () => {
  it("is a plain listbox under 8 options: no search box", () => {
    render(<Dropdown aria-label="Language" options={few} value="hi" onValueChange={() => {}} />);
    expect(screen.getByRole("combobox", { name: "Language" })).toHaveTextContent("Hindi");
    expect(screen.queryByPlaceholderText("Search…")).not.toBeInTheDocument();
  });

  it("reports the chosen value", async () => {
    const onValueChange = vi.fn();
    render(
      <Dropdown aria-label="Language" options={few} value="en" onValueChange={onValueChange} />,
    );
    await userEvent.click(screen.getByRole("combobox", { name: "Language" }));
    await userEvent.click(await screen.findByRole("option", { name: "Kannada" }));
    expect(onValueChange).toHaveBeenCalledWith("kn");
  });

  it("is searchable from 8 options up, narrowing as the reader types", async () => {
    render(<Dropdown aria-label="Pick" options={many} value="v0" onValueChange={() => {}} />);
    const input = screen.getByRole("combobox", { name: "Pick" });
    expect(input.tagName).toBe("INPUT");
    await userEvent.click(input);
    await userEvent.type(input, "Option 7");
    expect(screen.getAllByRole("option")).toHaveLength(1);
  });

  it("is searchable at any length when the list is searched on the server", async () => {
    const onQueryChange = vi.fn();
    render(
      <Dropdown
        aria-label="Place"
        options={few}
        value="en"
        onValueChange={() => {}}
        onQueryChange={onQueryChange}
      />,
    );
    const input = screen.getByRole("combobox", { name: "Place" });
    expect(input.tagName).toBe("INPUT");
    await userEvent.type(input, "Pu");
    expect(onQueryChange).toHaveBeenCalledWith("Pu");
    // Shown as given: the server has already narrowed them.
    expect(screen.getAllByRole("option")).toHaveLength(3);
  });

  it("does not open when disabled", async () => {
    render(<Dropdown aria-label="Language" options={few} disabled onValueChange={() => {}} />);
    await userEvent.click(screen.getByRole("combobox", { name: "Language" }));
    expect(screen.queryByRole("option")).not.toBeInTheDocument();
  });

  it("adds a clear option when asked, which reports an empty value", async () => {
    const onValueChange = vi.fn();
    render(
      <Dropdown
        aria-label="Language"
        options={few}
        value="en"
        clearLabel="No language"
        onValueChange={onValueChange}
      />,
    );
    await userEvent.click(screen.getByRole("combobox", { name: "Language" }));
    await userEvent.click(await screen.findByRole("option", { name: "No language" }));
    expect(onValueChange).toHaveBeenCalledWith("");
  });

  it("shows a row's trailing control without picking the row when it is used", async () => {
    const onValueChange = vi.fn();
    const onPlay = vi.fn();
    render(
      <Dropdown
        aria-label="Voice"
        options={few.map(o => ({
          ...o,
          trailing: <button onClick={() => onPlay(o.value)}>{`Play ${o.label}`}</button>,
        }))}
        value="en"
        onValueChange={onValueChange}
      />,
    );
    await userEvent.click(screen.getByRole("combobox", { name: "Voice" }));
    await userEvent.click(await screen.findByRole("button", { name: "Play Hindi" }));
    expect(onPlay).toHaveBeenCalledWith("hi");
    expect(onValueChange).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("option", { name: /Kannada/ }));
    expect(onValueChange).toHaveBeenCalledWith("kn");
  });
});

describe("Dropdown with nothing to pick", () => {
  it("a plain list with no options says so when opened", async () => {
    render(<Dropdown aria-label="Role" options={[]} onValueChange={() => {}} />);
    await userEvent.click(screen.getByRole("combobox", { name: "Role" }));
    expect(await screen.findByText("No options")).toBeInTheDocument();
  });

  it("takes its own words and a loading state", async () => {
    const { rerender } = render(
      <Dropdown aria-label="Org" options={[]} onValueChange={() => {}} emptyText="Nothing here" />,
    );
    await userEvent.click(screen.getByRole("combobox", { name: "Org" }));
    expect(await screen.findByText("Nothing here")).toBeInTheDocument();
    rerender(<Dropdown aria-label="Org" options={[]} onValueChange={() => {}} loading />);
    expect(await screen.findByText("Loading…")).toBeInTheDocument();
  });

  it("a searchable list with no options says No options, not No matches", async () => {
    render(
      <Dropdown
        aria-label="Place"
        options={[]}
        onValueChange={() => {}}
        onQueryChange={() => {}}
      />,
    );
    await userEvent.click(screen.getByRole("combobox", { name: "Place" }));
    expect(await screen.findByText("No options")).toBeInTheDocument();
    await userEvent.type(screen.getByRole("combobox", { name: "Place" }), "x");
    expect(await screen.findByText("No matches")).toBeInTheDocument();
  });

  it("a multi select with no options says so", async () => {
    const { MultiCombobox } = await import("../index");
    render(<MultiCombobox aria-label="Orgs" options={[]} values={[]} onValuesChange={() => {}} />);
    await userEvent.click(screen.getByRole("combobox", { name: "Orgs" }));
    expect(await screen.findByText("No options")).toBeInTheDocument();
  });

  for (const [kind, options] of [
    ["listbox", few],
    ["searchable list", many],
  ] as const) {
    it(`the ${kind} takes its hint and error association from the surrounding Field`, () => {
      render(
        <Field label="Language" error="Pick one">
          <Dropdown options={options} onValueChange={() => {}} />
        </Field>,
      );
      const control = screen.getByRole("combobox", { name: /Language/ });
      expect(control).toHaveAttribute("aria-invalid", "true");
      const described = control.getAttribute("aria-describedby");
      expect(described).toBeTruthy();
      expect(document.getElementById(described as string)).toHaveTextContent("Pick one");
    });

    it(`the ${kind} accepts aria-describedby and aria-invalid directly`, () => {
      render(
        <>
          <p id="why">Used for reminders</p>
          <Dropdown
            aria-label="Language"
            aria-describedby="why"
            aria-invalid
            options={options}
            onValueChange={() => {}}
          />
        </>,
      );
      const control = screen.getByRole("combobox", { name: "Language" });
      expect(control).toHaveAttribute("aria-describedby", "why");
      expect(control).toHaveAttribute("aria-invalid", "true");
    });
  }
});
