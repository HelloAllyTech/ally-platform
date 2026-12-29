import { render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { RoleplayItemPlayer } from "../RoleplayItemPlayer";
import {
  StartRoleplayItemPayload,
  TrackDetailItem,
  TrackItemStatus,
  TrackItemType,
} from "../../../../../types/tracks";

const { mockStartSimulation, mockNavigate } = vi.hoisted(() => ({
  mockStartSimulation: vi.fn(),
  mockNavigate: vi.fn(),
}));

const mockUseGetScenarioQuery = vi.fn();
const mockUseGetScenarioCaseDetailsQuery = vi.fn();
const mockUseGetScenariosQuery = vi.fn();
const mockUseGetLatestDebriefPointsQuery = vi.fn((_scenarioId: number, _opts: any) => ({
  data: undefined as unknown,
}));
const mockMoveOn = vi.fn();

vi.mock("react-router-dom", () => ({
  useNavigate: () => mockNavigate,
}));

vi.mock("react-i18next", () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: "hi" },
  }),
}));

vi.mock("@api", () => ({
  useGetScenarioQuery: (args: any, opts: any) => mockUseGetScenarioQuery(args, opts),
  useGetScenarioCaseDetailsQuery: (args: any, opts: any) =>
    mockUseGetScenarioCaseDetailsQuery(args, opts),
  useGetLatestDebriefPointsQuery: (scenarioId: number, opts: any) =>
    mockUseGetLatestDebriefPointsQuery(scenarioId, opts),
  useMoveOnFromRoleplayMutation: () => [mockMoveOn, { isLoading: false }],
  useGetScenariosQuery: (args: any, opts: any) => {
    const result = mockUseGetScenariosQuery(args);
    return opts?.selectFromResult ? opts.selectFromResult(result ?? {}) : result;
  },
}));

vi.mock("@assets", () => ({
  ArrowDownFilled: () => <span data-testid="arrow-down" />,
  PlayIcon: () => <span data-testid="play-icon" />,
  Refresh: () => <span data-testid="refresh-icon" />,
  TickGreenBackground: () => <span data-testid="tick-icon" />,
}));

vi.mock("@components", () => ({
  ScenarioCard: ({ title, description, triggerWarnings }: any) => (
    <div data-testid="scenario-card">
      <div>{title}</div>
      {triggerWarnings?.length > 0 ? (
        <div data-testid="card-trigger-warnings">warnings</div>
      ) : (
        <div data-testid="card-blurb">{description}</div>
      )}
    </div>
  ),
  InteractionModePicker: () => <div data-testid="interaction-mode-picker" />,
  useInteractionModePreference: () => ["VOICE", vi.fn()],
  getRoleplayFailureLines: () => [],
  getRoleplayRequirement: () => null,
  getRoleplayShortAttemptLine: () => null,
}));

vi.mock("@components/interaction-mode-picker/InteractionModePicker", () => ({
  InteractionModePicker: () => <div data-testid="interaction-mode-picker" />,
  useInteractionModePreference: () => ["VOICE", vi.fn()],
}));

vi.mock("@components/track-visuals", () => ({
  getRoleplayFailureLines: () => [],
  getRoleplayRequirement: () => null,
  getRoleplayShortAttemptLine: () => null,
}));

vi.mock("@hooks", () => ({
  useStartSimulation: () => ({ startSimulation: mockStartSimulation, isStarting: false }),
}));

vi.mock("@utils", () => ({
  getFormattedDateTime: () => "Jan 1, 2026",
}));

vi.mock("@ally-ui-mono/design-system", () => ({
  Button: ({ children, onClick, disabled }: any) => (
    <button type="button" onClick={onClick} disabled={disabled}>
      {children}
    </button>
  ),
  RowButton: ({ children, onClick, ...rest }: any) => (
    <button type="button" onClick={onClick} {...rest}>
      {children}
    </button>
  ),
}));

vi.mock("@ally-ui-mono/ui-shared", () => ({
  RichTextRenderer: ({ content }: any) => <div data-testid="rich-text">{content}</div>,
  DropdownField: ({ options, value, onChange, label }: any) => (
    <select
      aria-label={label || "language"}
      data-testid="language-dropdown"
      value={value}
      onChange={e => onChange?.(e.target.value)}
    >
      {options?.map((option: string) => (
        <option key={option} value={option}>
          {option}
        </option>
      ))}
    </select>
  ),
}));

vi.mock("../RoleplaySessionLogPanel", () => ({
  RoleplaySessionLogPanel: () => <div data-testid="session-log-panel" />,
}));

vi.mock("../RoleplayWayForward", () => ({
  RoleplayWayForward: () => <div data-testid="roleplay-way-forward" />,
}));

const payload: StartRoleplayItemPayload = {
  type: TrackItemType.ROLEPLAY,
  trackItemProgressId: "progress-1",
  scenarioId: 123,
  completionCriteria: null,
  lastScenarioSessionId: null,
};

const item: TrackDetailItem = {
  id: "item-1",
  type: TrackItemType.ROLEPLAY,
  order: 1,
  title: "Runaway teenager",
  description: null,
  scenarioId: 123,
  caseId: null,
  completionCriteria: null,
  contentMeta: null,
  status: TrackItemStatus.UNLOCKED,
  startedAt: null,
  completedAt: null,
  score: null,
  attemptCount: null,
  maxWatchedPct: null,
};

describe("RoleplayItemPlayer language detail query repro", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUseGetScenarioQuery.mockReturnValue({
      data: {
        id: 123,
        title: "Runaway teenager",
        description: "Hindi detail",
        coverImageUrl: "cover.jpg",
        availableLanguages: [],
      },
    });
    mockUseGetScenarioCaseDetailsQuery.mockReturnValue({ data: undefined });
    mockUseGetScenariosQuery.mockReturnValue({ data: { data: [] } });
  });

  it("requests scenario details in the selected app language", () => {
    render(
      <RoleplayItemPlayer
        payload={payload}
        item={item}
        trackId="track-1"
        alreadyCompleted={false}
      />,
    );

    expect(mockUseGetScenarioQuery).toHaveBeenCalledWith(
      { scenarioId: 123, isPrivate: true, languageCode: "hi" },
      { skip: false },
    );
  });
});
