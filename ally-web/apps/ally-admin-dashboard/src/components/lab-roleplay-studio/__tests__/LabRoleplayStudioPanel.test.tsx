import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { en } from "@constants/en";

const mocks = vi.hoisted(() => ({
  details: { data: undefined as any, isLoading: false, isError: false },
  convert: vi.fn(),
}));

vi.mock("@api", () => ({
  useGetLabRoleplayStudioDetailsQuery: () => mocks.details,
  useConvertLabRoleplayMutation: () => [mocks.convert, { isLoading: false }],
}));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

vi.mock("@components/button", () => ({
  Button: ({ children, onClick, ...rest }: any) => (
    <button onClick={onClick} data-testid={rest["data-testid"]}>
      {children}
    </button>
  ),
}));

vi.mock("@components/confirm-dialog", () => ({
  ConfirmDialog: ({ isOpen, title, consequence, confirmLabel, onConfirm, irreversible }: any) =>
    isOpen ? (
      <div role="dialog" data-irreversible={String(Boolean(irreversible))}>
        <p>{title}</p>
        <p>{consequence}</p>
        <button onClick={onConfirm}>{confirmLabel}</button>
      </div>
    ) : null,
}));

vi.mock("@components/types", () => ({ ButtonVariant: { PRIMARY: "primary" } }));

// eslint-disable-next-line import/first
import { LabRoleplayStudioPanel } from "../LabRoleplayStudioPanel";

const strings = en.labRoleplayStudio;

const details = {
  scenarioId: 12,
  roleplayId: "arjun-laid-off",
  code: "LAB-002",
  version: "0.4.1",
  status: "released",
  title: "Arjun, laid off",
  summary: "A laid-off engineer calls a helpline.",
  brief: "Arjun called the helpline from a park.",
  setting: "phone",
  character: "Arjun",
  about: "Arjun, a 34-year-old software engineer",
  openingLine: "Hi... is this the helpline?",
  languages: ["en"],
  focusSkills: [
    { code: "MS-08", competency: null },
    { code: "MS-10", competency: "Involvement of Family & Significant Others" },
  ],
  voice: { gender: "male", googleSpeaker: "Schedar", name: "Rahul" },
};

const renderPanel = (props: Partial<{ canConvert: boolean; onConverted: () => void }> = {}) =>
  render(
    <MemoryRouter>
      <LabRoleplayStudioPanel
        scenarioId={12}
        title="Arjun, laid off"
        canConvert={props.canConvert ?? true}
        onConverted={props.onConverted ?? vi.fn()}
      />
    </MemoryRouter>,
  );

describe("LabRoleplayStudioPanel", () => {
  beforeEach(() => {
    mocks.details = { data: details, isLoading: false, isError: false };
    mocks.convert.mockReset();
  });

  it("shows what the Lab built instead of an empty form", () => {
    renderPanel();
    expect(screen.getByText(strings.bannerTitle)).toBeTruthy();
    const shown = screen.getByTestId("lab-details").textContent ?? "";
    expect(shown).toContain("Hi... is this the helpline?");
    expect(shown).toContain("Arjun called the helpline from a park.");
    expect(shown).toContain("Involvement of Family & Significant Others (MS-10)");
    expect(shown).toContain(`MS-08: ${strings.fields.noCompetency}`);
    expect(screen.getByText(strings.openInLab).getAttribute("href")).toBe(
      "/roleplay-lab?view=roleplays&code=LAB-002",
    );
  });

  it("turns it into a normal roleplay only after the author confirms", async () => {
    const onConverted = vi.fn();
    mocks.convert.mockReturnValue({ unwrap: () => Promise.resolve({ scenarioId: 12 }) });
    renderPanel({ onConverted });

    fireEvent.click(screen.getByTestId("lab-convert"));
    expect(mocks.convert).not.toHaveBeenCalled();
    expect(screen.getByText(strings.confirmTitle("Arjun, laid off"))).toBeTruthy();

    expect(screen.getByRole("dialog").getAttribute("data-irreversible")).toBe("true");
    await act(async () => {
      fireEvent.click(screen.getByText(strings.confirm));
    });
    expect(mocks.convert).toHaveBeenCalledWith(12);
    expect(onConverted).toHaveBeenCalled();
  });

  it("offers no conversion to a viewer who can't edit, or for a withdrawn roleplay", () => {
    const { unmount } = renderPanel({ canConvert: false });
    expect(screen.queryByTestId("lab-convert")).toBeNull();
    unmount();
    mocks.details = { data: { ...details, status: "withdrawn" }, isLoading: false, isError: false };
    renderPanel();
    expect(screen.queryByTestId("lab-convert")).toBeNull();
    expect(screen.getByText(strings.withdrawn)).toBeTruthy();
  });
});
