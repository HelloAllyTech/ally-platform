import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { en } from "@constants";

const mocks = vi.hoisted(() => ({
  session: {
    id: "s1",
    status: "PLAN_READY",
    brief: { learners: { who: "Teachers" }, mode: "learning" },
    stillNeeded: [] as string[],
    plan: null as any,
    planVersion: 0,
    scenarioId: null,
  },
  approve: vi.fn(),
  play: vi.fn(),
  messages: [] as any[],
  send: vi.fn(),
  platformAdmin: false,
  streamOptions: null as any,
}));

vi.mock("../../../hooks/useIsPlatformAdmin", () => ({
  useIsPlatformAdmin: () => mocks.platformAdmin,
}));

vi.mock("@store", () => ({
  store: { dispatch: vi.fn(), getState: () => ({}), subscribe: vi.fn() },
}));
vi.mock("@api", () => ({
  useOpenRoleplayInterviewMutation: () => [
    () => ({ unwrap: () => Promise.resolve(mocks.session) }),
  ],
  useGetRoleplayInterviewMutation: () => [
    () => ({ unwrap: () => Promise.resolve({ session: mocks.session, messages: [] }) }),
  ],
  useApproveRoleplayInterviewMutation: () => [mocks.approve, { isLoading: false }],
  useEditRoleplayInterviewPlanStatesMutation: () => [vi.fn()],
  useLinkRoleplayInterviewMutation: () => [vi.fn()],
  useAbandonRoleplayInterviewMutation: () => [vi.fn()],
  useGetRoleplayInterviewStagesQuery: () => ({
    data: {
      staged: true,
      sessionStatus: "PLAN_READY",
      stages: [
        {
          id: "interview.skill",
          title: "Competency",
          group: "interview",
          status: "passed",
          why: "Competencies picked on the card: Active listening.",
          what: "The competencies it practises.",
          enteredAt: null,
          leftAt: null,
          checks: [],
          agents: [],
          events: [],
        },
      ],
    },
    isLoading: false,
    isError: false,
    refetch: vi.fn(),
  }),
  useGetCharactersQuery: () => ({
    data: {
      characters: [
        { id: "ch-77", name: "Gowramma", age: 52, gender: "female", profession: "Cook" },
      ],
      count: 1,
    },
    isFetching: false,
    isError: false,
  }),
  useGetCompetenciesQuery: () => ({
    data: {
      data: [
        { id: "comp-9", name: "Active listening", clusters: [{ id: "k1", name: "Core skills" }] },
        { id: "comp-mine", name: "My framing", isCustom: true },
      ],
      count: 2,
    },
    isFetching: false,
    isError: false,
  }),
  useGetCompetencyBehavioursQuery: () => ({
    data: { helpful: [{ id: "h1", name: "Reflects feelings" }], unhelpful: [] },
    isFetching: false,
  }),
  useGetAvailableLanguageVoicesQuery: () => ({
    data: [
      {
        language_id: 1,
        value: "en-IN",
        label: "English (India)",
        voices: [{ id: "v-en", name: "Anushka", gender: "female" }],
      },
      {
        language_id: 2,
        value: "hi-IN",
        label: "Hindi (India)",
        voices: [{ id: "v-hi", name: "Raju" }],
      },
    ],
  }),
}));
vi.mock("@hooks/useVoicePreview", () => ({
  useVoicePreview: () => ({
    playingVoiceId: null,
    isLoading: false,
    play: mocks.play,
    pause: vi.fn(),
  }),
}));
vi.mock("../../../hooks/useRoleplayInterviewStream", () => ({
  useRoleplayInterviewStream: (options: any) => ({
    ...((mocks.streamOptions = options), {}),
    messages: mocks.messages,
    isStreaming: false,
    send: mocks.send,
    stop: vi.fn(),
    hydrate: vi.fn(),
    reset: vi.fn(),
  }),
}));
vi.mock("../../agent-chat", () => ({
  // A question card: its first option, or the option the test names, picked by one button each.
  ChatMessage: ({ message, onAnswerQuestion }: any) =>
    message.question ? (
      <div>
        {message.question.options.map((o: any) => (
          <button
            key={o.id}
            type="button"
            onClick={() =>
              onAnswerQuestion({
                message: o.label,
                questionId: message.question.id,
                answer: { selectedOptionIds: [o.id] },
              })
            }
          >
            {`pick ${o.label}`}
          </button>
        ))}
      </div>
    ) : null,
  AgentReceipt: () => null,
  ChatComposer: () => <div>composer</div>,
}));

