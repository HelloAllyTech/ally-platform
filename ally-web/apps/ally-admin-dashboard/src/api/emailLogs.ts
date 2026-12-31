import { baseAPI } from "@api";
import { ApiEndpoints } from "@constants";
import { EmailLogDetail, EmailLogsParams, EmailLogsResponse } from "@types";

const emailLogsAPI = baseAPI.injectEndpoints({
  endpoints: builder => ({
    getEmailLogs: builder.query<EmailLogsResponse, EmailLogsParams>({
      query: params => ({ url: ApiEndpoints.EMAIL_LOGS.LIST, params }),
    }),

    getEmailLog: builder.query<EmailLogDetail, string>({
      query: id => ({ url: ApiEndpoints.EMAIL_LOGS.BY_ID(id) }),
    }),
  }),
});

export const { useGetEmailLogsQuery, useGetEmailLogQuery } = emailLogsAPI;
