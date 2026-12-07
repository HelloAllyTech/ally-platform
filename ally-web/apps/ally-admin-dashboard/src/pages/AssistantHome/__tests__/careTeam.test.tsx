import React from "react";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@constants";

const h = vi.hoisted(() => ({
  view: null as unknown,
  approve: vi.fn(),
  procedure: vi.fn(),
}));

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetCareTeamQuery: () => ({ data: h.view }),
  useApproveCareTeamDocumentsMutation: () => [h.approve, { isLoading: false }],
  useSetCareTeamProcedureMutation: () => [h.procedure, { isLoading: false }],
}));

/* eslint-disable import/first */
import { Sources } from "../../../botPage/components/parts";
import { isCareTeam } from "../careTeam";
import { MD1 } from "../copy/md1";
import { CareTeamPanel } from "../sections/CareTeamPanel";
/* eslint-enable import/first */

const VIEW = {
  clinicalLead: { name: "Dr Asha Rao", email: "asha@org.in" },
  procedure: "Call the duty supervisor on 101.",
  approval: null,
  documents: [
    { id: "doc-1", title: "Risk protocol", approved: false },
    { id: "doc-2", title: "CBT manual", approved: false },
  ],
  waiting: 2,
};

beforeEach(() => {
  h.view = VIEW;
  h.approve.mockReset().mockReturnValue({ unwrap: () => Promise.resolve(VIEW) });
  h.procedure.mockReset().mockReturnValue({ unwrap: () => Promise.resolve(VIEW) });
});

/** MD1: the care-team assistant on the assistant home. */
describe("care-team assistant", () => {
  it("knows a care-team assistant by its pack", () => {
    expect(isCareTeam({ safety: { pack: { id: "care_team_internal" } } } as never)).toBe(true);
    expect(isCareTeam({ safety: { pack: { id: "mental_health" } } } as never)).toBe(false);
    expect(isCareTeam(null)).toBe(false);
  });

  it("the clinical lead approves only once the box is ticked, with a name", async () => {
    render(<CareTeamPanel botId="bot-1" canManage />);
    expect(screen.getByTestId("care-team-approval").textContent).toBe(MD1.panel.notApproved);
    const approve = screen.getByRole("button", { name: MD1.panel.approve });
    expect(approve).toHaveProperty("disabled", true);
    fireEvent.click(screen.getByTestId("care-team-tick"));
    expect(approve).toHaveProperty("disabled", false);
    fireEvent.click(approve);
    await waitFor(() =>
      expect(h.approve).toHaveBeenCalledWith({ chatbotId: "bot-1", name: "Dr Asha Rao" }),
    );
  });

  it("documents added since the approval are shown as waiting", () => {
    h.view = {
      ...VIEW,
      approval: {
        name: "Dr Asha Rao",
        at: "2026-12-04T10:00:00Z",
        byUserId: 7,
        documentIds: ["doc-1"],
      },
      documents: [
        { id: "doc-1", title: "Risk protocol", approved: true },
        { id: "doc-2", title: "CBT manual", approved: false },
      ],
      waiting: 1,
    };
    render(<CareTeamPanel botId="bot-1" canManage />);
    expect(screen.getByTestId("care-team-waiting")).toBeTruthy();
  });

  it("someone who isn't an owner can't approve", () => {
    render(<CareTeamPanel botId="bot-1" canManage={false} />);
    expect(screen.queryByRole("button", { name: MD1.panel.approve })).toBeNull();
  });

  it("the bot page shows a citation's page when there is one", () => {
    render(
      <Sources
        citations={[
          { title: "Risk protocol", url: null, pages: "p. 4" },
          { title: "CBT manual", url: null },
        ]}
        copy={{ chat: { sources: "Sources" } } as never}
      />,
    );
    expect(screen.getByText(/Risk protocol, p\. 4/)).toBeTruthy();
    expect(screen.getByText("CBT manual")).toBeTruthy();
  });
});