// eslint-disable-next-line import/first
import { pickOption } from "../../design-system-v2/adapters/__tests__/dsPick";
import { RoleplayInterviewPanel } from "../RoleplayInterviewPanel";

const plan = {
  version: 1,
  title: "Aarav: a quiet worry",
  characterSheet: { name: "Aarav", summary: "15", hides: "x", opensUpWhen: "y", speaks: "z" },
  moments: ["Mentions the notebook"],
  states: [{ name: "Guarded", guidelines: "Short answers" }],
  passCriteria: { helpful: ["Asks directly"], unhelpful: ["Lectures"], minScore: 50 },
  openingLine: "Leave me alone.",
  supports: { remindersEnabled: true },
};

beforeEach(() => {
  mocks.messages = [];
  mocks.send.mockReset();
  mocks.session.plan = null;
  mocks.session.status = "INTERVIEWING";
  mocks.approve.mockReset();
});

const renderPanel = async (onApproved = vi.fn()) => {
  await act(async () => {
    render(<RoleplayInterviewPanel onApproved={onApproved} />);
  });
  return onApproved;
};

describe("RoleplayInterviewPanel tabs", () => {
  const tabs = en.roleplayInterview.tabs;

  it("opens on Build (the chat) and shows the brief under Brief", async () => {
    await renderPanel();
    expect(screen.getByRole("tab", { name: tabs.build }).getAttribute("aria-selected")).toBe(
      "true",
    );
    expect(screen.getByText("composer")).toBeTruthy();
    await userEvent.click(screen.getByRole("tab", { name: new RegExp(tabs.brief) }));
    expect(screen.getByTestId("roleplay-brief")).toBeTruthy();
    expect(screen.getByText(tabs.noPlanYet)).toBeTruthy();
  });

  it("shows the Stages tab only to platform admins", async () => {
    mocks.platformAdmin = false;
    await renderPanel();
    expect(screen.queryByRole("tab", { name: tabs.stages })).toBeNull();
  });

  it("shows a platform admin each stage and why it passed", async () => {
    mocks.platformAdmin = true;
    try {
      await renderPanel();
      await userEvent.click(screen.getByRole("tab", { name: tabs.stages }));
      expect(screen.getByTestId("roleplay-interview-stages")).toBeTruthy();
      expect(screen.getByText("Competencies picked on the card: Active listening.")).toBeTruthy();
    } finally {
      mocks.platformAdmin = false;
    }
  });

  it("moves between tabs with the arrow keys", async () => {
    await renderPanel();
    act(() => screen.getByRole("tab", { name: tabs.build }).focus());
    await userEvent.keyboard("{ArrowRight}");
    expect(screen.getByTestId("roleplay-brief")).toBeTruthy();
  });

  it("points from the chat to the plan, and approves from either tab", async () => {
    mocks.session.plan = plan;
    mocks.session.planVersion = 1;
    mocks.session.status = "PLAN_READY";
    mocks.approve.mockReturnValue({
      unwrap: () =>
        Promise.resolve({
          session: { ...mocks.session, status: "APPROVED" },
          generation: { mode: "learning" },
        }),
    });
    const onApproved = await renderPanel();
    expect(screen.getByTestId("plan-notice").textContent).toContain(plan.title);
    fireEvent.click(screen.getByText(tabs.reviewPlan));
    expect(screen.getByTestId("roleplay-plan")).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByText(en.roleplayInterview.plan.approve));
    });
    expect(mocks.approve).toHaveBeenCalledWith({ id: "s1", planVersion: 1 });
    expect(onApproved).toHaveBeenCalledWith({ mode: "learning" }, "s1", {});
  });

  it("keeps the plan in view when the brief changes, marked out of date only when it went stale", async () => {
    mocks.session.plan = plan;
    mocks.session.planVersion = 1;
    mocks.session.status = "PLAN_READY";
    await renderPanel();
    fireEvent.click(screen.getByText(tabs.reviewPlan));
    // A note alone: the plan stays approvable.
    act(() => mocks.streamOptions.onBrief({ notes: ["rename a state"] }, [], false));
    expect(screen.getByTestId("roleplay-plan")).toBeTruthy();
    expect(screen.queryByTestId("plan-out-of-date")).toBeNull();
    // A real change: still shown, not approvable until a new plan (or the trainer's own edit).
    act(() => mocks.streamOptions.onBrief({ difficulty: "HARD" }, [], true));
    expect(screen.getByTestId("roleplay-plan")).toBeTruthy();
    expect(screen.getByTestId("plan-out-of-date")).toBeTruthy();
    const approve = screen
      .getAllByText(en.roleplayInterview.plan.approve)
      .map(node => node.closest("button")!);
    expect(approve.every(button => button.disabled)).toBe(true);
    // The agent's new plan replaces it, approvable again.
    act(() => mocks.streamOptions.onPlan({ ...plan, version: 2 }, 2));
    expect(screen.queryByTestId("plan-out-of-date")).toBeNull();
  });
});

