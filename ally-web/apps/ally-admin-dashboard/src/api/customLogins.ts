import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

/** Custom logins: users given the Assistant owner role by an Ally admin. */
export interface CustomLogin {
  id: number;
  name: string;
  email: string;
  status: string;
  createdAt: string;
  roleGrantedAt?: string | null;
  organisation: string | null;
  features: string[];
  assistants: number;
}

export const customLoginsApi = baseAPI.injectEndpoints({
  endpoints: builder => ({
    /** Creates a brand-new user directly as a custom login (Assistant owner), in one call. */
    createCustomLogin: builder.mutation<
      { id: number },
      { name: string; email: string; tenantId: string }
    >({
      query: body => ({ url: ApiEndpoints.CUSTOM_LOGINS.CREATE, method: HttpMethod.POST, body }),
      invalidatesTags: [TAG_TYPES.CUSTOM_LOGINS, TAG_TYPES.USERS],
    }),
  }),
});

export const { useCreateCustomLoginMutation } = customLoginsApi;
