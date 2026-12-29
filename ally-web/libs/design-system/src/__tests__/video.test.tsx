import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Video } from "../index";

const play = vi.fn().mockResolvedValue(undefined);
const pause = vi.fn();

beforeEach(() => {
  HTMLMediaElement.prototype.play = play;
  HTMLMediaElement.prototype.pause = pause;
});
afterEach(() => vi.clearAllMocks());

describe("Video", () => {
  it("renders a muted, inline video named by its alt text, covering its box", () => {
    const { container } = render(<Video src="/a.mp4" alt="Preview" poster="/p.png" />);
    const el = container.querySelector("video") as HTMLVideoElement;
    expect(el).toHaveAttribute("src", "/a.mp4");
    expect(el).toHaveAttribute("aria-label", "Preview");
    expect(el.muted).toBe(true);
    expect(el.className).toContain("object-cover");
  });

  it("can contain the whole frame", () => {
    const { container } = render(<Video src="/a.mp4" fit="contain" />);
    expect(container.querySelector("video")?.className).toContain("object-contain");
  });

  it("plays and pauses from the centre button, following the video's own events", () => {
    const { container } = render(<Video src="/a.mp4" />);
    const el = container.querySelector("video") as HTMLVideoElement;
    fireEvent.click(screen.getByRole("button", { name: "Play video" }));
    expect(play).toHaveBeenCalledTimes(1);
    fireEvent.play(el);
    fireEvent.click(screen.getByRole("button", { name: "Pause video" }));
    expect(pause).toHaveBeenCalledTimes(1);
    fireEvent.pause(el);
    expect(screen.getByRole("button", { name: "Play video" })).toBeInTheDocument();
    fireEvent.play(el);
    fireEvent.ended(el);
    expect(screen.getByRole("button", { name: "Play video" })).toBeInTheDocument();
  });

  it("toggles sound from the corner button", () => {
    const { container } = render(<Video src="/a.mp4" />);
    const el = container.querySelector("video") as HTMLVideoElement;
    fireEvent.click(screen.getByRole("button", { name: "Unmute video" }));
    expect(el.muted).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Mute video" }));
    expect(el.muted).toBe(true);
  });

  it("starts playing on its own when asked", () => {
    render(<Video src="/a.mp4" autoPlay />);
    expect(play).toHaveBeenCalled();
  });
});
