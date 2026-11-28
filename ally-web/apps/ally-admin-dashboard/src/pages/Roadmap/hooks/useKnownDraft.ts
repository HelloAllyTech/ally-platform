import { useSelector } from "react-redux";

import { roadmapV2API } from "@api";
import type { RootState } from "@store";

import { roadmapV2FlowAPI } from "../../../api/roadmapV2Flow";

/**
 * Is this code a private draft we already hold? A draft's own page loads it through the draft
 * endpoint, so asking the idea endpoint for it first only earns a 404. True while the draft is in
 * the cache and loaded without error, and the idea itself is not: the moment it is submitted
 * (Submit puts the idea in the cache) or the draft stops loading, this is false and the idea page
 * asks for the idea as usual. A draft opened cold (a reload, a shared link) is not known yet, so
 * the first look still goes to the idea endpoint, which is the contract (§4.2).
 */
export const useKnownDraft = (code: string): boolean =>
  useSelector((state: RootState) => {
    if (!code) return false;
    const draft = roadmapV2FlowAPI.endpoints.getRoadmapDraft.select(code)(state);
    if (!draft?.data || draft.isError) return false;
    const item = roadmapV2API.endpoints.getRoadmapItem.select(code)(state);
    return !item?.data;
  });
