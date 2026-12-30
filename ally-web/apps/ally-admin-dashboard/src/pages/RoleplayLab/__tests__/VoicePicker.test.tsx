import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@constants";

const mockSetting = vi.fn();
const mockVoices = vi.fn();
const mockSave = vi.fn();
const mockPreview = vi.fn();

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetRoleplayLabVoicesQuery: () => mockVoices(),
  useGetRoleplayLabRoleplayVoiceQuery: (id: string) => mockSetting(id),
  useSetRoleplayLabRoleplayVoiceMutation: () => [mockSave, { isLoading: false }],
  useLazyGetRoleplayLabVoicePreviewQuery: () => [mockPreview],
  // The admin's own voice preview, which the Lab's replaces.
  useLazyGetPreviewVoiceQuery: () => [vi.fn()],
}));

import type { RoleplayLabRoleplay } from "@api";

import { VoicePicker } from "../VoicePicker";

const roleplay = {
  id: "priya-exam-anxiety",
  version: "0.1.0",
  title: "Priya, the night before a mock test",
  summary: "",
  focus: [],
  languages: ["en"],
  cast: [],
  budgets: {},
  voice: { name: "Thalia", provider: "deepgram" },
} as unknown as RoleplayLabRoleplay;

const voices = [
  { id: "v-asha", name: "Asha", provider: "elevenlabs" },
  { id: "v-maya", name: "Maya", provider: "deepgram" },
];

const played: string[] = [];

