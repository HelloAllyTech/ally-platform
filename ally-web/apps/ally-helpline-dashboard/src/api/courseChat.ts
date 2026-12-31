import { ApiEndpoints, HttpMethod } from "@constants";

import { baseAPI } from "./baseAPI";

/** What the learner's organisation gets (`GET /v1/course-chat/access`). */
export interface CourseChatAccess {
  /** The organisation has chat courses switched on. */
  enabled: boolean;
  /** What a course opens in when tapped in the course list. */
  opensFirst: "chat" | "classic";
  /** Course ids chat is limited to; empty means every course. */
  courses: string[];
}

/** Ally's small activities around a reading. */
export type CourseChatKind = "simpler" | "example" | "think_first" | "check_in" | "check_answer";

/** Something the learner typed in a chat course, or Ally's answer to it. */
export interface CourseChatMessage {
  id: string;
  itemId: string;
  role: "learner" | "ally";
  text: string;
  /** The step of the item it was written at, so a reload puts it back in place. */
  step: number;
  /** Absent for a typed question and its answer; otherwise which of Ally's activities it was. */
  kind?: CourseChatKind | null;
  createdAt: string;
}

/** Where in the current item the conversation had got to. */
export interface CourseChatPlace {
  itemId: string;
  step: number;
}

export interface CourseChatThread {
  id: string;
  place: CourseChatPlace | null;
  messages: CourseChatMessage[];
}

const COURSE_CHAT_TAGS = ["CourseChatAccess", "CourseChatThread"] as const;

const courseChatAPI = baseAPI.enhanceEndpoints({ addTagTypes: COURSE_CHAT_TAGS }).injectEndpoints({
  endpoints: builder => ({
    getCourseChatAccess: builder.query<CourseChatAccess, void>({
      query: () => ({ url: ApiEndpoints.COURSE_CHAT.ACCESS, method: HttpMethod.GET }),
      providesTags: ["CourseChatAccess"],
    }),

    getCourseChatThread: builder.query<CourseChatThread, { trackId: string }>({
      query: ({ trackId }) => ({
        url: ApiEndpoints.COURSE_CHAT.THREAD(trackId),
        method: HttpMethod.GET,
      }),
      providesTags: ["CourseChatThread"],
    }),

    saveCourseChatPlace: builder.mutation<
      { place: CourseChatPlace },
      { trackId: string; place: CourseChatPlace }
    >({
      query: ({ trackId, place }) => ({
        url: ApiEndpoints.COURSE_CHAT.PLACE(trackId),
        method: HttpMethod.PUT,
        body: place,
      }),
      // No refetch: the screen already shows this place; it matters on the next open.
    }),

    askCourseChat: builder.mutation<
      // `question` is null when Ally spoke first; `answer` is null when she had nothing to ask.
      { question: CourseChatMessage | null; answer: CourseChatMessage | null },
      {
        trackId: string;
        itemId: string;
        text?: string;
        step: number;
        kind?: CourseChatKind;
        /** The passage on screen that "simpler" or "example" is about. */
        about?: string;
      }
    >({
      query: ({ trackId, ...body }) => ({
        url: ApiEndpoints.COURSE_CHAT.MESSAGES(trackId),
        method: HttpMethod.POST,
        body,
      }),
      // Both messages go straight into the open conversation.
      async onQueryStarted({ trackId }, { dispatch, queryFulfilled }) {
        try {
          const { data } = await queryFulfilled;
          dispatch(
            courseChatAPI.util.updateQueryData("getCourseChatThread", { trackId }, draft => {
              for (const message of [data.question, data.answer]) {
                // A question Ally already asked comes back as it was saved: never twice.
                if (message && !draft.messages.some(m => m.id === message.id)) {
                  draft.messages.push(message);
                }
              }
            }),
          );
        } catch {
          // The screen shows the failure; nothing was saved.
        }
      },
    }),
  }),
});

export const {
  useGetCourseChatAccessQuery,
  useGetCourseChatThreadQuery,
  useSaveCourseChatPlaceMutation,
  useAskCourseChatMutation,
} = courseChatAPI;
