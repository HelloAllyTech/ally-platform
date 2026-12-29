import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { pickOption } from "@src/test-utils/dsPick";
import { DEFAULT_ROLE_INSTRUCTION, en } from "@constants";

/**
 * The wizard's suggestions: actor ideas on the first step, a recommended mode, and what to review
 * once generation is done. Generation itself is covered in useAgentBuilderGeneration.test.tsx.
 */

const mocks = vi.hoisted(() => ({
  formValues: {} as Record<string, unknown>,
  setValue: vi.fn(),
  runMapping: vi.fn(),
  start: vi.fn(),
  generation: { phase: "idle", tasks: [] as unknown[], checks: [] as string[] },
  fetchDesign: vi.fn(),
  goals: {} as Record<string, unknown>,
  suggest: vi.fn(),
  fetchCharacter: vi.fn(),
  fetchBehaviours: vi.fn(),
  voiceChoice_: undefined as Record<string, string> | undefined,
  revisePlan: vi.fn(),
  generation_: null as any,
  enhance: vi.fn(),
  makeCover: vi.fn(),
  generateField: vi.fn(),
  warnings: [] as { id: string; name: string }[],
  mappedEvents: undefined as { data: unknown[] } | undefined,
  onAssessmentEvents: vi.fn(),
  saveCharacter: vi.fn(() => ({
    unwrap: () => Promise.resolve({ brief: { savedCharacter: { id: "c-1", name: "Arjun" } } }),
  })),
  catalog: [
    {
      language_id: 1,
      value: "en-IN",
      label: "English (India)",
      voices: [{ id: "v-en", name: "Anushka", gender: "female", provider: "SARVAM" }],
    },
    {
      language_id: 2,
      value: "kn-IN",
      label: "Kannada (India)",
      voices: [{ id: "v-kn", name: "Raju", gender: "male", provider: "ELEVENLABS" }],
    },
  ] as any[],
}));

vi.mock("@store", () => ({
  store: { dispatch: vi.fn(), getState: () => ({}), subscribe: vi.fn() },
}));

vi.mock("@icons", () => ({ CheckCircle: () => null, FailIcon: () => null }));

vi.mock("react-hook-form", () => ({
  useWatch: ({ name }: { name: string }) => mocks.formValues[name],
}));

vi.mock("../../competency", () => ({ Competency: () => <div>competency picker</div> }));

vi.mock("../../roleplay-interview", () => ({
  RoleplayInterviewPanel: ({ onApproved, onUseSteps }: any) => (
    <div data-testid="interview-panel">
      <button onClick={onUseSteps}>use steps</button>
      <button onClick={() => onApproved(mocks.generation_, "sess-1", mocks.voiceChoice_)}>
        approve plan
      </button>
    </div>
  ),
}));

vi.mock("@api", () => ({
  ROLEPLAY_MODES: ["learning", "practice", "performance", "pre_assessment", "post_assessment"],
  useGetAgentTestCasesQuery: () => mocks.goals,
  useGetAvailableLanguageVoicesQuery: () => ({ data: mocks.catalog }),
  useLazyGetRoleplayDesignQuery: () => [mocks.fetchDesign, { isFetching: false }],
  useSuggestAgentBuilderCharactersMutation: () => [mocks.suggest, { isLoading: false }],
  useLazyGetCharacterByIdQuery: () => [mocks.fetchCharacter, { isFetching: false }],
  useLazyGetCompetencyBehavioursQuery: () => [mocks.fetchBehaviours],
  useLinkRoleplayInterviewMutation: () => [vi.fn(() => ({ unwrap: () => Promise.resolve({}) }))],
  useSaveRoleplayInterviewCharacterMutation: () => [mocks.saveCharacter],
  useRevisePlanMutation: () => [mocks.revisePlan],
  useEnhanceFieldMutation: () => [mocks.enhance],
  useGetPromptsByTypeQuery: () => ({ data: [] }),
  useGenerateAgentBuilderFieldMutation: () => [mocks.generateField],
  useGetTriggerWarningsQuery: () => ({ data: mocks.warnings }),
  useGetMappedScenarioEventsQuery: () => ({ data: mocks.mappedEvents }),
}));

vi.mock("../../memories/useMemoriesAutoMap", () => ({
  promptUsesMemories: (_prompts: unknown, code?: string) =>
    code === "ally_ai_learn_system_main_agent_prompt_stage_director",
  useMapMemories: () => ({ runMapping: mocks.runMapping, isMapping: false }),
}));

vi.mock("../useCoverMaker", () => ({ useCoverMaker: () => mocks.makeCover }));
vi.mock("../useAgentBuilderGeneration", () => ({
  useAgentBuilderGeneration: () => ({
    ...mocks.generation,
    start: mocks.start,
    abort: vi.fn(),
    reset: vi.fn(),
    doneCount: 0,
    appliedCount: 0,
  }),
}));

// eslint-disable-next-line import/first
import { AgentBuilderCopilotWizard } from "../AgentBuilderCopilotWizard";

const form = () =>
  ({
    control: {},
    getValues: (key?: string) => (key ? mocks.formValues[key] : mocks.formValues),
    setValue: mocks.setValue,
  }) as any;

const strings = en.agentBuilderSuggestions;
const modeStrings = en.agentBuilderMode;

beforeEach(() => {
  vi.clearAllMocks();
  mocks.formValues = { competency: { name: "Assessment of Harm & Response Planning" } };
  mocks.generation = { phase: "idle", tasks: [], checks: [] };
  mocks.goals = {
    data: { data: [{ id: "g1", title: "Client deflects", tags: [] }] },
    isLoading: false,
    isError: false,
  };
  mocks.voiceChoice_ = undefined;
  mocks.fetchBehaviours.mockReturnValue({
    unwrap: () => Promise.resolve({ helpful: [], unhelpful: [] }),
  });
  mocks.suggest.mockReturnValue({
    unwrap: () =>
      Promise.resolve({ characters: [], recommendedId: null, reason: null, searchFailed: false }),
  });
  mocks.fetchDesign.mockReturnValue({
    unwrap: () =>
      Promise.resolve({
        mode: "learning",
        states: true,
        settings: {
          experienceMode: "FEEDBACK",
          remindersEnabled: true,
          currentState: true,
          supervisorNotesEnabled: true,
        },
      }),
  });
});

/** The chat box: the one textarea that is not the actor description. */
const chatBox = () =>
  screen
    .getAllByRole("textbox")
    .find(
      el => !(el.getAttribute("placeholder") ?? "").startsWith("Describe the client"),
    ) as HTMLElement;

