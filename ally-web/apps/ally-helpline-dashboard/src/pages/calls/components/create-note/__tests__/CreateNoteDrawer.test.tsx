import { act, render, screen, fireEvent, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { toast } from "sonner";

import CreateNoteDrawer from "../CreateNoteDrawer";

// --------------------- Mock hooks and modules --------------------- //
// RTK Query/mutation hooks — `mock`-prefixed so vitest's vi.mock hoisting can
// reference them. Implementations are set per-test in beforeEach / each test.
const mockCreateNote = vi.fn();
const mockUpsertValues = vi.fn();
const mockUpdateCallSummary = vi.fn();
const mockGetTags = vi.fn();
const mockGenerateNoteFromAudio = vi.fn();
const mockSaveNoteTranscript = vi.fn();
const mockUseGetSummaryFields = vi.fn();
const mockUseGetDefinitions = vi.fn();

// Controllable audio-recorder stub. Tests can tweak fields before rendering.
const mockRecorderStart = vi.fn();
const mockRecorderReset = vi.fn();
const recorderState: any = {
  status: "idle",
  isRecording: false,
  isPaused: false,
  durationMs: 0,
  blob: null,
  error: null,
  start: mockRecorderStart,
  pause: vi.fn(),
  resume: vi.fn(),
  stop: vi.fn(),
  reset: mockRecorderReset,
};

// Tenant voice-note toggle (default on in tests; flipped per-test).
let mockVoiceNoteEnabled = true;
// Whether a generate-notes call is in flight (flipped per-test).
let mockIsGenerating = false;

vi.mock("@api", () => ({
  useCreateNoteMutation: () => [mockCreateNote],
  useGenerateNoteFromAudioMutation: () => [
    mockGenerateNoteFromAudio,
    { isLoading: mockIsGenerating },
  ],
  useSaveNoteTranscriptMutation: () => [mockSaveNoteTranscript],
  useGetCustomFieldDefinitionsQuery: () => mockUseGetDefinitions(),
  useGetSummaryFieldsQuery: () => mockUseGetSummaryFields(),
  useGetTagsMutation: () => [mockGetTags],
  useUpdateCallSummaryMutation: () => [mockUpdateCallSummary],
  useUpsertCustomFieldValuesMutation: () => [mockUpsertValues],
}));

vi.mock("@assets/icons", () => ({ MicIcon: () => <svg data-testid="mic-icon" /> }));

// The recording surface is exercised in its own scope; here just detect that it
// opened when the mic is clicked and expose a button to trigger generation.
vi.mock("../VoiceNotePanel", () => ({
  default: ({ onGenerate, isSlow, hasTimedOut }: any) => (
    <div data-testid="voice-panel">
      <button data-testid="voice-generate" onClick={onGenerate}>
        generate
      </button>
      {isSlow && <span data-testid="voice-slow" />}
      {hasTimedOut && <span data-testid="voice-timed-out" />}
    </div>
  ),
}));

vi.mock("@components", async () => ({
  // Renders the raw state so tests can assert what the counsellor is told.
  SaveStatus: ({ state }: any) =>
    state === "idle" ? null : <span data-testid="save-status">{state}</span>,
  // The real Drawer (and so the real shared SidePanel), imported directly
  // rather than through the @components barrel so the barrel's heavy modules
  // stay out of the test worker. The close-guard tests below need the genuine
  // overlay click and Escape paths, not a stub that calls onClose.
  Drawer: (await import("@components/drawer/Drawer")).default,
}));

vi.mock("@constants", () => ({
  Permissions: {
    VIEW_SUMMARY_FIELDS: "view:settings:summary-fields",
    EDIT_CALL_DETAILS: "edit:call:details",
    COUNSELOR_ACCESS: "counselor:access",
    MANAGE_CUSTOM_FIELD_DEFINITIONS: "manage:custom-field-definitions",
  },
}));

vi.mock("@utils", () => ({
  hasPermissions: (permissions: string[] | null | undefined, required: string) =>
    Array.isArray(permissions) && permissions.includes(required),
}));

const userResult = {
  user: { role: "COUNSELLOR", email: "sandeep.malhotra+internal@helloally.ai" },
  permissions: ["view:settings:summary-fields", "edit:call:details", "counselor:access"],
};
// The autosave hook is real (its behaviour is what these tests are asserting),
// pulled in directly rather than through the @hooks barrel so the barrel's heavy
// modules stay out of the test worker. delayMs 0 keeps the debounce out of the
// assertions — the waitFors below cover the remaining tick.
vi.mock("@hooks", async () => {
  const autosave = await import("@hooks/useFieldAutosave");
  return {
    useUser: () => userResult,
    useDebounce: (fn: any) => fn,
    useAudioRecorder: () => recorderState,
    useScribeVoiceNoteEnabled: () => ({ data: mockVoiceNoteEnabled }),
    SUMMARY_CHANNEL: autosave.SUMMARY_CHANNEL,
    CUSTOM_CHANNEL: autosave.CUSTOM_CHANNEL,
    useFieldAutosave: (options: any) => autosave.useFieldAutosave({ ...options, delayMs: 0 }),
  };
});

vi.mock("@types", () => ({
  UserRole: { COUNSELLOR: "COUNSELLOR", ADMIN: "ADMIN" },
  SummaryFieldKey: { Tags: "tags" },
  CustomFieldType: {
    SINGLE_SELECT: "SINGLE_SELECT",
    MULTI_SELECT: "MULTI_SELECT",
    DATE: "DATE",
    TEXT: "TEXT",
    NUMBER: "NUMBER",
    BOOLEAN: "BOOLEAN",
  },
  CustomFieldEditPermission: {
    ADMIN_ONLY: "ADMIN_ONLY",
    COUNSELLOR_ONLY: "COUNSELLOR_ONLY",
    BOTH: "BOTH",
  },
}));

vi.mock("sonner", () => ({
  toast: { error: vi.fn(), success: vi.fn(), warning: vi.fn() },
}));

vi.mock("@pages/post-call-summary/types", () => ({
  FieldType: { Text: "Text", Number: "Number", Dropdown: "Dropdown", Multiline: "Multiline" },
}));

// Built-in template fields: one read-only auto field + editable dropdown/multiline + tags.
const BUILTIN_FIELDS = [
  {
    key: "callId",
    label: "Call ID",
    type: "Text",
    isEditable: false,
    sectionKey: "featuresAndDemographics",
  },
  {
    key: "age",
    label: "Age",
    type: "Dropdown",
    options: ["18-24"],
    isEditable: true,
    sectionKey: "featuresAndDemographics",
  },
  {
    key: "sessionSummary",
    label: "Session Summary",
    type: "Multiline",
    isEditable: true,
    sectionKey: "sessionSummary",
  },
  { key: "tags", label: "Tags", type: "Multiline", isEditable: true, sectionKey: "tags" },
];

vi.mock("@pages/post-call-summary/constants", () => ({
  getSummaryFields: () => BUILTIN_FIELDS,
  getSummarySections: () => [
    { key: "featuresAndDemographics", title: "Features and Demographics", icon: null },
    { key: "sessionSummary", title: "Session Summary", icon: null },
    { key: "tags", title: "Tags", icon: null },
    // Section with no enabled built-in field and no custom field — must be skipped.
    { key: "metrics", title: "Metrics", icon: null },
  ],
  labelShownSections: ["featuresAndDemographics", "metrics"],
}));

vi.mock("@pages/post-call-summary/utils", () => ({
  getSectionFields: (section: string, visible: string[], all: any[]) =>
    all.filter(f => f.sectionKey === section && visible?.includes(f.key)),
}));

// Stub the built-in field renderer as a single input we can drive + inspect.
vi.mock("@pages/post-call-summary/components/SummaryFieldInput", () => ({
  default: ({ field, value, disabled, onChange }: any) => (
    <input
      data-testid={`builtin-${field.key}`}
      aria-label={field.label}
      placeholder={field.placeholder}
      disabled={disabled}
      value={value ?? ""}
      onChange={e => onChange(field.key, e.target.value)}
    />
  ),
}));

// Stub the custom-field panel: render an input per custom field matching the
// section it's filtered to, so we can assert slotting + drive edits.
vi.mock("@pages/calls/components/custom-fields/CustomFieldValuesPanel", () => ({
  default: (props: any) => {
    const fields = (props.externalFieldValues ?? []).filter(
      (f: any) => f.sectionKey === props.filterSectionKey,
    );
    if (fields.length === 0) return null;
    return (
      <div data-testid={`custom-panel-${props.filterSectionKey}`}>
        {fields.map((f: any) => (
          <input
            key={f.fieldDefinitionId}
            data-testid={`custom-${f.fieldDefinitionId}`}
            aria-label={f.name}
            onChange={e => props.onValueChange(f.fieldDefinitionId, e.target.value)}
          />
        ))}
      </div>
    );
  },
}));

const customDef = (id: string, name: string, sectionKey: string) => ({
  id,
  name,
  isActive: true,
  displayOrder: 0,
  fieldType: "TEXT",
  options: [],
  sectionKey,
  sectionLabel: "Section",
  editPermission: "BOTH",
  fillMode: "MANUAL",
});

// --------------------- Tests --------------------- //
describe("CreateNoteDrawer", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    recorderState.status = "idle";
    recorderState.isRecording = false;
    recorderState.blob = null;
    recorderState.error = null;
    recorderState.durationMs = 0;
    userResult.permissions = [
      "view:settings:summary-fields",
      "edit:call:details",
      "counselor:access",
    ];
    userResult.user = { role: "COUNSELLOR", email: "counsellor@example.com" };
    mockVoiceNoteEnabled = true;
    mockIsGenerating = false;
    mockCreateNote.mockReturnValue({
      unwrap: () => Promise.resolve({ chatId: 123, name: "CALL-123" }),
    });
    mockUpsertValues.mockReturnValue({ unwrap: () => Promise.resolve({ success: true }) });
    mockSaveNoteTranscript.mockReturnValue({ unwrap: () => Promise.resolve({ success: true }) });
    mockUpdateCallSummary.mockReturnValue({ unwrap: () => Promise.resolve({}) });
    mockGetTags.mockResolvedValue({ data: [{ tag: "x", positivity_rating: 1 }] });
    mockUseGetSummaryFields.mockReturnValue({ data: [], isLoading: false });
    mockUseGetDefinitions.mockReturnValue({ data: [], isLoading: false });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("renders enabled built-in fields grouped by section; read-only fields disabled; empty sections skipped", () => {
    mockUseGetSummaryFields.mockReturnValue({
      data: ["callId", "age", "sessionSummary"],
      isLoading: false,
    });
    render(<CreateNoteDrawer open onClose={vi.fn()} />);

    expect(screen.getByText("Features and Demographics")).toBeInTheDocument();
    expect(screen.getByText("Session Summary")).toBeInTheDocument();
    // "tags"/"metrics" sections have no enabled fields and no custom fields → skipped.
    expect(screen.queryByText("Metrics")).not.toBeInTheDocument();
    expect(screen.queryByText("Tags")).not.toBeInTheDocument();

    expect(screen.getByTestId("builtin-callId")).toBeDisabled();
    expect(screen.getByTestId("builtin-age")).not.toBeDisabled();
    expect(screen.getByTestId("builtin-sessionSummary")).toBeInTheDocument();
  });

  it("slots custom fields into their section and drops none", () => {
    mockUseGetDefinitions.mockReturnValue({
      data: [customDef("cf1", "Probing", "sessionSummary")],
      isLoading: false,
    });
    render(<CreateNoteDrawer open onClose={vi.fn()} />);

    expect(screen.getByText("Session Summary")).toBeInTheDocument();
    expect(screen.getByTestId("custom-panel-sessionSummary")).toBeInTheDocument();
    expect(screen.getByTestId("custom-cf1")).toBeInTheDocument();
  });

  it("shows the empty state when no built-in fields are enabled and no custom fields exist", () => {
    render(<CreateNoteDrawer open onClose={vi.fn()} />);
    expect(screen.getByTestId("create-note-empty")).toBeInTheDocument();
  });

  it("disables built-in fields when the user lacks EDIT_CALL_DETAILS", () => {
    userResult.permissions = ["view:settings:summary-fields"]; // no edit:call:details
    mockUseGetSummaryFields.mockReturnValue({ data: ["age"], isLoading: false });
    render(<CreateNoteDrawer open onClose={vi.fn()} />);
    expect(screen.getByTestId("builtin-age")).toBeDisabled();
    // restore for other tests
    userResult.permissions = ["view:settings:summary-fields", "edit:call:details"];
  });

  it("saves edited built-in fields via call-details, excluding read-only/auto fields", async () => {
    mockUseGetSummaryFields.mockReturnValue({
      data: ["callId", "age", "sessionSummary"],
      isLoading: false,
    });
    render(<CreateNoteDrawer open onClose={vi.fn()} />);

    fireEvent.change(screen.getByTestId("builtin-sessionSummary"), {
      target: { value: "Discussed coping strategies" },
    });

    await waitFor(() => expect(mockCreateNote).toHaveBeenCalled());
    await waitFor(() =>
      expect(mockUpdateCallSummary).toHaveBeenCalledWith({
        chatId: 123,
        data: { summary: { sessionSummary: "Discussed coping strategies" } },
      }),
    );
    expect(mockUpsertValues).not.toHaveBeenCalled();
  });

  it("saves edited custom fields via the custom-field endpoint", async () => {
    mockUseGetDefinitions.mockReturnValue({
      data: [customDef("cf1", "Probing", "sessionSummary")],
      isLoading: false,
    });
    render(<CreateNoteDrawer open onClose={vi.fn()} />);

    fireEvent.change(screen.getByTestId("custom-cf1"), { target: { value: "yes" } });

    await waitFor(() =>
      expect(mockUpsertValues).toHaveBeenCalledWith({
        chatId: 123,
        values: [{ fieldDefinitionId: "cf1", value: "yes" }],
      }),
    );
    expect(mockUpdateCallSummary).not.toHaveBeenCalled();
  });

  it("sends tag names rather than waiting on an LLM to rate them", async () => {
    mockUseGetSummaryFields.mockReturnValue({ data: ["tags"], isLoading: false });
    render(<CreateNoteDrawer open onClose={vi.fn()} />);

    fireEvent.change(screen.getByTestId("builtin-tags"), {
      target: { value: "anxiety, sleep" },
    });

    await waitFor(() =>
      expect(mockUpdateCallSummary).toHaveBeenCalledWith({
        chatId: 123,
        data: { summary: { tags: ["anxiety", "sleep"] } },
      }),
    );
  });

  it("shows the mic button for a counsellor who can edit details when fields exist", () => {
    mockUseGetSummaryFields.mockReturnValue({ data: ["age"], isLoading: false });
    render(<CreateNoteDrawer open onClose={vi.fn()} />);
    expect(screen.getByTestId("drawer-header-button-voice-note")).toBeInTheDocument();
  });

  it("hides the mic button when the user cannot edit call details", () => {
    userResult.permissions = ["view:settings:summary-fields", "counselor:access"];
    mockUseGetSummaryFields.mockReturnValue({ data: ["age"], isLoading: false });
    render(<CreateNoteDrawer open onClose={vi.fn()} />);
    expect(screen.queryByTestId("drawer-header-button-voice-note")).not.toBeInTheDocument();
  });

  it("hides the mic button when there are no fillable fields", () => {
    mockUseGetSummaryFields.mockReturnValue({ data: [], isLoading: false });
    render(<CreateNoteDrawer open onClose={vi.fn()} />);
    expect(screen.queryByTestId("drawer-header-button-voice-note")).not.toBeInTheDocument();
  });

  it("hides the mic button when the tenant voice-note toggle is off", () => {
    mockVoiceNoteEnabled = false;
    mockUseGetSummaryFields.mockReturnValue({ data: ["age"], isLoading: false });
    render(<CreateNoteDrawer open onClose={vi.fn()} />);
    expect(screen.queryByTestId("drawer-header-button-voice-note")).not.toBeInTheDocument();
  });

  it("starts recording and opens the voice panel when the mic is clicked", () => {
    mockUseGetSummaryFields.mockReturnValue({ data: ["age"], isLoading: false });
    render(<CreateNoteDrawer open onClose={vi.fn()} />);
    fireEvent.click(screen.getByTestId("drawer-header-button-voice-note"));
    expect(mockRecorderStart).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("voice-panel")).toBeInTheDocument();
  });

  it("saves the dictated transcript to the note after generating", async () => {
    mockUseGetSummaryFields.mockReturnValue({ data: ["age"], isLoading: false });
    mockGenerateNoteFromAudio.mockReturnValue({
      unwrap: () =>
        Promise.resolve({
          transcript: "Client felt anxious.",
          values: [{ id: "age", value: "18-24" }],
        }),
    });
    recorderState.status = "stopped";
    recorderState.blob = new Blob(["x"], { type: "audio/webm" });

    render(<CreateNoteDrawer open onClose={vi.fn()} />);
    fireEvent.click(screen.getByTestId("drawer-header-button-voice-note"));
    fireEvent.click(screen.getByTestId("voice-generate"));

    await waitFor(() =>
      expect(mockSaveNoteTranscript).toHaveBeenCalledWith(
        expect.objectContaining({
          chatId: 123,
          transcript: "Client felt anxious.",
        }),
      ),
    );
  });

  it("sends the recorded session's length as durationSeconds, so the backend can accumulate the real call duration", async () => {
    // A manual note's startedAt/endedAt are both set to the instant it was
    // created and never touched again, so the backend's own call-duration
    // math always computed zero no matter how long the counsellor actually
    // dictated — this is the recorder's own elapsed-time counter, the only
    // place that real length is known.
    mockUseGetSummaryFields.mockReturnValue({ data: ["age"], isLoading: false });
    mockGenerateNoteFromAudio.mockReturnValue({
      unwrap: () =>
        Promise.resolve({
          transcript: "Client felt anxious.",
          values: [{ id: "age", value: "18-24" }],
        }),
    });
    recorderState.status = "stopped";
    recorderState.blob = new Blob(["x"], { type: "audio/webm" });
    recorderState.durationMs = 125_000;

    render(<CreateNoteDrawer open onClose={vi.fn()} />);
    fireEvent.click(screen.getByTestId("drawer-header-button-voice-note"));
    fireEvent.click(screen.getByTestId("voice-generate"));

    await waitFor(() =>
      expect(mockSaveNoteTranscript).toHaveBeenCalledWith(
        expect.objectContaining({ durationSeconds: 125 }),
      ),
    );
  });

  it("says computed fields fill in automatically instead of leaving them blank", () => {
    mockUseGetSummaryFields.mockReturnValue({ data: ["callId", "age"], isLoading: false });
    render(<CreateNoteDrawer open onClose={vi.fn()} />);

    expect(screen.getByTestId("builtin-callId")).toHaveAttribute(
      "placeholder",
      "Filled in automatically",
    );
    expect(screen.getByTestId("builtin-age")).not.toHaveAttribute(
      "placeholder",
      "Filled in automatically",
    );
  });

  describe("a required custom field", () => {
    const MISSING = "Answer Risk of running away before you finish";
    const withRequired = () =>
      mockUseGetDefinitions.mockReturnValue({
        data: [
          customDef("cf-notes", "Notes", "sessionSummary"),
          { ...customDef("cf-risk", "Risk of running away", "sessionSummary"), required: true },
        ],
        isLoading: false,
      });

    it("keeps a started note open until it is answered", async () => {
      withRequired();
      const onClose = vi.fn();
      render(<CreateNoteDrawer open onClose={onClose} />);

      fireEvent.change(screen.getByTestId("custom-cf-notes"), {
        target: { value: "Spoke about exams" },
      });
      await waitFor(() => expect(mockCreateNote).toHaveBeenCalled());
      fireEvent.keyDown(document, { key: "Escape" });

      expect(onClose).not.toHaveBeenCalled();
      expect(toast.error).toHaveBeenCalledWith(MISSING);
    });

    it("closes once the required field is answered", async () => {
      withRequired();
      const onClose = vi.fn();
      render(<CreateNoteDrawer open onClose={onClose} />);

      fireEvent.change(screen.getByTestId("custom-cf-notes"), {
        target: { value: "Spoke about exams" },
      });
      fireEvent.change(screen.getByTestId("custom-cf-risk"), { target: { value: "false" } });
      await waitFor(() => expect(mockCreateNote).toHaveBeenCalled());
      fireEvent.keyDown(document, { key: "Escape" });

      expect(onClose).toHaveBeenCalled();
      expect(toast.error).not.toHaveBeenCalled();
    });

    it("still closes an untouched drawer: there is no note to finish", () => {
      withRequired();
      const onClose = vi.fn();
      render(<CreateNoteDrawer open onClose={onClose} />);

      fireEvent.keyDown(document, { key: "Escape" });

      expect(onClose).toHaveBeenCalled();
    });

    it("doesn't hand a dictated note over while the required answer is missing", async () => {
      withRequired();
      mockUseGetSummaryFields.mockReturnValue({ data: ["age"], isLoading: false });
      mockGenerateNoteFromAudio.mockReturnValue({
        unwrap: () =>
          Promise.resolve({
            transcript: "Client felt anxious.",
            values: [{ id: "age", value: "18-24" }],
          }),
      });
      recorderState.status = "stopped";
      recorderState.blob = new Blob(["x"], { type: "audio/webm" });
      const onNoteReady = vi.fn();

      render(<CreateNoteDrawer open onClose={vi.fn()} onNoteReady={onNoteReady} />);
      fireEvent.click(screen.getByTestId("drawer-header-button-voice-note"));
      fireEvent.click(screen.getByTestId("voice-generate"));

      await waitFor(() => expect(toast.error).toHaveBeenCalledWith(MISSING));
      expect(onNoteReady).not.toHaveBeenCalled();
    });
  });

  it("hands the saved note over to its details once dictation filled it", async () => {
    mockUseGetSummaryFields.mockReturnValue({ data: ["age"], isLoading: false });
    mockGenerateNoteFromAudio.mockReturnValue({
      unwrap: () =>
        Promise.resolve({
          transcript: "Client felt anxious.",
          values: [{ id: "age", value: "18-24" }],
        }),
    });
    recorderState.status = "stopped";
    recorderState.blob = new Blob(["x"], { type: "audio/webm" });
    const onNoteReady = vi.fn();

    render(<CreateNoteDrawer open onClose={vi.fn()} onNoteReady={onNoteReady} />);
    fireEvent.click(screen.getByTestId("drawer-header-button-voice-note"));
    fireEvent.click(screen.getByTestId("voice-generate"));

    await waitFor(() => expect(onNoteReady).toHaveBeenCalledWith(123));
  });

  it("stays open to type into when dictation filled nothing", async () => {
    mockUseGetSummaryFields.mockReturnValue({ data: ["age"], isLoading: false });
    mockGenerateNoteFromAudio.mockReturnValue({
      unwrap: () => Promise.resolve({ transcript: "Hmm.", values: [] }),
    });
    recorderState.status = "stopped";
    recorderState.blob = new Blob(["x"], { type: "audio/webm" });
    const onNoteReady = vi.fn();

    render(<CreateNoteDrawer open onClose={vi.fn()} onNoteReady={onNoteReady} />);
    fireEvent.click(screen.getByTestId("drawer-header-button-voice-note"));
    fireEvent.click(screen.getByTestId("voice-generate"));

    await waitFor(() => expect(mockSaveNoteTranscript).toHaveBeenCalled());
    expect(onNoteReady).not.toHaveBeenCalled();
  });

  it("still creates the note and saves the transcript when no fields are extracted", async () => {
    mockUseGetSummaryFields.mockReturnValue({ data: ["age"], isLoading: false });
    mockGenerateNoteFromAudio.mockReturnValue({
      unwrap: () => Promise.resolve({ transcript: "Just some dictation.", values: [] }),
    });
    recorderState.status = "stopped";
    recorderState.blob = new Blob(["x"], { type: "audio/webm" });

    render(<CreateNoteDrawer open onClose={vi.fn()} />);
    fireEvent.click(screen.getByTestId("drawer-header-button-voice-note"));
    fireEvent.click(screen.getByTestId("voice-generate"));

    await waitFor(() => expect(mockCreateNote).toHaveBeenCalled());
    await waitFor(() =>
      expect(mockSaveNoteTranscript).toHaveBeenCalledWith(
        expect.objectContaining({
          chatId: 123,
          transcript: "Just some dictation.",
        }),
      ),
    );
  });

  it("salvages the transcript the backend returns alongside an extraction failure", async () => {
    mockUseGetSummaryFields.mockReturnValue({ data: ["age"], isLoading: false });
    // ally-be throws VOICE_NOTE_EXTRACTION_FAILED with the transcript attached,
    // rather than losing a dictation the counsellor already spoke.
    mockGenerateNoteFromAudio.mockReturnValue({
      unwrap: () =>
        Promise.reject({
          data: {
            errorCode: "VOICE_NOTE_EXTRACTION_FAILED",
            message: "We saved what you dictated…",
            transcript: "Client felt anxious.",
          },
        }),
      abort: vi.fn(),
    });
    recorderState.status = "stopped";
    recorderState.blob = new Blob(["x"], { type: "audio/webm" });

    render(<CreateNoteDrawer open onClose={vi.fn()} />);
    fireEvent.click(screen.getByTestId("drawer-header-button-voice-note"));
    fireEvent.click(screen.getByTestId("voice-generate"));

    await waitFor(() =>
      expect(mockSaveNoteTranscript).toHaveBeenCalledWith(
        expect.objectContaining({
          chatId: 123,
          transcript: "Client felt anxious.",
        }),
      ),
    );
    // Reported as a failure, not as "the model found nothing" — the counsellor
    // needs to know retrying could work, and that their words were kept.
    // Wording is free to change; what must hold is that it reads as a failure
    // whose words were kept, not as "the model found nothing in what you said".
    expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/saved what you dictated/i));
  });

  it("tells the counsellor to ask an admin when the org toggle is off", async () => {
    mockUseGetSummaryFields.mockReturnValue({ data: ["age"], isLoading: false });
    mockGenerateNoteFromAudio.mockReturnValue({
      unwrap: () => Promise.reject({ data: { errorCode: "FEATURE_NOT_ENABLED", message: "…" } }),
      abort: vi.fn(),
    });
    recorderState.status = "stopped";
    recorderState.blob = new Blob(["x"], { type: "audio/webm" });

    render(<CreateNoteDrawer open onClose={vi.fn()} />);
    fireEvent.click(screen.getByTestId("drawer-header-button-voice-note"));
    fireEvent.click(screen.getByTestId("voice-generate"));

    // Retrying can never succeed, so it must not read like a transient failure.
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/ask an administrator/i)),
    );
    expect(toast.error).not.toHaveBeenCalledWith(expect.stringMatching(/try again/i));
  });

  it("still shows the generic retry message for an unclassified failure", async () => {
    mockUseGetSummaryFields.mockReturnValue({ data: ["age"], isLoading: false });
    mockGenerateNoteFromAudio.mockReturnValue({
      unwrap: () => Promise.reject({ data: { message: "boom" } }),
      abort: vi.fn(),
    });
    recorderState.status = "stopped";
    recorderState.blob = new Blob(["x"], { type: "audio/webm" });

    render(<CreateNoteDrawer open onClose={vi.fn()} />);
    fireEvent.click(screen.getByTestId("drawer-header-button-voice-note"));
    fireEvent.click(screen.getByTestId("voice-generate"));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/try again/i)),
    );
    expect(mockSaveNoteTranscript).not.toHaveBeenCalled();
  });

  describe("closing the drawer mid-dictation", () => {
    const CLOSE_BLOCKED = "Finish or discard your recording before closing.";
    // The design-system SidePanel renders its scrim as the dialog's previous
    // sibling (it carries no test id of its own); Radix dismisses on pointerdown.
    const overlay = () => screen.getByRole("dialog").previousElementSibling as HTMLElement;
    // Radix arms its outside-press listener on the next tick, so let it arm first.
    const clickOverlay = async () => {
      await act(async () => {
        await new Promise(resolve => setTimeout(resolve, 10));
      });
      fireEvent.pointerDown(overlay());
    };

    const renderRecording = (status: "recording" | "paused" | "stopped") => {
      mockUseGetSummaryFields.mockReturnValue({ data: ["age"], isLoading: false });
      recorderState.status = status;
      recorderState.isRecording = status === "recording";
      recorderState.isPaused = status === "paused";
      if (status === "stopped") recorderState.blob = new Blob(["x"], { type: "audio/webm" });
      const onClose = vi.fn();
      render(<CreateNoteDrawer open onClose={onClose} />);
      fireEvent.click(screen.getByTestId("drawer-header-button-voice-note"));
      // Opening the drawer resets the recorder once; the assertions below are
      // about what a dismissal attempt does after that.
      mockRecorderReset.mockClear();
      return onClose;
    };

    it("ignores an overlay click while recording and keeps the recorder running", async () => {
      const onClose = renderRecording("recording");

      await clickOverlay();

      expect(onClose).not.toHaveBeenCalled();
      expect(mockRecorderReset).not.toHaveBeenCalled();
      expect(screen.getByRole("dialog")).toBeInTheDocument();
      expect(screen.getByTestId("voice-panel")).toBeInTheDocument();
      expect(toast.warning).toHaveBeenCalledWith(CLOSE_BLOCKED);
    });

    it("ignores Escape while recording and keeps the recorder running", () => {
      const onClose = renderRecording("recording");

      fireEvent.keyDown(document, { key: "Escape" });

      expect(onClose).not.toHaveBeenCalled();
      expect(mockRecorderReset).not.toHaveBeenCalled();
      expect(screen.getByRole("dialog")).toBeInTheDocument();
      expect(toast.warning).toHaveBeenCalledWith(CLOSE_BLOCKED);
    });

    it("ignores the close button while paused", () => {
      const onClose = renderRecording("paused");

      fireEvent.click(screen.getByRole("button", { name: "Close" }));

      expect(onClose).not.toHaveBeenCalled();
      expect(mockRecorderReset).not.toHaveBeenCalled();
      expect(toast.warning).toHaveBeenCalledWith(CLOSE_BLOCKED);
    });

    it("keeps a stopped recording that has not been generated yet", async () => {
      const onClose = renderRecording("stopped");

      await clickOverlay();

      expect(onClose).not.toHaveBeenCalled();
      expect(mockRecorderReset).not.toHaveBeenCalled();
      expect(toast.warning).toHaveBeenCalledWith(CLOSE_BLOCKED);
    });

    it("ignores an overlay click while notes are being generated", async () => {
      mockIsGenerating = true;
      const onClose = renderRecording("stopped");

      await clickOverlay();

      expect(onClose).not.toHaveBeenCalled();
      expect(mockRecorderReset).not.toHaveBeenCalled();
      expect(toast.warning).toHaveBeenCalledWith(CLOSE_BLOCKED);
    });

    it("closes normally from the overlay and Escape when nothing is recording", async () => {
      mockUseGetSummaryFields.mockReturnValue({ data: ["age"], isLoading: false });
      const onClose = vi.fn();
      render(<CreateNoteDrawer open onClose={onClose} />);

      await clickOverlay();
      expect(onClose).toHaveBeenCalledTimes(1);

      fireEvent.keyDown(document, { key: "Escape" });
      expect(onClose).toHaveBeenCalledTimes(2);

      expect(mockRecorderReset).toHaveBeenCalled();
      expect(toast.warning).not.toHaveBeenCalled();
    });
  });

  describe("slow generate calls", () => {
    // The whole point of the change these cover: passing the slow mark used to
    // abort a request the server was still working on, so a field-heavy org
    // lost every dictation at 45s while ally-be went on to finish the job.
    beforeEach(() => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    const pendingRequest = () => {
      const abort = vi.fn();
      let settle: (v: any) => void = () => {};
      const promise = new Promise(resolve => {
        settle = resolve;
      });
      mockGenerateNoteFromAudio.mockReturnValue({ unwrap: () => promise, abort });
      return { abort, settle: (v: any) => settle(v) };
    };

    it("says it is still working at 45s without aborting the request", async () => {
      mockUseGetSummaryFields.mockReturnValue({ data: ["age"], isLoading: false });
      const { abort } = pendingRequest();
      recorderState.status = "stopped";
      recorderState.blob = new Blob(["x"], { type: "audio/webm" });

      render(<CreateNoteDrawer open onClose={vi.fn()} />);
      fireEvent.click(screen.getByTestId("drawer-header-button-voice-note"));
      fireEvent.click(screen.getByTestId("voice-generate"));

      await act(async () => {
        vi.advanceTimersByTime(46_000);
      });

      expect(screen.getByTestId("voice-slow")).toBeInTheDocument();
      // The request is still in flight — this is the regression guard.
      expect(abort).not.toHaveBeenCalled();
      expect(screen.queryByTestId("voice-timed-out")).not.toBeInTheDocument();
    });

    it("still applies a slow result that lands after the 45s mark", async () => {
      mockUseGetSummaryFields.mockReturnValue({ data: ["age"], isLoading: false });
      const { settle } = pendingRequest();
      recorderState.status = "stopped";
      recorderState.blob = new Blob(["x"], { type: "audio/webm" });

      render(<CreateNoteDrawer open onClose={vi.fn()} />);
      fireEvent.click(screen.getByTestId("drawer-header-button-voice-note"));
      fireEvent.click(screen.getByTestId("voice-generate"));

      await act(async () => {
        vi.advanceTimersByTime(90_000);
      });
      await act(async () => {
        settle({ transcript: "Client felt anxious.", values: [{ id: "age", value: "18-24" }] });
      });

      // A minute and a half is slow, not failed. The work lands and is saved.
      await waitFor(() =>
        expect(mockSaveNoteTranscript).toHaveBeenCalledWith(
          expect.objectContaining({
            chatId: 123,
            transcript: "Client felt anxious.",
          }),
        ),
      );
    });

    it("does eventually abort at the hard ceiling so a hung request ends", async () => {
      mockUseGetSummaryFields.mockReturnValue({ data: ["age"], isLoading: false });
      const { abort } = pendingRequest();
      recorderState.status = "stopped";
      recorderState.blob = new Blob(["x"], { type: "audio/webm" });

      render(<CreateNoteDrawer open onClose={vi.fn()} />);
      fireEvent.click(screen.getByTestId("drawer-header-button-voice-note"));
      fireEvent.click(screen.getByTestId("voice-generate"));

      await act(async () => {
        vi.advanceTimersByTime(301_000);
      });

      expect(abort).toHaveBeenCalled();
      expect(screen.getByTestId("voice-timed-out")).toBeInTheDocument();
    });
  });
});
