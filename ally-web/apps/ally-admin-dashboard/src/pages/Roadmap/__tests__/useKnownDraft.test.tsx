import "@constants";
import React from "react";

import { act, renderHook, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { describe, expect, it } from "vitest";

import { roadmapV2API } from "@api";
import { store } from "@store";
import type { RoadmapDraftDetail, RoadmapItemDetail } from "@types";

import { roadmapV2FlowAPI } from "../../../api/roadmapV2Flow";
import { useKnownDraft } from "../hooks/useKnownDraft";

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <Provider store={store}>{children}</Provider>
);

describe("useKnownDraft: no idea request while the idea is still a draft", () => {
  it("is false for a code we know nothing about (the first look still asks for the idea)", () => {
    const { result } = renderHook(() => useKnownDraft("OPP-9001"), { wrapper });
    expect(result.current).toBe(false);
  });

  it("is true once the draft is loaded, and false again when the idea is submitted", async () => {
    const { result } = renderHook(() => useKnownDraft("OPP-9002"), { wrapper });
    await act(async () => {
      await store.dispatch(
        roadmapV2FlowAPI.util.upsertQueryData("getRoadmapDraft", "OPP-9002", {
          code: "OPP-9002",
        } as RoadmapDraftDetail) as never,
      );
    });
    await waitFor(() => expect(result.current).toBe(true));
    await act(async () => {
      await store.dispatch(
        roadmapV2API.util.upsertQueryData("getRoadmapItem", "OPP-9002", {
          code: "OPP-9002",
        } as RoadmapItemDetail) as never,
      );
    });
    await waitFor(() => expect(result.current).toBe(false));
  });
});