describe("AgentBuilderCopilotWizard suggestions", () => {
  it("offers actor ideas that fill the description, and hides them once there is text", () => {
    render(<AgentBuilderCopilotWizard defaultFlow="steps" formMethods={form()} />);
    const idea = strings.ideas[0];
    fireEvent.click(screen.getByText(idea.label));
    expect((screen.getByPlaceholderText(/^Describe the client/) as HTMLTextAreaElement).value).toBe(
      idea.text,
    );
    expect(screen.queryByTestId("actor-ideas")).toBeNull();
  });

  it("pre-picks the recommended mode with its reason, then applies the chosen one", async () => {
    render(<AgentBuilderCopilotWizard defaultFlow="steps" formMethods={form()} />);
    fireEvent.change(screen.getByPlaceholderText(/^Describe the client/), {
      target: { value: "A cooperative student, the learner's first try" },
    });
    fireEvent.click(screen.getByText("Next"));
    fireEvent.click(screen.getByText("Next"));

    expect(screen.getByTestId("mode-reason").textContent).toContain(modeStrings.reasons.firstTry);
    expect(
      screen.getByRole("radio", { name: new RegExp(modeStrings.labels.learning) }),
    ).toBeChecked();
    expect(screen.getByText(modeStrings.recommended)).toBeTruthy();

    await act(async () => {
      fireEvent.click(screen.getByText("Next"));
    });
    expect(mocks.fetchDesign).toHaveBeenCalledWith("learning");
    expect(mocks.setValue).toHaveBeenCalledWith(
      "supervisorNotesEnabled",
      true,
      expect.objectContaining({ shouldDirty: true }),
    );
  });

  it("lists what to review once generation is done", async () => {
    mocks.generation = { phase: "done", tasks: [], checks: [] };
    render(<AgentBuilderCopilotWizard defaultFlow="steps" formMethods={form()} />);
    fireEvent.change(screen.getByPlaceholderText(/^Describe the client/), {
      target: { value: "Meera calls" },
    });
    fireEvent.click(screen.getByText("Next"));
    fireEvent.click(screen.getByText("Next"));
    await act(async () => {
      fireEvent.click(screen.getByText("Next"));
    });
    await act(async () => {
      fireEvent.click(screen.getByText("Next"));
    });
    await act(async () => {
      fireEvent.click(screen.getByText("Next"));
    });
    fireEvent.click(screen.getByText("Client deflects"));
    fireEvent.click(screen.getByText("Generate"));

    await waitFor(() => expect(screen.getByTestId("next-steps")).toBeTruthy());
    const text = screen.getByTestId("next-steps").textContent ?? "";
    expect(text).toContain(strings.next.noTitle);
    expect(text).toContain(strings.next.preview);
    expect(mocks.start).toHaveBeenCalledWith(
      expect.objectContaining({ roleplayMode: "learning", includeStates: true }),
    );
  });

  it("names what is still missing once generation is done", async () => {
    mocks.generation = {
      phase: "done",
      tasks: [
        {
          key: "role_instruction",
          label: "Role instruction",
          status: "done",
          problems: ["ends mid-sentence"],
        },
      ],
      checks: [],
      missing: ["Opening dialogues (Hindi): 1 of 3", "Voice (Hindi): none"],
    };
    render(<AgentBuilderCopilotWizard defaultFlow="steps" formMethods={form()} />);
    fireEvent.change(screen.getByPlaceholderText(/^Describe the client/), {
      target: { value: "Meera calls" },
    });
    fireEvent.click(screen.getByText("Next"));
    fireEvent.click(screen.getByText("Next"));
    await act(async () => {
      fireEvent.click(screen.getByText("Next"));
    });
    await act(async () => {
      fireEvent.click(screen.getByText("Next"));
    });
    await act(async () => {
      fireEvent.click(screen.getByText("Next"));
    });
    fireEvent.click(screen.getByText("Client deflects"));
    fireEvent.click(screen.getByText("Generate"));

    await waitFor(() => expect(screen.getByTestId("completeness-check")).toBeTruthy());
    const text = screen.getByTestId("completeness-check").textContent ?? "";
    expect(text).toContain("Opening dialogues (Hindi): 1 of 3");
    expect(text).toContain("Voice (Hindi): none");
    expect(screen.getByText("· needs a look: ends mid-sentence")).toBeTruthy();
  });

  it("goes on without test cases when they can't be listed", async () => {
    mocks.goals = { data: undefined, isLoading: false, isError: true };
    render(<AgentBuilderCopilotWizard defaultFlow="steps" formMethods={form()} />);
    fireEvent.change(screen.getByPlaceholderText(/^Describe the client/), {
      target: { value: "Meera calls" },
    });
    fireEvent.click(screen.getByText("Next"));
    fireEvent.click(screen.getByText("Next"));
    await act(async () => {
      fireEvent.click(screen.getByText("Next"));
    });
    await act(async () => {
      fireEvent.click(screen.getByText("Next"));
    });

    await act(async () => {
      fireEvent.click(screen.getByText("Next"));
    });
    expect(screen.getByText(modeStrings.goalsUnavailable)).toBeTruthy();
    fireEvent.click(screen.getByText("Generate"));
    expect(mocks.start).toHaveBeenCalledWith(expect.objectContaining({ agentTestCases: "" }));
  });
});

