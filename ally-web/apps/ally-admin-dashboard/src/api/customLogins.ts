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
    listCustomLogins: builder.query<
      { data: CustomLogin[]; count: number },
      { search?: string } | void
    >({
      query: params => ({
        url: ApiEndpoints.CUSTOM_LOGINS.LIST,
        method: HttpMethod.GET,
        params: params && params.search ? { search: params.search } : undefined,
      }),
      providesTags: [TAG_TYPES.CUSTOM_LOGINS],
    }),
    /** Gives an existing user the Assistant owner role. Custom logins are not platform admins. */
    addCustomLogin: builder.mutation<unknown, { userId: number }>({
      query: body => ({ url: ApiEndpoints.CUSTOM_LOGINS.LIST, method: HttpMethod.POST, body }),
      invalidatesTags: [TAG_TYPES.CUSTOM_LOGINS, TAG_TYPES.USERS],
    }),
    /** Creates a brand-new user directly as a custom login (Assistant owner), in one call. */
    createCustomLogin: builder.mutation<
      { id: number },
      { name: string; email: string; tenantId: string }
    >({
      query: body => ({ url: ApiEndpoints.CUSTOM_LOGINS.CREATE, method: HttpMethod.POST, body }),
      invalidatesTags: [TAG_TYPES.CUSTOM_LOGINS, TAG_TYPES.USERS],
    }),
    removeCustomLogin: builder.mutation<unknown, number>({
      query: userId => ({ url: ApiEndpoints.CUSTOM_LOGINS.ONE(userId), method: HttpMethod.DELETE }),
      invalidatesTags: [TAG_TYPES.CUSTOM_LOGINS, TAG_TYPES.USERS],
    }),
  }),
});

export const {
  useListCustomLoginsQuery,
  useAddCustomLoginMutation,
  useCreateCustomLoginMutation,
  useRemoveCustomLoginMutation,
} = customLoginsApi;
