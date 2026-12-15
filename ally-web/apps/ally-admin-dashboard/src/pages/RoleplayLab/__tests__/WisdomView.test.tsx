import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import "@constants";

const mockWisdom = vi.fn();

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetRoleplayLabWisdomQuery: () => mockWisdom(),
}));

import { WisdomView } from "../WisdomView";

const empty = {
  lessons: [],
  revisions: 0,
  variants: [],
  benchmarks: [],
  briefs: 0,
  failures: { window: { sinceDays: 180, failures: 0 }, kinds: {}, sharedCaseProposals: [] },
  goldSet: { turns: 0, behaviours: {} },
  calibration: { staffRatedLines: 0, judges: {} },
  counts: { ratings: 0, labels: 0 },
  goldenLines: [],
  failureKinds: { too_polished: "Too fluent, written or therapist-like for a caller" },
};

describe("WisdomView", () => {
  it("says what is empty and that the judges are uncalibrated", () => {
    mockWisdom.mockReturnValue({ data: empty, isLoading: false, isError: false });
    render(<WisdomView />);
    expect(screen.getByText(/No lessons yet/)).toBeInTheDocument();
    expect(screen.getByText(/every judge is uncalibrated/)).toBeInTheDocument();
    expect(screen.getByText(/No turns labelled yet/)).toBeInTheDocument();
  });

  it("shows lessons with confidence and re-check, failures, agreement and calibration", () => {
    mockWisdom.mockReturnValue({
      isLoading: false,
      isError: false,
      data: {
        ...empty,
        lessons: [
          {
            ref: "ING-005-L1",
            target: "ING-005",
            status: "active",
            title: "Open the first secret early",
            fields: { Do: "Set the first gate low" },
            confidence: 0.67,
            recheck: "newest supporting evidence is 120 days old",
            evidence: { for: 1, against: 0 },
            updatedAt: null,
          },
        ],
        failures: {
          window: { sinceDays: 180, failures: 3 },
          kinds: {
            too_polished: { total: 3, roleplays: { "LAB-001": 2, "LAB-002": 1 }, sources: {} },
          },
          sharedCaseProposals: [
            {
              ingredient: "ING-004",
              kind: "too_polished",
              failures: 3,
              roleplays: ["LAB-001", "LAB-002"],
              suggestedId: "ING-004-S-too_polished",
            },
          ],
        },
        goldSet: {
          turns: 12,
          behaviours: {
            "MS-02.B1": {
              both: 8,
              staffOnly: 1,
              otherOnly: 2,
              neither: 1,
              turns: 12,
              agreement: 0.75,
              kappa: 0.2,
              precision: 0.8,
              recall: 0.89,
              tooFew: false,
            },
          },
        },
        calibration: {
          staffRatedLines: 12,
          judges: {
            realism: {
              version: "v1",
              status: "uncalibrated",
              lines: 12,
              needed: 30,
              agreement: 0.83,
              kappa: 0.5,
              catchesNotReal: 0.6,
            },
          },
        },
      },
    });
    render(<WisdomView />);
    expect(screen.getByText("Open the first secret early")).toBeInTheDocument();
    expect(screen.getByText(/Confidence 67%/)).toBeInTheDocument();
    expect(screen.getByText(/Re-check: newest supporting evidence/)).toBeInTheDocument();
    expect(
      screen.getByText(/ING-004 · too_polished · 3 failures in LAB-001, LAB-002/),
    ).toBeInTheDocument();
    expect(screen.getByText("75%")).toBeInTheDocument();
    expect(screen.getByText(/Realism judge: uncalibrated \(12 of 30 lines\)/)).toBeInTheDocument();
  });

  it("offers to try again when it fails", () => {
    mockWisdom.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      refetch: vi.fn(),
    });
    render(<WisdomView />);
    expect(screen.getByRole("alert")).toHaveTextContent("didn't load");
  });
});