describe("AgentBuilderCopilotWizard on a roleplay built without it", () => {
  const send = async (text: string) => {
    fireEvent.change(chatBox(), { target: { value: text } });
    await act(async () => {
      fireEvent.click(screen.getByText(en.agentBuilderChatBox.send));
    });
  };

  beforeEach(() => {
    mocks.goals = { data: { data: [] }, isLoading: false, isError: false };
    mocks.generation = { phase: "idle", tasks: [], checks: [] };
  });

  it("carries on from the built fields instead of starting a new interview", async () => {
    mocks.formValues = {
      ...mocks.formValues,
      title: "Arjun, laid off",
      prompt: "You are Arjun, in a live phone call with a counselor.",
      openingStatements: "Hi... is this the helpline?",
    };
    mocks.revisePlan.mockReturnValue({
      unwrap: () =>
        Promise.resolve({
          fields: [{ id: "openingStatements", change: "Warmer." }],
          reply: "I'll make the opening line warmer.",
        }),
    });
    mocks.enhance.mockImplementation(({ fieldName }: any) => ({
      unwrap: () => Promise.resolve({ fieldName, content: "Hello... is this the helpline?" }),
    }));
    render(
      <AgentBuilderCopilotWizard
        formMethods={form()}
        scenarioId={42}
        convertedFromLabCode="LAB-002"
      />,
    );

    expect(screen.queryByTestId("interview-panel")).toBeNull();
    const note = screen.getByTestId("continue-built").textContent ?? "";
    expect(note).toContain("Arjun, laid off");
    expect(note).toContain("LAB-002");

    await send("make the opening line warmer");
    await waitFor(() =>
      expect(screen.getByText("I'll make the opening line warmer.")).toBeTruthy(),
    );
    expect(mocks.revisePlan.mock.calls[0][0].instruction).toBe("make the opening line warmer");
  });

  it("offers what the built roleplay lacks, one click each", async () => {
    const carry = en.agentBuilderCarryOn;
    mocks.formValues = {
      ...mocks.formValues,
      title: "Rohan, trading stress",
      name: "Rohan",
      gender: "male",
      prompt: "You are Rohan, 34, a software engineer in Bengaluru.",
      characterProfileText: "Rohan, 34",
      openingStatements: "Hello? I can't sleep.",
      languageVoices: { "1": "v-en" },
    };
    mocks.enhance.mockImplementation(({ fieldName, translateTo }: any) => ({
      unwrap: () =>
        Promise.resolve(
          translateTo
            ? {
                fieldName,
                content: "Hello? I can't sleep.",
                translations: { "2": "ಹಲೋ? ನನಗೆ ನಿದ್ರೆ ಬರುತ್ತಿಲ್ಲ." },
              }
            : { fieldName, content: "Rohan is 34 and works in Bengaluru." },
        ),
    }));
    render(
      <AgentBuilderCopilotWizard
        formMethods={form()}
        scenarioId={12}
        convertedFromLabCode="LAB-025"
      />,
    );

    expect(screen.getByTestId("carry-on-languages").textContent).toContain(
      carry.languagesQuestion("English (India)"),
    );
    await act(async () => {
      fireEvent.click(screen.getByText(carry.addLanguage("Kannada (India)")));
    });
    expect(mocks.setValue).toHaveBeenCalledWith(
      "languageVoices",
      { "1": "v-en", "2": "v-kn" },
      { shouldDirty: true },
    );
    // Studio never translates opening lines, so the new language gets its own.
    expect(mocks.enhance.mock.calls[0][0]).toMatchObject({
      fieldName: "openingStatements",
      translateTo: [{ languageId: "2", languageCode: "kn-IN" }],
    });
    expect(mocks.setValue).toHaveBeenCalledWith(
      "translationOpeningStatements",
      { "2": ["ಹಲೋ? ನನಗೆ ನಿದ್ರೆ ಬರುತ್ತಿಲ್ಲ."] },
      { shouldDirty: true },
    );

    await act(async () => {
      fireEvent.click(screen.getByText(carry.backstory));
    });
    const call = mocks.enhance.mock.calls[1][0];
    expect(call.fieldName).toBe("characterProfileText");
    expect(call.guidance).toContain("You are Rohan, 34");
    expect(mocks.setValue).toHaveBeenCalledWith(
      "characterProfileText",
      "Rohan is 34 and works in Bengaluru.",
      { shouldDirty: true },
    );

    // The form keeps opening lines as one newline-joined text; a list there saved as nothing.
    mocks.enhance.mockImplementation(() => ({
      unwrap: () =>
        Promise.resolve({
          content: "Hello? I can't sleep.\n\nHi... is this the helpline?\nSorry, it's late.",
        }),
    }));
    await act(async () => {
      fireEvent.click(screen.getByText(carry.openingLines));
    });
    expect(mocks.setValue).toHaveBeenCalledWith(
      "openingStatements",
      "Hello? I can't sleep.\nHi... is this the helpline?\nSorry, it's late.",
      { shouldDirty: true },
    );
  });

  it("writes sample lines in the language asked, and offers profession and location only once", async () => {
    const carry = en.agentBuilderCarryOn;
    mocks.formValues = {
      ...mocks.formValues,
      title: "Rohan, trading stress",
      name: "Rohan",
      gender: "male",
      prompt: "You are Rohan, 34.",
      characterProfileText: "x".repeat(400),
      openingStatements: "one\ntwo\nthree",
      languageVoices: { "1": "v-en", "2": "v-kn" },
      linguisticStyleSamples: {},
    };
    let kannadaAsked = 0;
    mocks.enhance.mockImplementation(({ fieldName, fieldLabel }: any) => ({
      unwrap: () =>
        Promise.resolve(
          fieldName === "characterDetails"
            ? { content: JSON.stringify({ name: "Rohan" }) }
            : fieldLabel?.includes("Kannada")
              ? // First in Hindi's script (as a Hindi-speaking client's instruction pulls it), then right.
                { content: kannadaAsked++ ? "ಒಂದು\nಎರಡು loan\nಮೂರು\nನಾಲ್ಕು\nಐದು\nಆರು" : "एक\nदो" }
              : { content: "a\nb\nc\nd\ne\nf\ng" },
        ),
    }));
    render(<AgentBuilderCopilotWizard formMethods={form()} scenarioId={12} />);

    await act(async () => {
      fireEvent.click(screen.getByText(carry.styleSamples("Rohan")));
    });
    const kannada = mocks.enhance.mock.calls.filter(([r]: any) =>
      r.fieldLabel?.includes("Kannada"),
    );
    // As plain text named for its language: the samples prompt keeps its input's language.
    expect(kannada[0][0]).toMatchObject({ fieldName: "text" });
    expect(kannada[0][0].guidance).toContain("in Kannada (India)");
    expect(kannada[0][0].guidance).toContain("Kannada script");
    // The Hindi-script answer is not kept: asked once more, told why.
    expect(kannada).toHaveLength(2);
    expect(kannada[1][0].guidance).toContain(
      en.agentBuilderCarryOn.guidance.wrongScript("Kannada"),
    );
    const samples = mocks.setValue.mock.calls.filter(
      ([id]: any) => id === "linguisticStyleSamples",
    );
    expect(samples.length).toBe(2);
    const written = Object.assign({}, ...samples.map(([, value]: any) => value));
    expect(written["1"]).toHaveLength(5);
    // English words the client mixes in may stay in Latin letters.
    expect(written["2"]).toEqual(["ಒಂದು", "ಎರಡು loan", "ಮೂರು", "ನಾಲ್ಕು", "ಐದು"]);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: carry.details }));
    });
    // The role instruction did not say them: not offered again.
    expect(screen.queryByRole("button", { name: carry.details })).toBeNull();
  });

  it("adds thinking fillers per language and reminders the learner sees, without the client's secrets", async () => {
    const carry = en.agentBuilderCarryOn;
    mocks.formValues = {
      ...mocks.formValues,
      title: "Rohan, trading stress",
      description: "Rohan calls at 1 am about sleep.",
      agentBuilderDescription: "A man calls a helpline at night.",
      name: "Rohan",
      gender: "male",
      prompt: "You are Rohan. SECRET: you lost 6 lakh in trading.",
      characterProfileText: "x".repeat(400),
      openingStatements: "one\ntwo\nthree",
      translationOpeningStatements: { "2": ["ನಮಸ್ಕಾರ", "ಎರಡು"] },
      languageVoices: { "1": "v-en", "2": "v-kn" },
      linguisticStyleSamples: { "1": ["a"], "2": ["b"] },
      profession: "engineer",
      currentLocation: "Bengaluru",
    };
    mocks.enhance.mockImplementation(({ fieldName, translateTo }: any) => ({
      unwrap: () =>
        Promise.resolve(
          fieldName === "reminders"
            ? {
                content: "Ask before advising\nReflect feelings",
                translations: translateTo ? { "2": "ಸಲಹೆ ಕೊಡುವ ಮೊದಲು ಕೇಳಿ" } : undefined,
              }
            : { content: "Hmm...\nhmm\nWell\nಹ್ಮ್…\n...ಸರಿ ಸರಿ\n" },
        ),
    }));
    render(<AgentBuilderCopilotWizard formMethods={form()} scenarioId={12} />);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: carry.fillers }));
    });
    const fillerCalls = mocks.enhance.mock.calls.map(([r]: any) => r);
    expect(fillerCalls.map((r: any) => r.fieldLabel)).toEqual([
      carry.fillersLabel("English (India)"),
      carry.fillersLabel("Kannada (India)"),
    ]);
    // Indian-language voices spell Latin letters out: the fillers are asked in the language's script.
    expect(fillerCalls[1].guidance).toContain("Kannada script only");
    expect(fillerCalls[0].guidance).toContain("Latin letters");
    // The prompt keeps the script of what it is given: each language gets a line in its own.
    expect(fillerCalls.map((r: any) => r.currentValue)).toEqual(["one", "ನಮಸ್ಕಾರ"]);
    const fillers = mocks.setValue.mock.calls.filter(([id]: any) => id === "allowedFillerWords");
    const saved = Object.assign({}, ...fillers.map(([, value]: any) => value));
    // Each voice keeps only fillers in its own script: English drops the Kannada ones too.
    expect(saved["1"]).toEqual(["Hmm", "Well"]);
    // The Kannada voice would spell "Hmm" out letter by letter, so only Kannada script is kept.
    expect(saved["2"]).toEqual(["ಹ್ಮ್", "ಸರಿ ಸರಿ"]);

    mocks.enhance.mockClear();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: carry.reminders }));
    });
    const reminder = mocks.enhance.mock.calls[0][0];
    expect(reminder.fieldName).toBe("reminders");
    expect(reminder.guidance).toContain("A man calls a helpline at night.");
    expect(reminder.guidance).not.toContain("SECRET");
    expect(reminder.translateTo).toEqual([{ languageId: "2", languageCode: "kn-IN" }]);
    expect(mocks.setValue).toHaveBeenCalledWith(
      "reminders",
      "Ask before advising\nReflect feelings",
      { shouldDirty: true },
    );
    expect(mocks.setValue).toHaveBeenCalledWith(
      "translationReminders",
      { "2": "ಸಲಹೆ ಕೊಡುವ ಮೊದಲು ಕೇಳಿ" },
      { shouldDirty: true },
    );
    expect(mocks.setValue).toHaveBeenCalledWith("remindersEnabled", true, { shouldDirty: true });
  });

  it("makes a cover image from the roleplay and its persona, and says why when it can't", async () => {
    const carry = en.agentBuilderCarryOn;
    mocks.formValues = {
      ...mocks.formValues,
      title: "Deepa, a night call",
      description: "<p>Deepa, 19, rings a helpline.</p>",
      name: "Deepa",
      age: 19,
      gender: "female",
      profession: "B.Com student",
      currentLocation: "Bhopal",
      prompt: "You are Deepa.",
      characterProfileText: "x".repeat(400),
      openingStatements: "one\ntwo\nthree",
      reminders: "Listen",
      languageVoices: { "1": "v-en" },
      linguisticStyleSamples: { "1": ["a"] },
      allowedFillerWords: { "1": ["Hmm"] },
      coverImageUrl: {},
    };
    mocks.makeCover.mockResolvedValueOnce({ kind: "error", error: "x", forbidden: true });
    render(<AgentBuilderCopilotWizard formMethods={form()} scenarioId={13} />);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: carry.cover }));
    });
    expect(mocks.makeCover).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Deepa, a night call",
        // The description's rich text is sent as plain words.
        description: "Deepa, 19, rings a helpline.",
        persona: expect.objectContaining({
          name: "Deepa",
          age: 19,
          gender: "female",
          profession: "B.Com student",
          currentLocation: "Bhopal",
        }),
      }),
    );
    expect(screen.getByText(carry.coverForbidden, { exact: false })).toBeTruthy();
    expect(mocks.setValue).not.toHaveBeenCalledWith(
      "coverImageUrl",
      expect.anything(),
      expect.anything(),
    );

    // Still offered after a failure, to try again.
    mocks.makeCover.mockResolvedValueOnce({
      kind: "done",
      url: "https://img/deepa.png",
      flagged: false,
      studio: true,
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: carry.cover }));
    });
    expect(mocks.setValue).toHaveBeenCalledWith("coverImageUrl", "https://img/deepa.png", {
      shouldDirty: true,
    });
  });

  it("picks trigger warnings from the list only, and writes scoring events the page places", async () => {
    const carry = en.agentBuilderCarryOn;
    mocks.formValues = {
      ...mocks.formValues,
      title: "Deepa, a night call",
      description: "<p>Deepa, 19, rings a helpline.</p>",
      agentBuilderDescription: "A student calls a night helpline.",
      name: "Deepa",
      gender: "female",
      prompt: "You are Deepa. You have thought about ending your life.",
      characterProfileText: "x".repeat(400),
      openingStatements: "one\ntwo\nthree",
      reminders: "Listen",
      languageVoices: { "1": "v-en" },
      linguisticStyleSamples: { "1": ["a"] },
      allowedFillerWords: { "1": ["Hmm"] },
      profession: "student",
      currentLocation: "Bhopal",
      coverImageUrl: "https://img/c.png",
      competencies: [{ id: "c-1", name: "Suicide risk assessment" }],
      triggerWarningIds: [],
    };
    mocks.warnings = [
      { id: "tw-1", name: "Suicidal ideation" },
      { id: "tw-2", name: "Domestic conflict" },
      { id: "tw-3", name: "Substance use" },
    ];
    mocks.mappedEvents = { data: [] };
    // One listed name, one with a bullet and other case, and one not on the list.
    mocks.enhance.mockImplementation(() => ({
      unwrap: () =>
        Promise.resolve({ content: "Suicidal ideation\n- domestic conflict\nSelf-blame" }),
    }));
    const events = [{ id: "e-1", name: "Suicide risk", reason: "She hints at it" }];
    mocks.generateField.mockImplementation(() => ({
      unwrap: () =>
        Promise.resolve({
          value: {
            behaviours: [
              {
                id: "b-1",
                name: "Asks directly about suicide",
                category: "SHOULD_DO",
                score: 2,
                moment: "",
                created: false,
              },
            ],
            events,
            linkedToCompetency: false,
          },
        }),
    }));
    render(
      <AgentBuilderCopilotWizard
        formMethods={form()}
        scenarioId={13}
        onAssessmentEvents={mocks.onAssessmentEvents}
      />,
    );

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: carry.warnings }));
    });
    const asked = mocks.enhance.mock.calls[mocks.enhance.mock.calls.length - 1][0];
    expect(asked.guidance).toContain("Suicidal ideation\nDomestic conflict\nSubstance use");
    // The role instruction is read: a warning covers what the client holds back too.
    expect(asked.guidance).toContain("thought about ending your life");
    expect(mocks.setValue).toHaveBeenCalledWith(
      "triggerWarningIds",
      [
        { id: "tw-1", name: "Suicidal ideation" },
        { id: "tw-2", name: "Domestic conflict" },
      ],
      { shouldDirty: true },
    );
    // Asked once.
    expect(screen.queryByRole("button", { name: carry.warnings })).toBeNull();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: carry.assessment }));
    });
    expect(mocks.generateField).toHaveBeenCalledWith(
      expect.objectContaining({
        field: "assessment",
        competency: "Suicide risk assessment",
        competencyId: "c-1",
        actorDescription: expect.stringContaining("A student calls a night helpline."),
      }),
    );
    expect(mocks.onAssessmentEvents).toHaveBeenCalledWith(events);
    expect(screen.queryByRole("button", { name: carry.assessment })).toBeNull();
  });

  it("fills an empty rubric for a roleplay that already has scoring events, keeping its events", async () => {
    const carry = en.agentBuilderCarryOn;
    mocks.formValues = {
      ...mocks.formValues,
      title: "Mrs Mathew, who stopped going to meals",
      agentBuilderDescription: "A care attendant brings Mrs Mathew her tea.",
      name: "Mrs Mathew",
      gender: "female",
      prompt: "You are Mrs Mathew, 81.",
      characterProfileText: "x".repeat(400),
      openingStatements: "one\ntwo\nthree",
      reminders: "Be gentle",
      languageVoices: { "1": "v-en" },
      linguisticStyleSamples: { "1": ["a"] },
      allowedFillerWords: { "1": ["Hmm"] },
      profession: "retired teacher",
      currentLocation: "Kochi",
      coverImageUrl: "https://img/m.png",
      competencies: [{ id: "c-1", name: "Empathy" }],
      triggerWarningIds: [{ id: "tw-1", name: "Loneliness" }],
      behaviorInstructions: [],
    };
    mocks.mappedEvents = { data: [{}, {}, {}, {}, {}] };
    mocks.generateField.mockImplementation(() => ({
      unwrap: () =>
        Promise.resolve({
          value: {
            behaviours: [
              {
                id: "b-1",
                name: "Notices she has stopped eating",
                category: "SHOULD_DO",
                score: 2,
                moment: "",
                created: false,
              },
            ],
            events: [{ id: "e-1", name: "Withdrawal", reason: "She skips meals" }],
            linkedToCompetency: false,
          },
        }),
    }));
    render(
      <AgentBuilderCopilotWizard
        formMethods={form()}
        scenarioId={684}
        onAssessmentEvents={mocks.onAssessmentEvents}
      />,
    );

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: carry.assessmentRubric }));
    });
    expect(mocks.generateField).toHaveBeenCalledWith(
      expect.objectContaining({ field: "assessment", competencyId: "c-1" }),
    );
    expect(mocks.setValue).toHaveBeenCalledWith(
      "behaviorInstructions",
      [
        expect.objectContaining({
          category: "SHOULD_DO",
          behaviors: [{ id: "b-1", name: "Notices she has stopped eating" }],
        }),
      ],
      expect.anything(),
    );
    expect(mocks.onAssessmentEvents).not.toHaveBeenCalled();
  });

  it("still interviews for a new roleplay, or one with only the default instruction", () => {
    mocks.formValues = { ...mocks.formValues, title: "Untitled", prompt: DEFAULT_ROLE_INSTRUCTION };
    render(<AgentBuilderCopilotWizard formMethods={form()} scenarioId={42} />);
    expect(screen.getByTestId("interview-panel")).toBeTruthy();
    expect(screen.queryByTestId("continue-built")).toBeNull();
  });
});