describe("VoicePicker", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    played.length = 0;
    mockVoices.mockReturnValue({ data: voices, isLoading: false, isError: false });
    mockSetting.mockReturnValue({ data: { override: null, history: [] }, isLoading: false });
    mockSave.mockReturnValue({ unwrap: () => Promise.resolve({}) });
    mockPreview.mockReturnValue({ unwrap: () => Promise.resolve(new ArrayBuffer(8)) });
    globalThis.URL.createObjectURL = vi.fn(() => "blob:preview");
    globalThis.URL.revokeObjectURL = vi.fn();
    // jsdom has no real audio pipeline.
    globalThis.Audio = vi.fn().mockImplementation((src: string) => ({
      play: vi.fn(() => {
        played.push(src);
        return Promise.resolve();
      }),
      pause: vi.fn(),
      onended: null,
      onerror: null,
    })) as unknown as typeof Audio;
  });

  it("shows the voice in use, the roleplay's own, and saves the one picked", async () => {
    render(<VoicePicker roleplay={roleplay} onClose={vi.fn()} />);

    const panel = screen.getByRole("dialog", {
      name: "Voice for Priya, the night before a mock test",
    });
    expect(mockSetting).toHaveBeenCalledWith("priya-exam-anxiety");
    expect(
      within(panel).getByText("Thalia (deepgram), the roleplay's own voice"),
    ).toBeInTheDocument();
    expect(
      within(panel).queryByRole("button", { name: "Use the roleplay's own voice" }),
    ).toBeNull();
    const save = within(panel).getByRole("button", { name: "Save voice" });
    expect(save).toBeDisabled();

    await userEvent.click(within(panel).getByRole("radio", { name: /Maya/ }));
    await userEvent.click(save);

    expect(mockSave).toHaveBeenCalledWith({ roleplayId: "priya-exam-anxiety", voiceId: "v-maya" });
    expect(await within(panel).findByRole("status")).toHaveTextContent(
      "Saved. The next call uses it.",
    );
  });

  it("goes back to the roleplay's own voice", async () => {
    mockSetting.mockReturnValue({
      data: { override: voices[0], history: [] },
      isLoading: false,
    });
    render(<VoicePicker roleplay={roleplay} onClose={vi.fn()} />);

    expect(screen.getByText("Asha (elevenlabs), chosen by staff")).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /Asha/ })).toBeChecked();
    // Asha is already the voice: nothing to save.
    expect(screen.getByRole("button", { name: "Save voice" })).toBeDisabled();

    await userEvent.click(screen.getByRole("button", { name: "Use the roleplay's own voice" }));
    expect(mockSave).toHaveBeenCalledWith({ roleplayId: "priya-exam-anxiety", voiceId: null });
  });

  it("says when the voice wasn't saved", async () => {
    mockSave.mockReturnValue({ unwrap: () => Promise.reject(new Error("500")) });
    render(<VoicePicker roleplay={roleplay} onClose={vi.fn()} />);
    await userEvent.click(screen.getByRole("radio", { name: /Asha/ }));
    await userEvent.click(screen.getByRole("button", { name: "Save voice" }));
    // By its words: the legacy system's text input keeps an empty alert of its own.
    expect(await screen.findByText("The voice wasn't saved. Try again.")).toHaveAttribute(
      "role",
      "alert",
    );
  });

  it("plays a voice's preview from the Lab's own route", async () => {
    render(<VoicePicker roleplay={roleplay} onClose={vi.fn()} />);

    await userEvent.click(screen.getByRole("button", { name: "Play Maya" }));

    expect(mockPreview).toHaveBeenCalledWith({ voiceId: "v-maya", text: undefined });
    expect(played).toEqual(["blob:preview"]);
    // Playing, its control stops it.
    expect(screen.getByRole("button", { name: "Stop Maya" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Stop Maya" }));
    expect(screen.getByRole("button", { name: "Play Maya" })).toBeInTheDocument();
  });

  it("finds a voice by name or provider", async () => {
    render(<VoicePicker roleplay={roleplay} onClose={vi.fn()} />);
    await userEvent.type(screen.getByLabelText("Find a voice"), "eleven");
    expect(screen.getByRole("radio", { name: /Asha/ })).toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: /Maya/ })).not.toBeInTheDocument();
    await userEvent.clear(screen.getByLabelText("Find a voice"));
    await userEvent.type(screen.getByLabelText("Find a voice"), "zzz");
    expect(screen.getByText("No voices match.")).toBeInTheDocument();
  });

  it("lists the last changes: who, when, from what to what", () => {
    mockSetting.mockReturnValue({
      data: {
        override: voices[1],
        history: [
          {
            oldVoice: voices[0],
            newVoice: voices[1],
            changedBy: { id: "u1", name: "Meera" },
            at: "2026-12-14T10:00:00.000Z",
          },
          {
            oldVoice: null,
            newVoice: voices[0],
            changedBy: null,
            at: "2026-12-13T09:00:00.000Z",
          },
        ],
      },
      isLoading: false,
    });
    render(<VoicePicker roleplay={roleplay} onClose={vi.fn()} />);

    const changes = within(screen.getByRole("region", { name: "Last changes" })).getAllByRole(
      "listitem",
    );
    expect(changes).toHaveLength(2);
    expect(changes[0]).toHaveTextContent(/^Meera · /);
    expect(changes[0]).toHaveTextContent("Asha (elevenlabs) → Maya (deepgram)");
    expect(changes[1]).toHaveTextContent("its own voice → Asha (elevenlabs)");
  });

  it("says when the voices didn't load, or there are none", () => {
    mockVoices.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      refetch: vi.fn(),
    });
    const { unmount } = render(<VoicePicker roleplay={roleplay} onClose={vi.fn()} />);
    expect(screen.getByRole("alert")).toHaveTextContent("The voices didn't load. Try again.");
    unmount();

    mockVoices.mockReturnValue({ data: [], isLoading: false, isError: false });
    render(<VoicePicker roleplay={roleplay} onClose={vi.fn()} />);
    expect(screen.getByText("No voices to choose from yet.")).toBeInTheDocument();
  });

  it("closes", async () => {
    const onClose = vi.fn();
    render(<VoicePicker roleplay={roleplay} onClose={onClose} />);
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalled();
  });
});
