import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import Drawer from "@components/drawer/Drawer";

import { EmojiPickerTrigger } from "../EmojiPicker";

vi.mock("emoji-picker-react", () => ({
  default: ({ onEmojiClick }: { onEmojiClick: (data: { emoji: string }) => void }) => (
    <button type="button" onClick={() => onEmojiClick({ emoji: "🙂" })}>
      smile
    </button>
  ),
}));

describe("EmojiPickerTrigger inside a modal panel", () => {
  // "Share for review" opens from the session side panel, which blocks clicks on
  // anything outside itself. user-event honours pointer-events, as a browser does.
  it("lets the user pick an emoji", async () => {
    const user = userEvent.setup();
    const onEmojiClick = vi.fn();
    render(
      <Drawer open onClose={vi.fn()} title="Summary">
        <EmojiPickerTrigger onEmojiClick={onEmojiClick} />
      </Drawer>,
    );

    await user.click(screen.getByRole("button", { name: /emoji/i }));
    await user.click(screen.getByRole("button", { name: "smile" }));

    expect(onEmojiClick).toHaveBeenCalledWith("🙂");
  });
});