describe("RoleplayInterviewPanel languages and voices", () => {
  it("starts from the agent's languages and hands the trainer's voices to the build", async () => {
    (mocks.session.brief as any).languages = [
      { languageId: "1", label: "English (India)", code: "en-IN" },
    ];
    mocks.session.plan = plan;
    mocks.session.planVersion = 1;
    mocks.session.status = "PLAN_READY";
    mocks.approve.mockReturnValue({
      unwrap: () => Promise.resolve({ session: mocks.session, generation: { mode: "learning" } }),
    });
    const onApproved = vi.fn();
    await act(async () => {
      render(<RoleplayInterviewPanel onApproved={onApproved} />);
    });
    await userEvent.click(screen.getByRole("tab", { name: /Brief/ }));
    expect(screen.getByLabelText("English (India)").getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByLabelText("Hindi (India)"));
    await pickOption(
      screen.getByLabelText(en.roleplayInterview.voices.voiceFor("Hindi (India)")),
      /Raju/,
    );
    fireEvent.click(screen.getByText(en.roleplayInterview.voices.play));
    expect(mocks.play).toHaveBeenCalledWith("v-hi");
    await act(async () => {
      fireEvent.click(screen.getByText(en.roleplayInterview.plan.approve));
    });
    expect(onApproved).toHaveBeenCalledWith({ mode: "learning" }, "s1", { "1": "", "2": "v-hi" });
    delete (mocks.session.brief as any).languages;
  });
});

describe("RoleplayInterviewPanel: the agent asks for languages and voices", () => {
  it("draws the language question as the picker and answers it with the languages", async () => {
    mocks.messages = [
      {
        id: "m1",
        role: "assistant",
        content: "Choose the languages the client speaks and a voice for each",
        question: {
          id: "q-lang",
          prompt: "Choose the languages the client speaks and a voice for each",
          kind: "multiSelect",
          field: "languageIds",
          options: [
            { id: "en", label: "English (India)", value: "1" },
            { id: "hi", label: "Hindi (India)", value: "2", recommended: true },
          ],
        },
      },
    ];
    await act(async () => {
      render(<RoleplayInterviewPanel onApproved={vi.fn()} />);
    });
    const card = screen.getByTestId("language-voice-question");
    // The recommended language starts ticked.
    expect(screen.getByLabelText("Hindi (India)").getAttribute("aria-checked")).toBe("true");
    await pickOption(
      screen.getByLabelText(en.roleplayInterview.voices.voiceFor("Hindi (India)")),
      /Raju/,
    );
    fireEvent.click(screen.getByText(en.roleplayInterview.voices.confirm));
    expect(card).toBeTruthy();
    expect(mocks.send).toHaveBeenCalledWith("Hindi (India)", {
      questionId: "q-lang",
      answer: { selectedOptionIds: ["hi"] },
    });
    // The voice is kept for the build: the Brief tab shows the same choice.
    await userEvent.click(screen.getByRole("tab", { name: /Brief/ }));
    expect(
      screen.getAllByLabelText(en.roleplayInterview.voices.voiceFor("Hindi (India)")).at(-1)
        ?.textContent,
    ).toContain("Raju");
  });
});

