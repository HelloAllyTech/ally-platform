import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import { VisitorLanding } from "../VisitorLanding";

const mockUseGetPublicTrackOutlineQuery = vi.fn();

vi.mock("@api", () => ({
  useGetPublicTrackOutlineQuery: (args: unknown, opts: unknown) =>
    mockUseGetPublicTrackOutlineQuery(args, opts),
}));

vi.mock("@constants", async importOriginal => ({
  ...(await importOriginal<typeof import("@constants")>()),
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: "en" },
  }),
}));

describe("VisitorLanding rich-text course description", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders trainer-authored emphasis from the course description instead of showing HTML as plain text", () => {
    mockUseGetPublicTrackOutlineQuery.mockReturnValue({ data: {}, isLoading: false });

    render(
      <MemoryRouter>
        <VisitorLanding
          trackId="track-1"
          courseTitle="Course title"
          journey={
            {
              actions: { submitTurn: vi.fn() },
              session: { turn: "idle" },
              bootstrap: {
                course: {
                  description:
                    "<p><strong>Important</strong> first sentence.</p><p>Second sentence.</p>",
                  estimatedMinutes: 15,
                },
              },
              spine: { total: 4 },
            } as any
          }
        />
      </MemoryRouter>,
    );

    expect(screen.getByText("Important").tagName).toBe("STRONG");
  });
});
