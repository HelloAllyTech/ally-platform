import { HttpMethod } from "@constants";

import { baseAPI } from "../../../api/baseApi";

/** OX1 §6: ally-be `chatbot/crisis-numbers/crisis-numbers.service.ts` `CrisisNumbersView`. */
export interface CrisisNumberView {
  name: string;
  number: string;
  from: "ally" | "owner";
  source: string | null;
  sourceUrl: string | null;
  lastChecked: string | null;
  /** Ally admins only: due a re-check (D6). */
  checkAgainDays?: number;
}

export interface CrisisNumbersView {
  numbers: CrisisNumberView[];
  /** FX17 B5: what every support box shows (ally-be `supportNumbers`); null: the general line. */
  line: string | null;
  checkAgainAfterDays: number;
}

export const crisisNumbersApi = baseAPI.injectEndpoints({
  endpoints: builder => ({
    getCrisisNumbers: builder.query<CrisisNumbersView, string>({
      query: id => ({ url: `/v1/chatbots/${id}/crisis-numbers`, method: HttpMethod.GET }),
    }),
  }),
});

export const { useGetCrisisNumbersQuery } = crisisNumbersApi;