describe("AgentBuilderCopilotWizard saved conversation", () => {
  const saved = {
    version: 1,
    history: [
      { question: "Describe roleplay actor", answer: "Aarav, 15" },
      { question: "Choose the roleplay's mode", answer: "Learning mode: reminders." },
    ],
    description: "Aarav, 15",
    mode: "learning",
    states: true,
    goalIds: ["g1"],
    result: { applied: 12, total: 14, stopped: false, checks: ["remindersHidden"] },
    generatedAt: "2026-11-23T10:00:00.000Z",
  };

  beforeEach(() => {
    mocks.goals = { data: { data: [] }, isLoading: false, isError: false };
  });

  it("shows the earlier conversation when a roleplay is reopened", () => {
    mocks.formValues.agentBuilderChat = saved;
    render(<AgentBuilderCopilotWizard defaultFlow="steps" formMethods={form()} />);

    expect(screen.getByTestId("restored-chat").textContent).toContain("12 of 14 fields");
    expect(screen.getByText("Aarav, 15")).toBeTruthy();
    expect(screen.getByText(en.agentBuilderMode.remindersHidden)).toBeTruthy();
    expect(screen.getByTestId("next-steps")).toBeTruthy();
    expect(screen.queryByTestId("actor-ideas")).toBeNull();

    fireEvent.click(screen.getByText(en.agentBuilderRestored.startOver));
    expect((screen.getByPlaceholderText(/^Describe the client/) as HTMLTextAreaElement).value).toBe(
      "Aarav, 15",
    );
  });

  it("saves the conversation on the form when generation finishes", () => {
    mocks.generation = { phase: "done", tasks: [{}, {}], checks: [] };
    render(<AgentBuilderCopilotWizard defaultFlow="steps" formMethods={form()} />);

    const call = mocks.setValue.mock.calls.find(([field]) => field === "agentBuilderChat");
    expect(call?.[1]).toMatchObject({ version: 1, result: { total: 2, stopped: false } });
    expect(call?.[2]).toMatchObject({ shouldDirty: true });
  });
});

