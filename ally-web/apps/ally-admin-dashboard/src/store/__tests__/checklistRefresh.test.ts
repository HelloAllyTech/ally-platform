import { describe, expect, it, vi } from "vitest";

import "@constants";

import { assistantCopilotActions } from "@reducer/assistantCopilotReducer";

import { checklistRefresh } from "../checklistRefresh";

/** UX3 (U15): any change refreshes the checklist and the go-live gate, without a reload. */
const run = (action: unknown) => {
  const dispatch = vi.fn();
  const next = vi.fn(a => a);
  checklistRefresh({ dispatch, getState: () => ({}) } as never)(next)(action as never);
  return { dispatch, next };
};

const fulfilled = (endpointName: string) => ({
  type: `baseAPI/executeMutation/fulfilled`,
  meta: { arg: { endpointName } },
});

describe("checklistRefresh", () => {
  it("refreshes the checklist after a change succeeds", () => {
    const { dispatch, next } = run(fulfilled("addAccessEntries"));
    expect(next).toHaveBeenCalled();
    expect(dispatch).toHaveBeenCalledWith(
      expect.objectContaining({ type: "baseAPI/invalidateTags", payload: ["checklist"] }),
    );
  });

  it("not after a read, a failed change, or the mark that writes the checklist itself", () => {
    expect(
      run({ type: `baseAPI/executeQuery/fulfilled`, meta: { arg: {} } }).dispatch,
    ).not.toHaveBeenCalled();
    expect(
      run({ type: `baseAPI/executeMutation/rejected`, meta: { arg: {} } }).dispatch,
    ).not.toHaveBeenCalled();
    expect(run(fulfilled("markChecklist")).dispatch).not.toHaveBeenCalled();
  });

  // FX20 T20-21: an Undo the copilot made (over its stream, not a mutation) back to the published
  // state left "1 change not published yet" in the header until a reload.
  it("refreshes the checklist (and the header's unpublished count) when a copilot turn ends", () => {
    const { dispatch } = run(assistantCopilotActions.endTurn({ chatbotId: "bot-1" }));
    expect(dispatch).toHaveBeenCalledWith(
      expect.objectContaining({ type: "baseAPI/invalidateTags", payload: ["checklist"] }),
    );
  });
});
