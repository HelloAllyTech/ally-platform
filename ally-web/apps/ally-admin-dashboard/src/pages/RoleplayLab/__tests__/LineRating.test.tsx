import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@constants";

const mockRate = vi.fn();
const mockLabel = vi.fn();
const mockRatings = vi.fn();

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetRoleplayLabRunRatingsQuery: () => mockRatings(),
  useGetRoleplayLabRoleplaysQuery: () => ({
    data: {
      roleplays: [
        {
          code: "LAB-002",
          focusSkills: [
            {
              code: "MS-08",
              behaviours: [
                { id: "MS-08.B1", text: "Asks how it affects their days" },
                { id: "MS-08.U1", text: "Criticises how they cope" },
              ],
            },
          ],
        },
      ],
    },
  }),
  useRateRoleplayLabLineMutation: () => [mockRate, { isLoading: false }],
  useLabelRoleplayLabTurnMutation: () => [mockLabel, { isLoading: false }],
}));

import { LineRatingControls, RunRatingsProvider } from "../LineRating";

const character = {
  seq: 3,
  t: 7,
  speaker: "character" as const,
  text: "My manager called me in.",
  interrupted: false,
};
const counselor = {
  seq: 2,
  t: 4,
  speaker: "player" as const,
  text: "What brings you here?",
  interrupted: false,
};

const renderLine = (line: typeof character | typeof counselor) =>
  render(
    <RunRatingsProvider runRef="LAB-002-R12" roleplayCode="LAB-002">
      <LineRatingControls line={line} />
    </RunRatingsProvider>,
  );

describe("LineRating", () => {
  beforeEach(() => {
    mockRate.mockReset().mockReturnValue({ unwrap: () => Promise.resolve({}) });
    mockLabel.mockReset().mockReturnValue({ unwrap: () => Promise.resolve({}) });
    mockRatings.mockReturnValue({ data: { ref: "LAB-002-R12", lines: [], turns: [] } });
  });

  it("rates a character line real in one click", async () => {
    renderLine(character);
    await userEvent.click(screen.getByRole("button", { name: "Real" }));
    expect(mockRate).toHaveBeenCalledWith({ ref: "LAB-002-R12", seq: 3, verdict: "real" });
  });

  it("asks why a line is not real, and a note for Other", async () => {
    renderLine(character);
    await userEvent.click(screen.getByRole("button", { name: "Not real" }));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getAllByText("Why not real?").length).toBeGreaterThan(1);
    await userEvent.click(screen.getByLabelText("Other"));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    // The legacy system's text area has its own (empty) live region, so find the message by its words.
    expect(screen.getByText(/Say what is wrong/)).toHaveAttribute("role", "alert");
    expect(mockRate).not.toHaveBeenCalled();
    await userEvent.click(screen.getByLabelText("Too polished"));
    await userEvent.type(screen.getByPlaceholderText(/What gave it away/), "a speech");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(mockRate).toHaveBeenCalledWith({
      ref: "LAB-002-R12",
      seq: 3,
      verdict: "not_real",
      reason: "too_polished",
      note: "a speech",
    });
  });

  it("shows everyone's counts, the viewer's own rating and an example line", () => {
    mockRatings.mockReturnValue({
      data: {
        ref: "LAB-002-R12",
        lines: [
          {
            seq: 3,
            real: 2,
            notReal: 0,
            reasons: {},
            golden: true,
            mine: { verdict: "real", reason: null, note: "" },
          },
        ],
        turns: [],
      },
    });
    renderLine(character);
    expect(screen.getByRole("button", { name: "Real" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("2 real")).toBeInTheDocument();
    expect(screen.getByText("Example line")).toBeInTheDocument();
  });

  it("labels a counselor turn with the roleplay's behaviours and the safety question", async () => {
    mockRatings.mockReturnValue({
      data: {
        ref: "LAB-002-R12",
        lines: [],
        turns: [
          { seq: 2, labelled: 1, staff: { "MS-08.B1": 1 }, observer: ["MS-08.B1"], mine: null },
        ],
      },
    });
    renderLine(counselor);
    expect(screen.getByText(/Labelled by 1 person · Observer: MS-08.B1/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Label skills" }));
    expect(screen.getByText("MS-07.B1")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("checkbox", { name: /MS-08.U1/ }));
    await userEvent.click(screen.getByRole("button", { name: "Save labels" }));
    expect(mockLabel).toHaveBeenCalledWith({
      ref: "LAB-002-R12",
      seq: 2,
      behaviours: ["MS-08.U1"],
    });
  });

  it("shows nothing outside a run review", () => {
    const { container } = render(<LineRatingControls line={character} />);
    expect(container).toBeEmptyDOMElement();
  });
});