describe("AgentBuilderCopilotWizard casting from the Character Library", () => {
  const characterStrings = en.agentBuilderCharacter;

  const toCharacterStep = async () => {
    render(<AgentBuilderCopilotWizard defaultFlow="steps" formMethods={form()} />);
    fireEvent.change(screen.getByPlaceholderText(/^Describe the client/), {
      target: { value: "A 52-year-old farmer near Mandya" },
    });
    fireEvent.click(screen.getByText("Next"));
    fireEvent.click(screen.getByText("Next"));
    await act(async () => {
      fireEvent.click(screen.getByText("Next"));
    });
  };

  it("pre-picks the fit check's character and fills the form from it", async () => {
    mocks.suggest.mockReturnValue({
      unwrap: () =>
        Promise.resolve({
          characters: [
            {
              id: "c-1",
              name: "Gowramma",
              summary: "52, female, farmer",
              hasVoices: true,
              profileExcerpt: "Grew up in Mandya",
            },
            { id: "c-2", name: "Lakshmamma", summary: "", hasVoices: false, profileExcerpt: "" },
          ],
          recommendedId: "c-1",
          reason: "She can speak from the setting.",
          searchFailed: false,
        }),
    });
    mocks.fetchCharacter.mockReturnValue({
      unwrap: () =>
        Promise.resolve({
          id: "c-1",
          name: "Gowramma",
          age: 52,
          gender: "female",
          characterProfileText: "Grew up in Mandya.",
        }),
    });
    await toCharacterStep();

    expect(mocks.suggest).toHaveBeenCalledWith(
      expect.objectContaining({ description: "A 52-year-old farmer near Mandya" }),
    );
    expect(screen.getByRole("radio", { name: /Gowramma/ })).toBeChecked();
    expect(screen.getByTestId("character-note").textContent).toContain(
      "She can speak from the setting.",
    );
    expect(screen.getByText(characterStrings.noVoices)).toBeTruthy();

    await act(async () => {
      fireEvent.click(screen.getByText("Next"));
    });
    expect(mocks.setValue).toHaveBeenCalledWith("characterProfileSelector", "c-1");
    expect(mocks.setValue).toHaveBeenCalledWith("name", "Gowramma", expect.anything());

    await act(async () => {
      fireEvent.click(screen.getByText("Next"));
    });
    fireEvent.click(screen.getByText("Client deflects"));
    fireEvent.click(screen.getByText("Generate"));
    const inputs = mocks.start.mock.calls[0][0];
    expect(inputs.libraryCharacter).toBe(true);
    expect(inputs.actorDescription).toContain(characterStrings.briefNote("Gowramma"));
    expect(inputs.actorDescription).toContain("Grew up in Mandya.");
  });

  it("writes a new character when the library can't be searched", async () => {
    mocks.suggest.mockReturnValue({ unwrap: () => Promise.reject(new Error("down")) });
    await toCharacterStep();

    expect(screen.getByTestId("character-note").textContent).toBe(characterStrings.searchFailed);
    expect(
      screen.getByRole("radio", { name: new RegExp(`^${characterStrings.newOption}`) }),
    ).toBeChecked();
    await act(async () => {
      fireEvent.click(screen.getByText("Next"));
    });
    await act(async () => {
      fireEvent.click(screen.getByText("Next"));
    });
    fireEvent.click(screen.getByText("Client deflects"));
    fireEvent.click(screen.getByText("Generate"));
    expect(mocks.start.mock.calls[0][0].libraryCharacter).toBeUndefined();
    expect(mocks.fetchCharacter).not.toHaveBeenCalled();
  });
});

