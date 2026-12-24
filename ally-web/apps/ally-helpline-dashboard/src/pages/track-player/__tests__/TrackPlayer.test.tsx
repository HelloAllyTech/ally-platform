import { vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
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

describe("TrackPlayer", () => {
  it("shows the item title and description in the header without hiding the player footer", async () => {
    (api.useGetLearnTrackDetailQuery as vi.Mock).mockReturnValue({
      data: mockTrackDetail,
      isError: false,
      refetch: vi.fn(),
    });
    (api.useStartTrackItemMutation as vi.Mock).mockReturnValue(mockStartTrackItemMutation);

    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={["/track/track1/item1"]}>
          <Routes>
            <Route path="/track/:trackId/:itemId" element={<TrackPlayer />} />
          </Routes>
        </MemoryRouter>
      </Provider>,
    );

    expect(screen.getByRole("heading", { level: 1, name: "Test Item Title" })).toBeInTheDocument();
    expect(screen.getByText("Test Item Description")).toBeInTheDocument();
    // The section title stays as the eyebrow above the item title.
    expect(screen.getByText("Test Section")).toBeInTheDocument();

    // The header must not displace the player: the article's bottom bar
    // (its completion control) is still rendered once the item loads. jsdom
    // has no scroll extent, so the short-article path makes it "Mark as read".
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Mark as read" })).toBeInTheDocument(),
    );
  });

  it("never starts the item frame hidden, so a stalled animation cannot leave a blank page", async () => {
    (api.useGetLearnTrackDetailQuery as vi.Mock).mockReturnValue({
      data: mockTrackDetail,
      isError: false,
      refetch: vi.fn(),
    });
    (api.useStartTrackItemMutation as vi.Mock).mockReturnValue(mockStartTrackItemMutation);

    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={["/track/track1/item1"]}>
          <Routes>
            <Route path="/track/:trackId/:itemId" element={<TrackPlayer />} />
          </Routes>
        </MemoryRouter>
      </Provider>,
    );

    // Read synchronously, before any animation frame can run: the frame's
    // starting style is what a learner sees if the animation never does.
    const frame = screen.getByTestId("track-item-frame");
    expect(frame.style.opacity).not.toBe("0");
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Mark as read" })).toBeInTheDocument(),
    );
  });

  describe("section analytics", () => {
    const twoSections = (): TrackDetail => ({
      ...mockTrackDetail,
      sections: [
        {
          ...mockTrackDetail.sections[0],
          id: "s-a",
          order: 1,
          items: [
            { ...mockTrackDetail.sections[0].items[0], id: "a1", order: 1 },
            { ...mockTrackDetail.sections[0].items[0], id: "a2", order: 2 },
          ],
        },
        {
          ...mockTrackDetail.sections[0],
          id: "s-b",
          order: 2,
          items: [{ ...mockTrackDetail.sections[0].items[0], id: "b1", order: 1 }],
        },
      ],
    });

    const renderAt = (itemId: string) => {
      (api.useGetLearnTrackDetailQuery as vi.Mock).mockReturnValue({
        data: twoSections(),
        isError: false,
        refetch: vi.fn(),
      });
      (api.useStartTrackItemMutation as vi.Mock).mockReturnValue(mockStartTrackItemMutation);
      mockTrack.mockClear();
      render(
        <Provider store={store}>
          <MemoryRouter initialEntries={[`/track/track1/${itemId}`]}>
            <Routes>
              <Route path="/track/:trackId/:itemId" element={<TrackPlayer />} />
            </Routes>
          </MemoryRouter>
        </Provider>,
      );
    };

    it("reports entering a section, with the course, section and its position", async () => {
      renderAt("b1");
      await waitFor(() =>
        expect(mockTrack).toHaveBeenCalledWith(ANALYTICS_EVENTS.COURSE_SECTION_OPENED, {
          [ANALYTICS_PROPS.COURSE_ID]: "track1",
          [ANALYTICS_PROPS.SECTION_ID]: "s-b",
          [ANALYTICS_PROPS.SECTION_INDEX]: 1,
        }),
      );
    });

    it("reports the first item of a section starting, once it has loaded", async () => {
      renderAt("a1");
      await waitFor(() =>
        expect(mockTrack).toHaveBeenCalledWith(ANALYTICS_EVENTS.COURSE_SECTION_FIRST_ITEM_STARTED, {
          [ANALYTICS_PROPS.COURSE_ID]: "track1",
          [ANALYTICS_PROPS.SECTION_ID]: "s-a",
          [ANALYTICS_PROPS.SECTION_INDEX]: 0,
          [ANALYTICS_PROPS.ITEM_ID]: "a1",
          [ANALYTICS_PROPS.ITEM_TYPE]: "ARTICLE",
        }),
      );
    });

    it("does not report a later item as the section's first", async () => {
      renderAt("a2");
      await screen.findByRole("button", { name: "Mark as read" });
      expect(mockTrack).toHaveBeenCalledWith(
        ANALYTICS_EVENTS.COURSE_SECTION_OPENED,
        expect.objectContaining({ [ANALYTICS_PROPS.SECTION_ID]: "s-a" }),
      );
      expect(mockTrack).not.toHaveBeenCalledWith(
        ANALYTICS_EVENTS.COURSE_SECTION_FIRST_ITEM_STARTED,
        expect.anything(),
      );
    });
  });

  it("shows the discussion thread below the content when hasDiscussion is true", async () => {
    const mockTrackWithDiscussion = {
      ...mockTrackDetail,
      sections: [
        {
          ...mockTrackDetail.sections[0],
          items: [{ ...mockTrackDetail.sections[0].items[0], hasDiscussion: true }],
        },
      ],
    };
    (api.useGetLearnTrackDetailQuery as vi.Mock).mockReturnValue({
      data: mockTrackWithDiscussion,
      isError: false,
      refetch: vi.fn(),
    });
    (api.useStartTrackItemMutation as vi.Mock).mockReturnValue(mockStartTrackItemMutation);
    (api.useGetCourseDiscussionQuery as vi.Mock).mockReturnValue({
      data: {
        enabled: true,
        isLocked: false,
        postCount: 0,
        posts: [],
        viewer: { canPost: true, maxLength: 1000, canModerate: false },
      },
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    });

    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={["/track/track1/item1"]}>
          <Routes>
            <Route path="/track/:trackId/:itemId" element={<TrackPlayer />} />
          </Routes>
        </MemoryRouter>
      </Provider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("discussion-thread")).toBeInTheDocument();
    });

    const scrollContainer = screen.getByTestId("track-item-scroll");
    // The bug is that the first child of the scroll container has h-full
    expect(scrollContainer.firstChild).not.toHaveClass("h-full");
  });

  it("defers the track-complete celebration when the last item has a discussion", async () => {
    const mockTrackWithDiscussion = {
      ...mockTrackDetail,
      sections: [
        {
          ...mockTrackDetail.sections[0],
          items: [
            {
              ...mockTrackDetail.sections[0].items[0],
              type: TrackItemType.QUIZ,
              hasDiscussion: true,
            },
          ],
        },
      ],
    };
    (api.useGetLearnTrackDetailQuery as vi.Mock).mockReturnValue({
      data: mockTrackWithDiscussion,
      isError: false,
      refetch: vi.fn(),
    });

    const mockSubmitQuizAttempt = vi.fn().mockReturnValue({
      unwrap: vi.fn().mockResolvedValue({
        attemptId: "attempt1",
        attemptNumber: 1,
        status: "GRADED",
        scorePct: 100,
        passed: true,
        passScore: 80,
        attemptsUsed: 1,
        maxAttempts: null,
        questions: [{ questionId: "q1-1", correct: true, graded: true }],
        itemCompleted: true,
        unlockedItemIds: [],
        sectionCompleted: true,
        trackCompleted: true,
      }),
    });
    (api.useStartTrackItemMutation as vi.Mock).mockReturnValue([
      vi.fn().mockReturnValue({
        unwrap: vi.fn().mockResolvedValue({
          type: TrackItemType.QUIZ,
          quiz: {
            settings: { passScore: 80, maxAttempts: null, showExplanations: "always" },
            totalPoints: 1,
            questions: [
              {
                id: "q1-1",
                type: "true_false",
                prompt: "Is this a test?",
                points: 1,
                graded: true,
              },
            ],
          },
          attemptsUsed: 0,
          maxAttempts: null,
        }),
      }),
    ]);
    (api.useSubmitQuizAttemptMutation as vi.Mock).mockReturnValue([
      mockSubmitQuizAttempt,
      { isLoading: false },
    ]);
    (api.useGetCourseDiscussionQuery as vi.Mock).mockReturnValue({
      data: {
        enabled: true,
        isLocked: false,
        postCount: 0,
        posts: [],
        viewer: { canPost: true, maxLength: 1000, canModerate: false },
      },
      isLoading: false,
      isError: false,
      refetch: vi.fn(),
    });

    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={["/track/track1/item1"]}>
          <Routes>
            <Route path="/track/:trackId/:itemId" element={<TrackPlayer />} />
          </Routes>
        </MemoryRouter>
      </Provider>,
    );

    // 1. Start the quiz from its intro card.
    const startButton = await screen.findByRole("button", { name: "Start quiz" });
    fireEvent.click(startButton);

    // 2. Answer the only question and submit the attempt.
    fireEvent.click(await screen.findByRole("radio", { name: "True" }));
    fireEvent.click(screen.getByRole("button", { name: "Submit quiz" }));

    // 3. The results screen is shown, but the course-complete overlay is
    //    held back so the learner can still reach the discussion below.
    await screen.findByText("Passed");
    expect(mockSubmitQuizAttempt).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("heading", { name: "Course complete!" })).not.toBeInTheDocument();

    // 4. Next on the results screen (this is the last item, so the bottom
    //    nav reads "Finish" and the only "Next" is the quiz's) fires the
    //    deferred celebration.
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByRole("heading", { name: "Course complete!" })).toBeInTheDocument();
  });

  describe("scenario quiz", () => {
    const branchingTrack = {
      ...mockTrackDetail,
      sections: [
        {
          ...mockTrackDetail.sections[0],
          items: [
            { ...mockTrackDetail.sections[0].items[0], type: TrackItemType.BRANCHING_SCENARIO },
          ],
        },
      ],
    };
    const branchingPayload = (experience?: "CLASSIC" | "STORY") => ({
      type: TrackItemType.BRANCHING_SCENARIO,
      trackItemProgressId: "p1",
      experience,
      intro: null,
      startNodeId: "s",
      passScore: null,
      maxAttempts: null,
      attemptsUsed: 0,
      bestScore: null,
      completed: false,
      endingsReached: [],
      exhausted: false,
      nextRoundAt: null,
      recap: [],
      nodes: [
        {
          id: "s",
          text: "Scene one",
          image: { url: "https://x/y.png", alt: "A room" },
          choices: [{ id: "c1", text: "Go on", nextNodeId: "end" }],
        },
        { id: "end", text: "The end", outcome: "POSITIVE" },
      ],
    });
    const renderWith = (experience?: "CLASSIC" | "STORY") => {
      (api.useGetLearnTrackDetailQuery as vi.Mock).mockReturnValue({
        data: branchingTrack,
        isError: false,
        refetch: vi.fn(),
      });
      (api.useStartTrackItemMutation as vi.Mock).mockReturnValue([
        vi.fn().mockReturnValue({
          unwrap: vi.fn().mockResolvedValue(branchingPayload(experience)),
        }),
        { isLoading: false },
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
    };

    it("hides the course's bottom nav while a story scenario plays, keeping the close button", async () => {
      renderWith("STORY");
      await screen.findByTestId("branching-story");
      expect(screen.queryByRole("button", { name: "Previous" })).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Go on" })).toBeInTheDocument();
      expect(
        screen.getByRole("heading", { level: 1, name: "Test Item Title" }),
      ).toBeInTheDocument();
    });

    it("keeps the bottom nav for a classic scenario (and an old server sending no experience)", async () => {
      renderWith();
      await screen.findByText("Scene one");
      expect(screen.queryByTestId("branching-story")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Previous" })).toBeInTheDocument();
    });
  });

  describe("article reading experiences", () => {
    // Two articles, the second current, so the course nav has somewhere to go.
    const articleTrack = {
      ...mockTrackDetail,
      totalItems: 2,
      sections: [
        {
          ...mockTrackDetail.sections[0],
          items: [
            {
              ...mockTrackDetail.sections[0].items[0],
              id: "item0",
              title: "Earlier item",
              status: TrackItemStatus.COMPLETED,
            },
            { ...mockTrackDetail.sections[0].items[0], order: 2 },
          ],
        },
      ],
    };
    const startItem = vi.fn();
    const renderWith = (experience?: "CLASSIC" | "MAGAZINE" | "CARDS") => {
      (api.useGetLearnTrackDetailQuery as vi.Mock).mockReturnValue({
        data: articleTrack,
        isError: false,
        refetch: vi.fn(),
      });
      startItem.mockReset().mockReturnValue({
        unwrap: vi.fn().mockResolvedValue({
          type: TrackItemType.ARTICLE,
          trackItemProgressId: "p1",
          html: "<h2>Part one</h2><p>Hello</p>",
          minReadSeconds: 0,
          experience,
        }),
      });
      (api.useStartTrackItemMutation as vi.Mock).mockReturnValue([startItem]);
      render(
        <Provider store={store}>
          <MemoryRouter initialEntries={["/track/track1/item1"]}>
            <Routes>
              <Route path="/track/:trackId/:itemId" element={<TrackPlayer />} />
            </Routes>
          </MemoryRouter>
        </Provider>,
      );
    };

    it("hides the course's bottom nav under a cards article, which pages itself", async () => {
      renderWith("CARDS");
      await screen.findByTestId("article-cards");
      expect(screen.queryByRole("button", { name: "Previous" })).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Start reading/ })).toBeInTheDocument();
      // The top bar (close button, progress) stays; the cover card repeats the title.
      expect(screen.getByRole("button", { name: "Exit" })).toBeInTheDocument();
      expect(screen.getAllByRole("heading", { level: 1, name: "Test Item Title" })).toHaveLength(2);
    });

    it("leaves the arrow keys to the cards, not the course", async () => {
      renderWith("CARDS");
      await screen.findByTestId("article-cards");
      fireEvent.keyDown(window, { key: "ArrowLeft" });
      fireEvent.keyDown(window, { key: "ArrowRight" });
      await screen.findByText("Hello");
      expect(startItem).toHaveBeenCalledTimes(1);
      expect(startItem).toHaveBeenCalledWith({ itemId: "item1" });
    });

    it("moves on to the next item after Mark as read on a cards article", async () => {
      const twoItems = {
        ...articleTrack,
        sections: [
          {
            ...articleTrack.sections[0],
            items: [
              { ...mockTrackDetail.sections[0].items[0], id: "a", order: 1, title: "First" },
              { ...mockTrackDetail.sections[0].items[0], id: "b", order: 2, title: "Second" },
            ],
          },
        ],
      };
      // Marking read refetches the track on the server: item "a" comes back
      // COMPLETED, as a fresh object each time.
      let marked = false;
      (api.useGetLearnTrackDetailQuery as vi.Mock).mockImplementation(() => ({
        data: {
          ...twoItems,
          sections: [
            {
              ...twoItems.sections[0],
              items: twoItems.sections[0].items.map(item =>
                item.id === "a" && marked ? { ...item, status: TrackItemStatus.COMPLETED } : item,
              ),
            },
          ],
        },
        isError: false,
        refetch: vi.fn(),
      }));
      const start = vi.fn().mockImplementation(({ itemId }: { itemId: string }) => ({
        unwrap: vi.fn().mockResolvedValue({
          type: TrackItemType.ARTICLE,
          trackItemProgressId: `p-${itemId}`,
          html: `<h2>Part</h2><p>Body of ${itemId}</p>`,
          minReadSeconds: 0,
          experience: "CARDS",
        }),
      }));
      (api.useStartTrackItemMutation as vi.Mock).mockReturnValue([start]);
      (api.useMarkArticleReadMutation as vi.Mock).mockReturnValue([
        vi.fn().mockReturnValue({
          unwrap: vi.fn().mockImplementation(async () => {
            marked = true;
            return { completed: true, sectionCompleted: false };
          }),
        }),
        { isLoading: false },
      ]);
      render(
        <Provider store={store}>
          <MemoryRouter initialEntries={["/track/track1/a"]}>
            <Routes>
              <Route path="/track/:trackId/:itemId" element={<TrackPlayer />} />
              <Route path="/track/:trackId/item/:itemId" element={<TrackPlayer />} />
            </Routes>
          </MemoryRouter>
        </Provider>,
      );
      await screen.findByTestId("article-cards");
      fireEvent.click(screen.getByRole("button", { name: /Start reading/ }));
      fireEvent.click(await screen.findByRole("button", { name: "Mark as read" }));
      fireEvent.click(await screen.findByRole("button", { name: /Continue/ }));
      await waitFor(() => expect(start).toHaveBeenCalledWith({ itemId: "b" }));
      expect(await screen.findByTestId("article-cards")).toBeInTheDocument();
      expect(screen.getAllByText("Second").length).toBeGreaterThan(0);
    });

    it("keeps the bottom nav for magazine and classic articles", async () => {
      renderWith("MAGAZINE");
      await screen.findByTestId("article-magazine");
      expect(screen.getByRole("button", { name: "Previous" })).toBeInTheDocument();
    });
  });
});

