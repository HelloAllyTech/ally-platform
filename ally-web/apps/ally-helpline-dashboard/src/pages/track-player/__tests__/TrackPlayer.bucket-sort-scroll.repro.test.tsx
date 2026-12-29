import { vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { Provider } from "react-redux";
import { store } from "@store";
import { TrackPlayer } from "../TrackPlayer";
import * as api from "@api";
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

describe("TrackPlayer bucket sort scrolling", () => {
  it("wraps a bucket sort item without discussion in the shared scroll container", async () => {
    const bucketSortTrack = {
      ...mockTrackDetail,
      sections: [
        {
          ...mockTrackDetail.sections[0],
          items: [
            {
              ...mockTrackDetail.sections[0].items[0],
              type: TrackItemType.BUCKET_SORT,
              hasDiscussion: false,
            },
          ],
        },
      ],
    };

    (api.useGetLearnTrackDetailQuery as vi.Mock).mockReturnValue({
      data: bucketSortTrack,
      isError: false,
      refetch: vi.fn(),
    });
    (api.useStartTrackItemMutation as vi.Mock).mockReturnValue([
      vi.fn().mockReturnValue({
        unwrap: vi.fn().mockResolvedValue({
          type: TrackItemType.BUCKET_SORT,
          bucketSort: {
            intro: "Sort these items",
            answered: {},
            buckets: [
              { id: "bucket-a", label: "Bucket A" },
              { id: "bucket-b", label: "Bucket B" },
            ],
            items: [
              { id: "sort-1", text: "First choice" },
              { id: "sort-2", text: "Second choice" },
            ],
          },
          passScore: null,
          maxAttempts: null,
          attemptsUsed: 0,
          exhausted: false,
          nextRoundAt: null,
          completed: false,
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

    await waitFor(() => expect(screen.getByText("Sort these items")).toBeInTheDocument());
    expect(screen.getByTestId("track-item-scroll")).toBeInTheDocument();
  });
});