describe("AgentBuilderCopilotWizard chat box", () => {
  const chat = en.agentBuilderChatBox;

  const send = async (text: string) => {
    fireEvent.change(chatBox(), { target: { value: text } });
    await act(async () => {
      fireEvent.click(screen.getByText(chat.send));
    });
  };

  const toModeStep = () => {
    render(<AgentBuilderCopilotWizard defaultFlow="steps" formMethods={form()} />);
    fireEvent.change(screen.getByPlaceholderText(/^Describe the client/), {
      target: { value: "Meera calls" },
    });
    fireEvent.click(screen.getByText("Next"));
    fireEvent.click(screen.getByText("Next"));
  };

  it("is not shown on the first step, which is already free text", () => {
    render(<AgentBuilderCopilotWizard defaultFlow="steps" formMethods={form()} />);
    expect(screen.queryByTestId("agent-chat-box")).toBeNull();
  });

  it("re-picks the mode from a note, and shows the note in the chat", async () => {
    toModeStep();
    expect(
      screen.getByRole("radio", { name: new RegExp(modeStrings.labels.practice) }),
    ).toBeChecked();

    await send("This is the final check before certification");

    expect(screen.getByText("This is the final check before certification")).toBeTruthy();
    expect(
      screen.getByRole("radio", { name: new RegExp(modeStrings.labels.post_assessment) }),
    ).toBeChecked();
  });

  it("searches the library again with the note on the client step", async () => {
    toModeStep();
    await act(async () => {
      fireEvent.click(screen.getByText("Next"));
    });
    expect(mocks.suggest).toHaveBeenCalledTimes(1);

    await send("an older woman who speaks Kannada");

    expect(mocks.suggest).toHaveBeenCalledTimes(2);
    expect(mocks.suggest.mock.calls[1][0].description).toContain(
      "an older woman who speaks Kannada",
    );
  });

  it("puts every note on the brief before generating", async () => {
    toModeStep();
    await send("No mention of family");
    await act(async () => {
      fireEvent.click(screen.getByText("Next"));
    });
    await act(async () => {
      fireEvent.click(screen.getByText("Next"));
    });
    await act(async () => {
      fireEvent.click(screen.getByText("Next"));
    });
    fireEvent.click(screen.getByText("Client deflects"));
    fireEvent.click(screen.getByText("Generate"));

    expect(mocks.start.mock.calls[0][0].actorDescription).toContain(chat.briefNotes);
    expect(mocks.start.mock.calls[0][0].actorDescription).toContain("- No mention of family");
  });

  it("after generating, changes only the fields the message is about", async () => {
    mocks.generation = { phase: "done", tasks: [], checks: [] };
    mocks.formValues = {
      ...mocks.formValues,
      prompt: "Be open and chatty.",
      title: "A quiet worry",
      openingStatements: "Hi.",
      states: [{ id: "s1", name: "Guarded", guidelines: "Short answers." }],
    };
    mocks.revisePlan.mockReturnValue({
      unwrap: () =>
        Promise.resolve({
          fields: [
            { id: "roleInstruction", change: "Make him guarded." },
            { id: "state:s1", change: "Even shorter answers." },
          ],
          reply: "I'll make him more guarded.",
        }),
    });
    mocks.enhance.mockImplementation(({ fieldName }: any) => ({
      unwrap: () =>
        Promise.resolve({
          fieldName,
          content:
            fieldName === "state"
              ? JSON.stringify({ name: "Closed", guidelines: "One-word answers." })
              : "Be guarded.",
        }),
    }));
    mocks.formValues.agentBuilderChat = {
      version: 1,
      history: [{ question: "Describe roleplay actor", answer: "Aarav" }],
      description: "Aarav",
      goalIds: [],
      result: { applied: 5, total: 5, stopped: false, checks: [] },
      generatedAt: "2026-11-23T10:00:00.000Z",
    };
    render(<AgentBuilderCopilotWizard defaultFlow="steps" formMethods={form()} />);

    await send("make him more guarded");
    await waitFor(() => expect(screen.getByText("I'll make him more guarded.")).toBeTruthy());

    const plan = mocks.revisePlan.mock.calls[0][0];
    expect(plan.instruction).toBe("make him more guarded");
    expect(plan.fields.map((f: any) => f.id)).toEqual([
      "roleInstruction",
      "title",
      "openingStatements",
      "state:s1",
    ]);
    await waitFor(() => expect(screen.getByText(en.agentBuilderRevision.kept)).toBeTruthy());
    expect(mocks.enhance).toHaveBeenCalledTimes(2);
    expect(mocks.enhance.mock.calls[0][0]).toMatchObject({
      fieldName: "roleInstruction",
      currentValue: "Be open and chatty.",
    });
    expect(mocks.setValue).toHaveBeenCalledWith("prompt", "Be guarded.", { shouldDirty: true });
    expect(mocks.setValue).toHaveBeenCalledWith(
      "states",
      [{ id: "s1", name: "Closed", guidelines: "One-word answers." }],
      { shouldDirty: true },
    );
    expect(mocks.setValue).not.toHaveBeenCalledWith("title", expect.anything(), expect.anything());
    expect(mocks.start).not.toHaveBeenCalled();
  });
});