describe("RoleplayInterviewPanel character card", () => {
  const card = {
    id: "m1",
    role: "assistant",
    content: "",
    question: {
      id: "q-char",
      prompt: "Who should play the client?",
      kind: "singleSelect",
      field: "characterId",
      options: [
        { id: "ch-1", label: "Asha", value: "ch-1", recommended: true },
        { id: "browse", label: "Browse the Character Library", value: "browse" },
        { id: "new", label: "Create a new character", value: "new" },
      ],
    },
  };

  it("opens the library on Browse and answers the card with the character picked there", async () => {
    mocks.messages = [card];
    await renderPanel();
    fireEvent.click(screen.getByText("pick Browse the Character Library"));
    expect(mocks.send).not.toHaveBeenCalled();
    expect(screen.getByTestId("character-library-picker")).toBeTruthy();
    fireEvent.click(screen.getByText(en.roleplayInterview.library.use));
    expect(mocks.send).toHaveBeenCalledWith(en.roleplayInterview.library.chose("Gowramma"), {
      questionId: "q-char",
      answer: { selectedOptionIds: ["browse"], characterId: "ch-77" },
    });
    expect(screen.queryByTestId("character-library-picker")).toBeNull();
  });

  it("sends any other pick straight away", async () => {
    mocks.messages = [card];
    await renderPanel();
    fireEvent.click(screen.getByText("pick Asha"));
    expect(mocks.send).toHaveBeenCalledWith("Asha", {
      questionId: "q-char",
      answer: { selectedOptionIds: ["ch-1"] },
    });
    expect(screen.queryByTestId("character-library-picker")).toBeNull();
  });
});

describe("RoleplayInterviewPanel competency card", () => {
  const card = {
    id: "m2",
    role: "assistant",
    content: "",
    question: {
      id: "q-comp",
      prompt: "Which competency?",
      kind: "singleSelect",
      field: "competencyIds",
      options: [
        { id: "c1", label: "Empathy", value: "comp-1", recommended: true },
        { id: "browse", label: "Browse the competency library", value: "browse" },
        { id: "create", label: "Create a new competency", value: "create" },
      ],
    },
  };

  it("browses the library by cluster, shows behaviours, and answers with every pick", async () => {
    mocks.messages = [card];
    await renderPanel();
    fireEvent.click(screen.getByText("pick Browse the competency library"));
    expect(mocks.send).not.toHaveBeenCalled();
    const strings = en.roleplayInterview.competencies;
    expect(screen.getByText("Core skills")).toBeTruthy();
    expect(screen.getByText(strings.noCluster)).toBeTruthy();
    expect(screen.getByText(strings.yours)).toBeTruthy();
    fireEvent.click(screen.getAllByText(strings.showBehaviours)[0]);
    expect(screen.getByText("Reflects feelings")).toBeTruthy();
    // Two picked in the library go back together; nothing is sent until the trainer uses them.
    fireEvent.click(screen.getAllByText(strings.pick)[0]);
    fireEvent.click(screen.getAllByText(strings.pick)[0]);
    expect(mocks.send).not.toHaveBeenCalled();
    expect(screen.getByText(strings.pickedSummary(2, 5))).toBeTruthy();
    fireEvent.click(screen.getByText(strings.useSelected(2)));
    expect(mocks.send).toHaveBeenCalledWith(strings.chose(["Active listening", "My framing"]), {
      questionId: "q-comp",
      answer: { selectedOptionIds: ["browse"], competencyIds: ["comp-9", "comp-mine"] },
    });
  });

  it("opens the Competencies page for a new competency, and sends nothing", async () => {
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    mocks.messages = [card];
    await renderPanel();
    fireEvent.click(screen.getByText("pick Create a new competency"));
    expect(open).toHaveBeenCalledWith(
      expect.stringMatching(/\/competencies$/),
      "_blank",
      "noopener",
    );
    expect(mocks.send).not.toHaveBeenCalled();
    open.mockRestore();
  });
});
