import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { JournalItemPlayer } from "./JournalItemPlayer";
import { JournalPrompt, StartJournalItemPayload, TrackItemType } from "../../../../types/tracks";

const submitJournal = vi.fn();
const saveJournalDraft = vi.fn();
const dictateJournal = vi.fn();

vi.mock("@api", () => ({
  useSubmitJournalMutation: () => [submitJournal, { isLoading: false }],
  useSaveJournalDraftMutation: () => [saveJournalDraft, { isLoading: false }],
  useDictateJournalMutation: () => [dictateJournal, { isLoading: false }],
}));

// OPP-0628: a controllable stand-in for the browser recorder.
const recorder = {
  status: "idle" as string,
  isRecording: false,
  durationMs: 0,
  blob: null as Blob | null,
  error: null as string | null,
  start: vi.fn(),
  stop: vi.fn(),
  reset: vi.fn(),
};
vi.mock("@src/hooks/useAudioRecorder", () => ({ useAudioRecorder: () => recorder }));

// Mock i18next
vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

// Mock assets
vi.mock("@assets", async importOriginal => {
  const actual = await importOriginal();
  return {
    ...actual,
    Cloud: "div",
    RoundCheckmark: "div",
    CrossRedBackground: "div",
    TickGreenBackground: "div",
  };
});

// Mock ui-shared
vi.mock("@ally-ui-mono/ui-shared", () => ({
  TextArea: (props: any) => <textarea {...props} />,
}));

const prompt = (id: string, overrides: Partial<JournalPrompt> = {}): JournalPrompt => ({
  id,
  prompt: `Prompt ${id}`,
  required: false,
  placeholder: "",
  ...overrides,
});

const payload = (prompts: JournalPrompt[]): StartJournalItemPayload => ({
  type: TrackItemType.JOURNAL,
  prompts,
  savedResponses: [],
  trackItemProgressId: "progress-1",
});

const renderPlayer = (
  prompts: JournalPrompt[],
  onCompleted = vi.fn(),
  alreadyCompleted = false,
) => {
  render(
    <JournalItemPlayer
      payload={payload(prompts)}
      itemId="item-1"
      alreadyCompleted={alreadyCompleted}
      onCompleted={onCompleted}
    />,
  );
  return { onCompleted };
};

describe("JournalItemPlayer", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.assign(recorder, {
      status: "idle",
      isRecording: false,
      durationMs: 0,
      blob: null,
      error: null,
    });
  });

  it("adds the spoken words after what the learner already typed (OPP-0628)", async () => {
    dictateJournal.mockReturnValue({
      unwrap: () => Promise.resolve({ text: "I stayed calm." }),
    });
    const { rerender } = render(
      <JournalItemPlayer
        payload={payload([prompt("q1", { required: true })])}
        itemId="item-1"
        alreadyCompleted={false}
        onCompleted={vi.fn()}
      />,
    );
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "At first" } });

    fireEvent.click(screen.getByTestId("journal-voice-start-q1"));
    expect(recorder.start).toHaveBeenCalled();

    const clip = new Blob(["a"], { type: "audio/webm" });
    Object.assign(recorder, { status: "stopped", blob: clip, durationMs: 4200 });
    rerender(
      <JournalItemPlayer
        payload={payload([prompt("q1", { required: true })])}
        itemId="item-1"
        alreadyCompleted={false}
        onCompleted={vi.fn()}
      />,
    );

    await waitFor(() => expect(screen.getByRole("textbox")).toHaveValue("At first I stayed calm."));
    expect(dictateJournal).toHaveBeenCalledWith({
      itemId: "item-1",
      audio: clip,
      durationMs: 4200,
    });
    expect(recorder.reset).toHaveBeenCalled();
  });

  it("offers no mic once the journal is submitted", () => {
    renderPlayer([prompt("q1")], vi.fn(), true);
    expect(screen.queryByTestId("journal-voice-start-q1")).toBeNull();
  });

  it("does not submit on open when all prompts are optional: the learner writes, then submits", () => {
    renderPlayer([prompt("q1"), prompt("q2")]);
    expect(submitJournal).not.toHaveBeenCalled();
  });

  it("completes when the learner submits an all-optional journal", async () => {
    const completion = {
      completed: true,
      sectionCompleted: false,
      trackCompleted: false,
    };
    submitJournal.mockReturnValue({ unwrap: () => Promise.resolve(completion) });
    saveJournalDraft.mockReturnValue({ unwrap: () => Promise.resolve() });
    const { onCompleted } = renderPlayer([prompt("q1"), prompt("q2")]);

    fireEvent.click(screen.getByText("tracks2.journal.submit"));

    await waitFor(() => expect(submitJournal).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(onCompleted).toHaveBeenCalledWith(completion));
  });

  it("does not automatically submit when there is a required prompt", () => {
    renderPlayer([prompt("q1"), prompt("q2", { required: true })]);
    expect(submitJournal).not.toHaveBeenCalled();
  });

  it("does not automatically submit when already completed", () => {
    renderPlayer([prompt("q1"), prompt("q2")], vi.fn(), true);
    expect(submitJournal).not.toHaveBeenCalled();
  });

  // OPP-1053: a submitted journal used to show an empty, greyed-out box.
  it("shows the learner's saved answers as text once submitted, not a locked box", () => {
    render(
      <JournalItemPlayer
        payload={{
          ...payload([prompt("q1"), prompt("q2")]),
          savedResponses: [{ promptId: "q1", response: "I want to listen better.\nAnd calmly." }],
        }}
        itemId="item-1"
        alreadyCompleted
        onCompleted={vi.fn()}
      />,
    );
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.getByTestId("journal-answer-q1").textContent).toContain(
      "I want to listen better.",
    );
    expect(screen.getByTestId("journal-answer-q2").textContent).toContain(
      "tracks2.journal.noAnswer",
    );
  });

  it("swaps the box for the written answer right after submitting", async () => {
    submitJournal.mockReturnValue({
      unwrap: () =>
        Promise.resolve({ completed: true, sectionCompleted: false, trackCompleted: false }),
    });
    saveJournalDraft.mockReturnValue({ unwrap: () => Promise.resolve() });
    renderPlayer([prompt("q1")]);

    fireEvent.change(screen.getByRole("textbox"), { target: { value: "My answer" } });
    fireEvent.click(screen.getByText("tracks2.journal.submit"));

    await waitFor(() =>
      expect(screen.getByTestId("journal-answer-q1").textContent).toContain("My answer"),
    );
    expect(screen.queryByRole("textbox")).toBeNull();
  });
});
