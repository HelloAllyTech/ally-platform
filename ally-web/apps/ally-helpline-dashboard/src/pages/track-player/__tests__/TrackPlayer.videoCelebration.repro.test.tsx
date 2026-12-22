import { vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { Provider } from "react-redux";
import { store } from "@store";
import { TrackPlayer } from "../TrackPlayer";
import * as api from "@api";
import { ANALYTICS_EVENTS, ANALYTICS_PROPS } from "@constants/analyticsEvents";
import { TrackDetail, TrackItemStatus, TrackItemType } from "@types";

// The quiz player fires confetti on a pass; jsdom has no canvas context,
// so the real module throws inside a requestAnimationFrame callback.
vi.mock("canvas-confetti", () => ({ default: vi.fn() }));

const mockTrack = vi.hoisted(() => vi.fn());
vi.mock("@hooks", async () => ({
  ...(await vi.importActual<typeof import("@hooks")>("@hooks")),
  useAnalytics: () => ({ track: mockTrack }),
}));

vi.mock("@api", async () => {
  const actual = await vi.importActual<typeof api>("@api");
  return {
    ...actual,
    useMarkArticleReadMutation: vi.fn(actual.useMarkArticleReadMutation),
    useGetLearnTrackDetailQuery: vi.fn(),
    useStartTrackItemMutation: vi.fn(),
    useSubmitQuizAttemptMutation: vi.fn(),
    useGetCourseDiscussionQuery: vi.fn(),
  };
});

const mockTrackDetail: TrackDetail = {
  id: "track1",
  title: "Test Track",
  description: "Test Track Description",
  coverImageUrl: null,
  status: "IN_PROGRESS",
  totalItems: 1,
  simulationsCount: 0,
  estimatedDurationMinutes: 10,
  enrolled: true,
  trackEnrollmentId: "enroll1",
  completedItems: 0,
  completedAt: null,
  sections: [
    {
      id: "section1",
      title: "Test Section",
      description: "Test Section Description",
      order: 1,
      items: [
        {
          id: "item1",
          type: TrackItemType.ARTICLE,
          order: 1,
          title: "Test Item Title",
          description: "Test Item Description",
          scenarioId: null,
          caseId: null,
          completionCriteria: null,
          contentMeta: null,
          status: TrackItemStatus.UNLOCKED,
          startedAt: null,
          completedAt: null,
          score: null,
          attemptCount: null,
          maxWatchedPct: null,
        },
      ],
    },
  ],
};

// RTK Query's trigger returns a thenable carrying `unwrap()` synchronously —
// the player calls `startTrackItem(...).unwrap()`, so the trigger itself must
// not be a bare promise or the item falls into its load-error state.
const mockStartTrackItemMutation = [
  vi.fn().mockReturnValue({
    unwrap: vi.fn().mockResolvedValue({
      type: TrackItemType.ARTICLE,
      html: "<p>Hello</p>",
    }),
  }),
];

const mockVideoPlayer = vi.hoisted(() => vi.fn());
vi.mock("../components/players/VideoItemPlayer", () => ({
  VideoItemPlayer: (props: unknown) => {
    mockVideoPlayer(props);
    return <div data-testid="video-player" />;
  },
}));

describe("TrackPlayer video completion celebration wiring", () => {
  it("passes its completion handler into video items so section or track completion can open the overlay", async () => {
    (api.useGetLearnTrackDetailQuery as vi.Mock).mockReturnValue({
      data: {
        ...mockTrackDetail,
        sections: [
          {
            ...mockTrackDetail.sections[0],
            items: [
              {
                ...mockTrackDetail.sections[0].items[0],
                type: TrackItemType.VIDEO,
              },
            ],
          },
        ],
      },
      isError: false,
      refetch: vi.fn(),
    });
    (api.useStartTrackItemMutation as vi.Mock).mockReturnValue([
      vi.fn().mockReturnValue({
        unwrap: vi.fn().mockResolvedValue({
          type: TrackItemType.VIDEO,
          source: "loom",
          videoUrl: "https://www.loom.com/share/test",
          requiredWatchPct: 100,
          durationSeconds: 10,
          maxWatchedPct: 0,
          interjections: [],
        }),
      }),
    ]);

    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={["/track/track1/item1"]}>
          <Routes>
            <Route path="/track/:trackId/:itemId" element={<TrackPlayer />} />
          </Routes>
        </MemoryRouter>
      </Provider>,
    );

    await screen.findByTestId("video-player");
    expect(mockVideoPlayer).toHaveBeenCalledWith(
      expect.objectContaining({
        onCompleted: expect.any(Function),
      }),
    );
  });
});