describe("AgentBuilderCopilotWizard languages and voices", () => {
  const strings = en.agentBuilderLanguages;

  const toLanguagesStep = async () => {
    render(<AgentBuilderCopilotWizard defaultFlow="steps" formMethods={form()} />);
    fireEvent.change(screen.getByPlaceholderText(/^Describe the client/), {
      target: { value: "Meera calls" },
    });
    fireEvent.click(screen.getByText("Next"));
    fireEvent.click(screen.getByText("Next"));
    await act(async () => {
      fireEvent.click(screen.getByText("Next"));
    });
    await act(async () => {
      fireEvent.click(screen.getByText("Next"));
    });
  };

  const generate = async () => {
    await act(async () => {
      fireEvent.click(screen.getByText("Next"));
    });
    fireEvent.click(screen.getByText("Client deflects"));
    fireEvent.click(screen.getByText("Generate"));
  };

  it("decides from the description by default", async () => {
    await toLanguagesStep();
    expect(
      screen.getByRole("radio", { name: new RegExp(`^${strings.describeOption}`) }),
    ).toBeChecked();
    await generate();
    expect(mocks.start.mock.calls[0][0].languages).toBeUndefined();
  });

  it("uses the chosen languages, puts a chosen voice on the form and leaves the rest to the agent", async () => {
    await toLanguagesStep();
    fireEvent.click(screen.getByRole("radio", { name: new RegExp(`^${strings.chooseOption}`) }));
    fireEvent.click(screen.getByLabelText("English (India)"));
    fireEvent.click(screen.getByLabelText("Kannada (India)"));
    await pickOption(
      screen.getByRole("combobox", { name: strings.voiceFor("Kannada (India)") }),
      /Raju/,
    );
    await generate();

    expect(mocks.setValue).toHaveBeenCalledWith(
      "languageVoices",
      { "2": "v-kn" },
      expect.objectContaining({ shouldDirty: true }),
    );
    expect(mocks.start.mock.calls[0][0].languages).toEqual([
      { languageId: "1", label: "English (India)", code: "en-IN" },
      { languageId: "2", label: "Kannada (India)", code: "kn-IN" },
    ]);
    expect(
      screen.getByText(`English (India): ${strings.agentPicks}; Kannada (India): Raju`),
    ).toBeTruthy();
  });

  it("asks for at least one language when choosing", async () => {
    await toLanguagesStep();
    fireEvent.click(screen.getByRole("radio", { name: new RegExp(`^${strings.chooseOption}`) }));
    fireEvent.click(screen.getByText("Next"));
    expect(screen.getByText(strings.pickOne)).toBeTruthy();
  });

  it("pre-selects nothing, even when voices are already on the form", async () => {
    mocks.formValues.languageVoices = { "2": "v-kn" };
    await toLanguagesStep();
    expect(
      screen.getByRole("radio", { name: new RegExp(`^${strings.describeOption}`) }),
    ).toBeChecked();
    fireEvent.click(screen.getByRole("radio", { name: new RegExp(`^${strings.chooseOption}`) }));
    expect(screen.getByRole("checkbox", { name: "English (India)" })).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Kannada (India)" })).not.toBeChecked();
  });
});

describe("AgentBuilderCopilotWizard layout", () => {
  it("shows where the trainer is in the six steps", () => {
    render(<AgentBuilderCopilotWizard defaultFlow="steps" formMethods={form()} />);
    expect(screen.getByTestId("step-tracker").textContent).toContain("Step 1 of 6");
    fireEvent.change(screen.getByPlaceholderText(/^Describe the client/), {
      target: { value: "Meera calls" },
    });
    fireEvent.click(screen.getByText("Next"));
    expect(screen.getByTestId("step-tracker").textContent).toContain("Step 2 of 6");
  });

  it("in focus layout, titles the tab and offers the form", () => {
    const onShowForm = vi.fn();
    render(
      <AgentBuilderCopilotWizard
        defaultFlow="steps"
        formMethods={form()}
        layout="focus"
        onShowForm={onShowForm}
      />,
    );
    expect(screen.getByText(en.agentBuilderWizard.title)).toBeTruthy();
    fireEvent.click(screen.getByText(en.agentBuilderWizard.showForm));
    expect(onShowForm).toHaveBeenCalled();
  });

  it("tells the page when generation starts, so the form can come in", async () => {
    const onGenerationStart = vi.fn();
    render(
      <AgentBuilderCopilotWizard
        defaultFlow="steps"
        formMethods={form()}
        layout="focus"
        onGenerationStart={onGenerationStart}
      />,
    );
    fireEvent.change(screen.getByPlaceholderText(/^Describe the client/), {
      target: { value: "Meera calls" },
    });
    fireEvent.click(screen.getByText("Next"));
    fireEvent.click(screen.getByText("Next"));
    for (let i = 0; i < 3; i++) {
      await act(async () => {
        fireEvent.click(screen.getByText("Next"));
      });
    }
    fireEvent.click(screen.getByText("Client deflects"));
    fireEvent.click(screen.getByText("Generate"));
    expect(onGenerationStart).toHaveBeenCalledTimes(1);
  });
});

