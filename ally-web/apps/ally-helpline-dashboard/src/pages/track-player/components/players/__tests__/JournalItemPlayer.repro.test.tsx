import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { JournalItemPlayer } from "../JournalItemPlayer";
import { JournalPrompt, StartJournalItemPayload, TrackItemType } from "../../../../../types/tracks";

const submitJournal = vi.fn();
const saveJournalDraft = vi.fn();

vi.mock("@ally-ui-mono/design-system", async importOriginal => ({
  ...(await importOriginal<typeof import("@ally-ui-mono/design-system")>()),
  RichText: ({ content }: { content: string }) => (
    <div dangerouslySetInnerHTML={{ __html: content }} />
  ),
}));

vi.mock("@api", () => ({
  useSubmitJournalMutation: () => [submitJournal, { isLoading: false }],
  useSaveJournalDraftMutation: () => [saveJournalDraft, { isLoading: false }],
  useDictateJournalMutation: () => [vi.fn(), { isLoading: false }],
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
  }),
}));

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

vi.mock("@ally-ui-mono/ui-shared", () => ({
  TextArea: ({ labelText, hideLabel, ...props }: any) => (
    <textarea aria-label={hideLabel ? labelText : undefined} {...props} />
  ),
}));
vi.mock("@ally-ui-mono/shared", () => ({
  htmlToPlainText: (html: string) => html.replace(/<[^>]*>/g, ""),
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

describe("JournalItemPlayer repro", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    submitJournal.mockReturnValue({
      unwrap: () =>
        Promise.resolve({
          completed: true,
          sectionCompleted: false,
          trackCompleted: false,
        }),
    });
    saveJournalDraft.mockReturnValue({ unwrap: () => Promise.resolve() });
  });

  it("keeps optional-only journal prompts editable on first open", async () => {
    render(
      <JournalItemPlayer
        payload={payload([prompt("q1"), prompt("q2")])}
        itemId="item-1"
        alreadyCompleted={false}
        onCompleted={vi.fn()}
      />,
    );

    // Nothing is submitted on open: the learner writes, then presses Submit.
    await waitFor(() => expect(screen.getByLabelText("Prompt q1")).toBeInTheDocument());
    expect(submitJournal).not.toHaveBeenCalled();
    expect(screen.getByLabelText("Prompt q1")).not.toBeDisabled();
    expect(screen.getByRole("button", { name: "tracks2.journal.submit" })).toBeInTheDocument();
  });
});
