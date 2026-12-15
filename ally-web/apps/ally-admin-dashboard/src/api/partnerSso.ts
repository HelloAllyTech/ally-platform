import { ApiEndpoints, HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

/** One of a partner's active public keys. */
export interface PartnerSsoPublicKey {
  id: string;
  fingerprint: string;
  addedAt: string;
  pem: string;
}

/** An organisation's partner sign-on settings (ally-be PartnerSsoConfigView). */
export interface PartnerSsoConfig {
  tenantId: string;
  tenantCode: string;
  tenantName: string;
  configured: boolean;
  enabled: boolean;
  issuer: string;
  publicKeys: PartnerSsoPublicKey[];
  loginStartUrl: string | null;
  autoCreateUsers: boolean;
  updatedAt: string | null;
  integration: {
    loginUrl: string;
    endSessionsUrl: string;
    deactivateUrl: string;
    reactivateUrl: string;
    loginAudience: string;
    apiAudience: string;
    algorithms: string[];
    loginTokenMaxAgeSeconds: number;
    courseLinkExample: string;
    mobileReturnPath: string;
  };
}

export interface UpdatePartnerSsoConfigBody {
  enabled?: boolean;
  publicKeys?: string[];
  loginStartUrl?: string | null;
  autoCreateUsers?: boolean;
}

export const partnerSsoApi = baseAPI.injectEndpoints({
  endpoints: builder => ({
    getPartnerSsoConfig: builder.query<PartnerSsoConfig, string>({
      query: tenantId => ({ url: ApiEndpoints.PARTNER_SSO.TENANT(tenantId) }),
      providesTags: (_r, _e, tenantId) => [{ type: TAG_TYPES.PARTNER_SSO, id: tenantId }],
    }),
    updatePartnerSsoConfig: builder.mutation<
      PartnerSsoConfig,
      { tenantId: string; body: UpdatePartnerSsoConfigBody }
    >({
      query: ({ tenantId, body }) => ({
        url: ApiEndpoints.PARTNER_SSO.TENANT(tenantId),
        method: HttpMethod.PUT,
        body,
      }),
      invalidatesTags: (_r, _e, { tenantId }) => [{ type: TAG_TYPES.PARTNER_SSO, id: tenantId }],
    }),
  }),
});

export const { useGetPartnerSsoConfigQuery, useUpdatePartnerSsoConfigMutation } = partnerSsoApi;