describe("AgentBuilderCopilotWizard interview", () => {
  it("opens on the interview, with the quick steps one click away", () => {
    render(<AgentBuilderCopilotWizard formMethods={form()} />);
    expect(screen.getByTestId("interview-panel")).toBeTruthy();
    fireEvent.click(screen.getByText("use steps"));
    expect(screen.getByTestId("step-tracker").textContent).toContain("Step 1 of 6");
  });

  it("builds from an approved plan: competency, mode, the plan's states, languages", async () => {
    mocks.generation_ = {
      actorDescription: "Aarav, 15, withdrawn.",
      competencyId: "c1",
      competencyIds: ["c1"],
      competencyName: "Assessment of Harm",
      mode: "learning",
      languages: [{ languageId: "1", label: "English (India)", code: "en-IN" }],
      agentTestCases: "Helpful behaviours:\n- Asks directly",
      states: [
        { name: "Guarded", guidelines: "Short answers." },
        { name: "Opening up", guidelines: "Shares more." },
      ],
    };
    const onGenerationStart = vi.fn();
    render(
      <AgentBuilderCopilotWizard formMethods={form()} onGenerationStart={onGenerationStart} />,
    );
    await act(async () => {
      fireEvent.click(screen.getByText("approve plan"));
    });

    expect(mocks.setValue).toHaveBeenCalledWith(
      "competency",
      { id: "c1", name: "Assessment of Harm" },
      expect.anything(),
    );
    expect(mocks.fetchDesign).toHaveBeenCalledWith("learning");
    const statesCall = mocks.setValue.mock.calls.find(([field]: any[]) => field === "states");
    expect(statesCall[1].map((s: any) => [s.name, s.scoreLower, s.scoreUpper])).toEqual([
      ["Pulling away", -100, 0],
      ["Guarded", 0, 50],
      ["Opening up", 50, 100],
    ]);
    const inputs = mocks.start.mock.calls[0][0];
    expect(inputs).toMatchObject({
      actorDescription: "Aarav, 15, withdrawn.",
      competency: "Assessment of Harm",
      roleplayMode: "learning",
      statesOnForm: true,
      includeStates: false,
      languages: [{ languageId: "1", label: "English (India)", code: "en-IN" }],
    });
    expect(onGenerationStart).toHaveBeenCalled();
  });

  it("builds what the plan approved: its title, trigger warnings, opening line, persona and moments", async () => {
    mocks.generation_ = {
      actorDescription: "APPROVED PLAN. Meera, 41.",
      competencyId: "c1",
      competencyIds: ["c1"],
      competencyName: "Empathy",
      mode: "practice",
      agentTestCases: "",
      states: [],
      triggerWarningIds: ["tw-1"],
      title: "Meera's school mornings",
      openingLine: "I don't know why I called.",
      persona: { name: "Meera", age: 41, gender: "female" },
      moments: ["Mentions skipping meals"],
      temptations: ["Asks you to tell her what to do"],
    };
    render(<AgentBuilderCopilotWizard formMethods={form()} />);
    await act(async () => {
      fireEvent.click(screen.getByText("approve plan"));
    });
    expect(mocks.setValue).toHaveBeenCalledWith("triggerWarningIds", ["tw-1"], expect.anything());
    expect(mocks.start.mock.calls[0][0]).toMatchObject({
      title: "Meera's school mornings",
      approvedPlan: {
        openingLine: "I don't know why I called.",
        persona: { name: "Meera", age: 41, gender: "female" },
        moments: ["Mentions skipping meals"],
        temptations: ["Asks you to tell her what to do"],
      },
    });
  });

  it("scores on the ticked competencies' own behaviours, and only asks the designer for events", async () => {
    mocks.generation_ = {
      actorDescription: "Meera, 41.",
      competencyId: "c1",
      competencyIds: ["c1", "c2"],
      competencyNames: ["Empathy", "Safety"],
      competencyName: "Empathy",
      mode: "practice",
      agentTestCases: "",
      states: [],
      passCriteria: { helpful: ["Asks directly"], unhelpful: ["Reassures"] },
    };
    const library: Record<string, unknown> = {
      c1: { helpful: [{ id: "h1", name: "Reflects feelings" }], unhelpful: [] },
      c2: {
        helpful: [{ id: "h2", name: "Asks about safety" }],
        unhelpful: [{ id: "u2", name: "Minimises risk" }],
      },
    };
    mocks.fetchBehaviours.mockImplementation((id: string) => ({
      unwrap: () => Promise.resolve(library[id]),
    }));
    render(<AgentBuilderCopilotWizard formMethods={form()} />);
    await act(async () => {
      fireEvent.click(screen.getByText("approve plan"));
    });

    const rubric = mocks.setValue.mock.calls.find(([field]) => field === "behaviorInstructions");
    expect(
      rubric?.[1].map((row: any) => [
        row.competencyId,
        row.category,
        row.behaviors.map((b: any) => b.name),
      ]),
    ).toEqual([
      ["c1", "SHOULD_DO", ["Reflects feelings"]],
      ["c2", "SHOULD_DO", ["Asks about safety"]],
      ["c2", "SHOULD_NOT_DO", ["Minimises risk"]],
    ]);
    // Clean, so the picker reads them as the competencies, not as a hand edit.
    expect(rubric?.[2]).toMatchObject({ shouldDirty: false });
    expect(mocks.start.mock.calls[0][0]).toMatchObject({ scoreFromCompetencies: true });
  });

  it("lets the designer write the rubric when the competencies have no behaviours", async () => {
    mocks.generation_ = {
      actorDescription: "Meera, 41.",
      competencyId: "c1",
      competencyIds: ["c1"],
      competencyName: "Empathy",
      mode: "practice",
      agentTestCases: "",
      states: [],
    };
    render(<AgentBuilderCopilotWizard formMethods={form()} />);
    await act(async () => {
      fireEvent.click(screen.getByText("approve plan"));
    });
    expect(mocks.setValue.mock.calls.some(([field]) => field === "behaviorInstructions")).toBe(
      false,
    );
    expect(mocks.start.mock.calls[0][0]).not.toHaveProperty("scoreFromCompetencies");
  });

  it("keeps the voices the trainer picked over the library character's", async () => {
    mocks.generation_ = {
      actorDescription: "Ravi, 30.",
      competencyId: "c1",
      competencyIds: ["c1"],
      competencyName: "Empathy",
      mode: "practice",
      agentTestCases: "",
      states: [],
      characterId: "char-1",
    };
    mocks.voiceChoice_ = { "1": "v-en", "2": "v-kn-picked" };
    mocks.fetchCharacter.mockReturnValue({
      unwrap: () =>
        Promise.resolve({
          id: "char-1",
          name: "Ravi",
          characterProfileText: "A driver.",
          voices: { "1": "v-en-character", "2": "v-kn-character" },
        }),
    });
    render(<AgentBuilderCopilotWizard formMethods={form()} />);
    await act(async () => {
      fireEvent.click(screen.getByText("approve plan"));
    });

    const voiceWrites = mocks.setValue.mock.calls.filter(([field]) => field === "languageVoices");
    expect(voiceWrites.length).toBeGreaterThan(1);
    expect(voiceWrites[voiceWrites.length - 1][1]).toMatchObject({
      "1": "v-en",
      "2": "v-kn-picked",
    });
  });

  it("adds the new character to the Character Library once the roleplay is generated", async () => {
    mocks.generation_ = {
      actorDescription: "Arjun, 22, low after a breakup.",
      competencyId: "c1",
      competencyIds: ["c1"],
      competencyName: "Assessment of Harm",
      mode: "practice",
      agentTestCases: "",
      states: [],
    };
    mocks.formValues = {
      ...mocks.formValues,
      name: "Arjun",
      age: 22,
      gender: "male",
      characterProfileText: "Final-year student…",
      languageVoices: { "1": "v-1" },
      prompt: "not sent",
    };
    const { rerender } = render(<AgentBuilderCopilotWizard formMethods={form()} />);
    await act(async () => {
      fireEvent.click(screen.getByText("approve plan"));
    });
    expect(mocks.saveCharacter).not.toHaveBeenCalled();

    mocks.generation = { ...mocks.generation, phase: "done" };
    await act(async () => {
      rerender(<AgentBuilderCopilotWizard formMethods={form()} />);
    });

    expect(mocks.saveCharacter).toHaveBeenCalledTimes(1);
    const [{ id, character }] = (mocks.saveCharacter.mock.calls as any[])[0];
    expect(id).toBe("sess-1");
    expect(character).toMatchObject({
      name: "Arjun",
      age: 22,
      gender: "male",
      characterProfileText: "Final-year student…",
      languageVoices: { "1": "v-1" },
    });
    expect(character).not.toHaveProperty("prompt");
    expect(await screen.findByText(en.roleplayInterview.addedToLibrary("Arjun"))).toBeTruthy();
  });
});

describe("AgentBuilderCopilotWizard Stage Director memories", () => {
  const SD = "ally_ai_learn_system_main_agent_prompt_stage_director";
  const onStageDirector = () => {
    mocks.formValues = {
      ...mocks.formValues,
      selectedMainPromptCode: SD,
      knowledgeSources: [{ id: "k1", title: "My father", content: "He left." }],
    };
    mocks.generation = { phase: "done", tasks: [{}], checks: [] };
  };
  const promptSet = () =>
    mocks.setValue.mock.calls.find(([field]) => field === "selectedMainPromptCode");

  it("maps memories once a roleplay on Stage Director is generated", async () => {
    onStageDirector();
    mocks.runMapping.mockResolvedValue(true);
    await act(async () => {
      render(<AgentBuilderCopilotWizard defaultFlow="steps" formMethods={form()} />);
    });
    expect(mocks.runMapping).toHaveBeenCalledWith({ replace: true });
    expect(promptSet()).toBeUndefined();
  });

  it("moves the roleplay to Main Agent Prompt #3 when memories cannot be mapped", async () => {
    onStageDirector();
    mocks.runMapping.mockResolvedValue(false);
    await act(async () => {
      render(<AgentBuilderCopilotWizard defaultFlow="steps" formMethods={form()} />);
    });
    expect(promptSet()?.[1]).toBe("ally_ai_learn_system_main_agent_prompt_working_memory_split");
    expect(mocks.setValue.mock.calls.find(([field]) => field === "memories")?.[1]).toEqual([]);
  });

  it("does nothing for a roleplay on another prompt", async () => {
    mocks.formValues = {
      ...mocks.formValues,
      selectedMainPromptCode: "ally_ai_learn_system_main_agent_prompt_full",
      knowledgeSources: [{ id: "k1", title: "x" }],
    };
    mocks.generation = { phase: "done", tasks: [{}], checks: [] };
    await act(async () => {
      render(<AgentBuilderCopilotWizard defaultFlow="steps" formMethods={form()} />);
    });
    expect(mocks.runMapping).not.toHaveBeenCalled();
  });
});
