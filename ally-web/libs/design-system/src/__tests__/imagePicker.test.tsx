import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { ImagePicker } from "../index";

const base = {
  title: "Profile image",
  hint: "PNG or JPG, square",
  buttonLabel: "Upload",
  removeLabel: "Remove image",
  onFile: vi.fn(),
  onRemove: vi.fn(),
};

describe("ImagePicker", () => {
  it("shows the title, hint and button, and an upload icon when there is no picture", () => {
    const { container } = render(<ImagePicker {...base} />);
    expect(screen.getByText("Profile image")).toBeInTheDocument();
    expect(screen.getByText("PNG or JPG, square")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Upload" })).toBeInTheDocument();
    expect(container.querySelector("img")).toBeNull();
    expect(screen.queryByRole("button", { name: "Remove image" })).toBeNull();
  });

  it("reports the chosen file, from the button or from the picture", async () => {
    const onFile = vi.fn();
    const { container } = render(<ImagePicker {...base} onFile={onFile} data-testid="file" />);
    const file = new File(["x"], "a.png", { type: "image/png" });
    await userEvent.upload(screen.getByTestId("file"), file);
    expect(onFile).toHaveBeenCalledWith(file);
    // Clicking the picture slot opens the same chooser (the input's click is what opens it).
    const click = vi.spyOn(screen.getByTestId("file"), "click");
    fireEvent.click(container.querySelector(".group") as HTMLElement);
    expect(click).toHaveBeenCalled();
  });

  it("shows the picture with a remove button that does not also open the chooser", () => {
    const onRemove = vi.fn();
    render(
      <ImagePicker {...base} src="/me.png" shape="circle" onRemove={onRemove} data-testid="file" />,
    );
    expect(screen.getByAltText("Profile image")).toHaveAttribute("src", "/me.png");
    const click = vi.spyOn(screen.getByTestId("file"), "click");
    fireEvent.click(screen.getByRole("button", { name: "Remove image" }));
    expect(onRemove).toHaveBeenCalledTimes(1);
    expect(click).not.toHaveBeenCalled();
  });

  it("does nothing when disabled", () => {
    render(<ImagePicker {...base} disabled />);
    expect(screen.getByRole("button", { name: "Upload" })).toBeDisabled();
  });
});
