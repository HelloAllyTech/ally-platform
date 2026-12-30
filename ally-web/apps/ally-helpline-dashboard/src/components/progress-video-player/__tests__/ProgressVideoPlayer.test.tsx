import { createRef } from "react";

import { fireEvent, render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ProgressVideoPlayer, type ProgressVideoPlayerHandle } from "../ProgressVideoPlayer";

const setup = (props: Partial<Parameters<typeof ProgressVideoPlayer>[0]> = {}) => {
  const onProgress = vi.fn();
  const onPauseOrEnd = vi.fn();
  const ref = createRef<ProgressVideoPlayerHandle>();
  const { container, rerender } = render(
    <ProgressVideoPlayer
      ref={ref}
      src="/v.mp4"
      durationSeconds={10}
      onProgress={onProgress}
      onPauseOrEnd={onPauseOrEnd}
      {...props}
    />,
  );
  const video = container.querySelector("video") as HTMLVideoElement;
  const at = (t: number) => {
    Object.defineProperty(video, "currentTime", { value: t, configurable: true, writable: true });
    fireEvent.timeUpdate(video);
  };
  return { video, at, onProgress, onPauseOrEnd, ref, rerender };
};

describe("ProgressVideoPlayer", () => {
  it("credits each second of continuous playback once", () => {
    const { at, onProgress } = setup();
    at(0);
    at(1.5);
    at(2.5);
    at(2.6);
    // seconds 0, 1 and 2 watched of a 10 second video
    expect(onProgress).toHaveBeenLastCalledWith({ watchedPct: 30, position: 2.6 });
  });

  it("does not credit a seek ahead", () => {
    const { at, video, onProgress } = setup();
    at(0);
    at(1);
    at(8);
    fireEvent.seeked(video);
    at(8.5);
    // Only seconds 0, 1 and the one now playing (8) count: the skipped 2-7 do not.
    expect(onProgress.mock.calls.at(-1)![0].watchedPct).toBe(30);
  });

  it("reports on pause and on end", () => {
    const { video, at, onPauseOrEnd } = setup();
    at(0);
    at(1);
    fireEvent.pause(video);
    fireEvent.ended(video);
    expect(onPauseOrEnd).toHaveBeenCalledTimes(2);
  });

  it("can be driven from outside: pause, play and seek", () => {
    const { video, ref } = setup();
    const pause = vi.spyOn(video, "pause").mockImplementation(() => undefined);
    const play = vi.spyOn(video, "play").mockResolvedValue(undefined);
    ref.current!.pause();
    ref.current!.play();
    ref.current!.seek(4);
    expect(pause).toHaveBeenCalled();
    expect(play).toHaveBeenCalled();
    expect(video.currentTime).toBe(4);
  });

  it("starts counting from nothing when the source changes", () => {
    const { at, onProgress, rerender } = setup();
    at(0);
    at(1);
    expect(onProgress.mock.calls.at(-1)![0].watchedPct).toBeGreaterThan(0);
    rerender(<ProgressVideoPlayer src="/other.mp4" durationSeconds={10} onProgress={onProgress} />);
    at(0);
    expect(onProgress.mock.calls.at(-1)![0].watchedPct).toBe(0);
  });
});