describe("TrackPlayer on an item the course has not opened yet", () => {
  const base = mockTrackDetail.sections[0].items[0];
  const twoItemTrack = (lockedExtra: Record<string, unknown> = {}): TrackDetail => ({
    ...mockTrackDetail,
    totalItems: 2,
    sections: [
      {
        ...mockTrackDetail.sections[0],
        items: [
          { ...base, id: "item1", order: 1, title: "What to do when you're worried" },
          {
            ...base,
            id: "item2",
            order: 2,
            type: TrackItemType.QUIZ,
            title: "The five steps",
            status: TrackItemStatus.LOCKED,
            ...lockedExtra,
          },
        ],
      },
    ],
  });

  const startRejecting = (error: unknown) =>
    (api.useStartTrackItemMutation as vi.Mock).mockReturnValue([
      vi.fn().mockReturnValue({ unwrap: vi.fn().mockRejectedValue(error) }),
    ]);

  const lockedError = {
    status: 400,
    data: { message: "This component is locked. Complete the previous one to unlock it." },
  };

  const renderAt = (itemId: string) =>
    render(
      <Provider store={store}>
        <MemoryRouter initialEntries={[`/track/track1/${itemId}`]}>
          <Routes>
            <Route path="/track/:trackId/:itemId" element={<TrackPlayer />} />
          </Routes>
        </MemoryRouter>
      </Provider>,
    );

  it("says what to finish first and links to it, instead of a load error", async () => {
    const refetch = vi.fn();
    (api.useGetLearnTrackDetailQuery as vi.Mock).mockReturnValue({
      data: twoItemTrack(),
      isError: false,
      refetch,
    });
    startRejecting(lockedError);

    renderAt("item2");

    await waitFor(() => expect(screen.getByTestId("locked-item-notice")).toBeInTheDocument());
    expect(screen.getByText("This part isn't open yet")).toBeInTheDocument();
    expect(
      screen.getByText("Finish “What to do when you're worried” to unlock this"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Go to “What to do when you're worried”" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Could not load this item. Please try again.")).toBeNull();
    expect(refetch).toHaveBeenCalled();
  });

  it("uses the server's reason when it sent one", async () => {
    (api.useGetLearnTrackDetailQuery as vi.Mock).mockReturnValue({
      data: twoItemTrack({
        blockedBy: {
          itemId: "item1",
          title: "What to do when you're worried",
          type: "ARTICLE",
          reasons: [{ code: "KEEP_READING" }],
          action: "OPEN",
        },
      }),
      isError: false,
      refetch: vi.fn(),
    });
    startRejecting(lockedError);

    renderAt("item2");

    await waitFor(() =>
      expect(
        screen.getByText("“What to do when you're worried”: keep reading to finish it"),
      ).toBeInTheDocument(),
    );
  });

  it("keeps the load error and Retry for any other failure", async () => {
    (api.useGetLearnTrackDetailQuery as vi.Mock).mockReturnValue({
      data: twoItemTrack(),
      isError: false,
      refetch: vi.fn(),
    });
    startRejecting({ status: 500, data: { message: "boom" } });

    renderAt("item2");

    await waitFor(() =>
      expect(screen.getByText("Could not load this item. Please try again.")).toBeInTheDocument(),
    );
    expect(screen.queryByTestId("locked-item-notice")).toBeNull();
  });
});
