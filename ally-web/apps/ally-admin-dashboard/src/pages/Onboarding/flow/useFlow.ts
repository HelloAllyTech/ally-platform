import { useCallback, useEffect, useMemo, useState } from "react";

import {
  useGetBotDraftQuery,
  useGetChatbotDocumentsQuery,
  useGetOnboardingQuery,
  useSaveOnboardingMutation,
} from "@api";
import type { OnboardingPatch, OnboardingState } from "@api";
import { useAdminActionTracking } from "../../../hooks/useAdminAnalytics";

import { isInternalSource } from "../create/logic";

import type { ReadingItem } from "./ReadingLine";

/** Documents still being read: anything not finished one way or the other. */
const isReading = (status: string) =>
  status !== "indexed" && status !== "failed" && status !== "needs_review";

/**
 * UX3 Part 2: what every screen of the new onboarding shares: the draft (its chatbot, what it
 * read and learned), the reading line's items, and the onboarding's place, saved on the draft so a
 * reload returns to it. Polls while something is being read.
 */
export const useFlow = (draftId: string | null) => {
  const skip = !draftId;
  const onboarding = useGetOnboardingQuery(draftId ?? "", { skip });
  const [save] = useSaveOnboardingMutation();
  const { trackAdminAction } = useAdminActionTracking();
  // Polled while something is being read, so the reading line moves on its own.
  const [poll, setPoll] = useState(0);
  const draftQuery = useGetBotDraftQuery(draftId ?? "", { skip, pollingInterval: poll });
  const draft = draftQuery.data;
  const chatbotId = draft?.chatbotId ?? null;
  const documents = useGetChatbotDocumentsQuery(chatbotId ?? "", {
    skip: !chatbotId,
    pollingInterval: poll,
  });

  const docs = useMemo(
    () => (documents.data ?? []).filter(d => !d.archived && !isInternalSource(d.title)),
    [documents.data],
  );
  const crawl = draft?.crawl;
  const items: ReadingItem[] = useMemo(() => {
    const out: ReadingItem[] = [];
    if (crawl?.domain) {
      out.push({
        key: `site:${crawl.domain}`,
        title: crawl.domain,
        state: crawl.status === "running" ? "busy" : crawl.status === "failed" ? "failed" : "done",
      });
    }
    for (const d of docs) {
      out.push({
        key: d.id,
        title: d.title,
        state: isReading(d.status) ? "busy" : d.status === "failed" ? "failed" : "done",
      });
    }
    return out;
  }, [crawl?.domain, crawl?.status, docs]);
  const facts = draft?.learned?.facts?.length ?? 0;
  // Still at work while anything is being read, or while what was read hasn't given its facts yet
  // (they arrive after a document is indexed). Polled until then.
  const learning = items.length > 0 && !items.every(i => i.state === "failed") && facts === 0;
  const reading = items.some(i => i.state === "busy") || learning;
  useEffect(() => setPoll(reading ? 3000 : 0), [reading]);

  const state: OnboardingState = onboarding.data?.onboarding ?? { screen: 1 };
  const update = useCallback(
    async (patch: OnboardingPatch) => {
      if (!draftId) return undefined;
      const currentScreen = state.screen || 1;
      const result = await save({ id: draftId, ...patch }).unwrap();
      if (typeof patch.screen === "number" && patch.screen > currentScreen) {
        trackAdminAction("onboarding", `screen_${currentScreen}_completed`);
      }
      return result;
    },
    [draftId, save, state.screen, trackAdminAction],
  );

  return {
    loading: Boolean(draftId) && (onboarding.isLoading || draftQuery.isLoading),
    gone: draftQuery.isError,
    state,
    update,
    draft,
    chatbotId,
    items,
    reading,
    facts,
    pages: crawl?.pagesRead ?? 0,
    what: crawl?.domain ?? docs[0]?.title ?? "",
    refetch: () => {
      void draftQuery.refetch();
      if (chatbotId) void documents.refetch();
    },
  };
};

export type Flow = ReturnType<typeof useFlow>;
