import { useCallback } from "react";

import { useGetCourseChatAccessQuery } from "@api";

/**
 * Whether a course can be taken as a chat, and whether it opens that way. Chat courses are turned
 * on one organisation at a time, so the answer is the learner's organisation's. It fails closed:
 * while the answer is loading, or if it cannot be read, every course is the step-by-step course.
 */
export const useCourseChatAccess = () => {
  const { data, isLoading, isError } = useGetCourseChatAccessQuery();

  const hasChat = useCallback(
    (trackId: string): boolean =>
      data?.enabled === true && (data.courses.length === 0 || data.courses.includes(trackId)),
    [data],
  );

  const opensInChat = useCallback(
    (trackId: string): boolean => hasChat(trackId) && data?.opensFirst === "chat",
    [data, hasChat],
  );

  return { hasChat, opensInChat, isLoading, isError };
};
