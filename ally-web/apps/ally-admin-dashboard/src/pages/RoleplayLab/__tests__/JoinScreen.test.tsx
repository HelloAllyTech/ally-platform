import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import "@constants";

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetRoleplayLabPortraitQuery: () => ({ data: undefined, isError: false }),
}));

import type { RoleplayLabRoleplay } from "@api";

import { JoinScreen } from "../JoinScreen";

const roleplay = {
  id: "priya-exam-anxiety",
  code: "LAB-001",
  version: "0.1.0",
  title: "Priya, the night before a mock test",
  summary: "",
  focus: [{ skill: "MS-02", skip: {} }],
  languages: ["en"],
  cast: [],
  budgets: {},
} as unknown as RoleplayLabRoleplay;

const track = (deviceId: string) => ({
  stop: vi.fn(),
  getSettings: () => ({ deviceId }),
});

const original = navigator.mediaDevices;
const stops: ReturnType<typeof vi.fn>[] = [];

const mediaDevices = (getUserMedia: (constraints: MediaStreamConstraints) => Promise<unknown>) =>
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: {
      getUserMedia: vi.fn(getUserMedia),
      enumerateDevices: vi.fn(async () => [
        { kind: "audioinput", deviceId: "built-in", label: "Built-in microphone" },
        { kind: "audioinput", deviceId: "usb", label: "" },
        { kind: "videoinput", deviceId: "camera", label: "Camera" },
      ]),
    },
  });

describe("JoinScreen", () => {
  beforeEach(() => {
    stops.length = 0;
    mediaDevices(async constraints => {
      const audio = constraints.audio as { deviceId?: { exact: string } } | true;
      const t = track(audio === true ? "built-in" : (audio.deviceId?.exact ?? "built-in"));
      stops.push(t.stop);
      return { getAudioTracks: () => [t], getTracks: () => [t] };
    });
  });
  afterEach(() => {
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: original });
  });

  it("lists the microphones, and joins with the one picked", async () => {
    const onJoin = vi.fn();
    const { unmount } = render(
      <JoinScreen roleplay={roleplay} error={null} onJoin={onJoin} onCancel={vi.fn()} />,
    );

    const picker = screen.getByRole("combobox", { name: "Microphone" });
    await waitFor(() => expect(picker).toBeEnabled());
    expect(picker).toHaveTextContent("Built-in microphone");
    await userEvent.click(picker);
    expect(await screen.findByRole("option", { name: "Built-in microphone" })).toBeInTheDocument();
    // A microphone the browser doesn't name yet still gets one.
    expect(screen.getByRole("option", { name: "Microphone 2" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Camera" })).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("option", { name: "Microphone 2" }));
    await waitFor(() =>
      expect(navigator.mediaDevices.getUserMedia).toHaveBeenLastCalledWith({
        audio: { deviceId: { exact: "usb" } },
      }),
    );
    // The one checked before is let go.
    expect(stops[0]).toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: "Join call" }));
    expect(onJoin).toHaveBeenCalledWith("usb");

    // Leaving lets the microphone go, before the call takes it.
    unmount();
    expect(stops.at(-1)).toHaveBeenCalled();
  });

  it("says when the browser blocks the microphone, and still lets you try", async () => {
    mediaDevices(async () => {
      throw Object.assign(new Error("denied"), { name: "NotAllowedError" });
    });
    const onJoin = vi.fn();
    render(<JoinScreen roleplay={roleplay} error={null} onJoin={onJoin} onCancel={vi.fn()} />);

    expect(
      await screen.findByText("Allow microphone access in your browser, then join."),
    ).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Microphone" })).toHaveTextContent(
      "Default microphone",
    );
    await userEvent.click(screen.getByRole("button", { name: "Join call" }));
    expect(onJoin).toHaveBeenCalledWith(undefined);
  });

  it("goes back with Cancel", async () => {
    const onJoin = vi.fn();
    const onCancel = vi.fn();
    render(<JoinScreen roleplay={roleplay} error={null} onJoin={onJoin} onCancel={onCancel} />);
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalled();
    expect(onJoin).not.toHaveBeenCalled();
  });
});
