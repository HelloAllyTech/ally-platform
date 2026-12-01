import { HttpMethod, TAG_TYPES } from "@constants";

import { baseAPI } from "./baseApi";

/** WA-B: why a message is sent; consent is recorded per purpose. */
export type OutboundPurpose = "reminder" | "confirmation" | "follow_up" | "campaign";
export const OUTBOUND_PURPOSES: OutboundPurpose[] = [
  "confirmation",
  "reminder",
  "follow_up",
  "campaign",
];

export type TemplateStatus = "draft" | "pending" | "approved" | "rejected" | "paused" | "disabled";
export type TemplateCategory = "UTILITY" | "MARKETING";
export type TemplateVariableSource =
  | "person_name"
  | "assistant_name"
  | "organisation_name"
  | "entry_date"
  | "entry_time"
  | "entry_place"
  | "entry_title";
export const TEMPLATE_VARIABLE_SOURCES: TemplateVariableSource[] = [
  "person_name",
  "assistant_name",
  "organisation_name",
  "entry_date",
  "entry_time",
  "entry_place",
  "entry_title",
];

/** A detail filled from a list field; `fallback` fills it when a booking has no value. */
export interface TemplateFieldMapping {
  list: string;
  field: string;
  fallback?: TemplateVariableSource;
}

/** What fills one `{{n}}`: a fact Ally always holds, or a list field. */
export type TemplateVariableMapping = TemplateVariableSource | TemplateFieldMapping;

/** One list's fields a template detail may be filled from (none for a health assistant). */
export interface TemplateFieldList {
  list: string;
  name: string;
  fields: { key: string; label: string; type: string }[];
}

export interface TemplateContent {
  name: string;
  language: string;
  category: TemplateCategory;
  header?: string;
  body: string;
  bodyExamples: string[];
  footer?: string;
  buttons?: string[];
}

/** A WhatsApp message template (ally-be `MessageTemplatesService`). */
export interface MessageTemplate {
  id: string;
  name: string;
  language: string;
  category: TemplateCategory;
  status: TemplateStatus;
  rejectedReason: string | null;
  content: TemplateContent;
  variableMap: Record<string, TemplateVariableMapping>;
  lastSyncedAt: string | null;
  statusChangedAt: string | null;
}

export type ConsentState = "opted_in" | "opted_out" | "no_opt_in";

export interface ContactListItem {
  id: string;
  name: string | null;
  whatsappLast4: string | null;
  onWhatsApp: boolean;
  tags: string[];
  source: string | null;
  lastChatAt: string | null;
  consent: Record<OutboundPurpose, ConsentState>;
  createdAt: string;
}

export interface ConsentRow {
  id: string;
  kind: "opt_in" | "opt_out";
  purposes: string[];
  how: string;
  statement: string | null;
  entryId: string | null;
  createdAt: string;
}

export interface ContactDetail extends ContactListItem {
  customFields: Record<string, string>;
  consentHistory: ConsentRow[];
}

export interface ContactsQuery {
  id: string;
  search?: string;
  tags?: string[];
  optedInFor?: OutboundPurpose;
  lastChatWithinDays?: number;
  list?: string;
  limit?: number;
  offset?: number;
}

export interface ColumnMapping {
  phone: number;
  name?: number;
  tags?: number;
  fields?: Record<string, string>;
}

export type ContactRowProblem = "missing_phone" | "bad_phone" | "duplicate";

export interface ImportPreview {
  header: string[] | null;
  sample: string[][];
  rows: { line: number; phoneE164: string; name: string | null; tags: string[] }[];
  problems: { line: number; problem: ContactRowProblem; value: string }[];
  totalLines: number;
  existing: number;
  optedOut: number;
}

export interface ImportResult {
  created: number;
  updated: number;
  keptOptedOut: number;
  problems: ImportPreview["problems"];
}

export interface OutboundSettings {
  confirmations: boolean;
  reminders: boolean;
  callbackFollowUps: boolean;
  quietHours: { start: string; end: string };
}

export interface OutboundSendRow {
  id: string;
  purpose: OutboundPurpose;
  status: "queued" | "sending" | "sent" | "skipped" | "failed" | "uncertain";
  skipReason: string | null;
  deferredFor: string | null;
  failureCode: number | null;
  failureReason: string | null;
  template: string | null;
  notBefore: string;
  sentAt: string | null;
  createdAt: string;
  contactName: string | null;
}

// WA-B's routes. Kept here rather than in the shared ApiEndpoints, since only Channels calls them.
const ROUTES = {
  templates: (id: string) => `/v1/chatbots/${id}/whatsapp/message-templates`,
  template: (id: string, templateId: string) =>
    `/v1/chatbots/${id}/whatsapp/message-templates/${templateId}`,
  contacts: (id: string) => `/v1/chatbots/${id}/whatsapp/contacts`,
  contact: (id: string, contactId: string) => `/v1/chatbots/${id}/whatsapp/contacts/${contactId}`,
  outbound: (id: string) => `/v1/chatbots/${id}/whatsapp/outbound`,
};

const templatesTag = (id: string) => [{ type: TAG_TYPES.CHATBOT_DETAIL, id: `${id}:wa-templates` }];
const contactsTag = (id: string) => [{ type: TAG_TYPES.CHATBOT_DETAIL, id: `${id}:wa-contacts` }];
const outboundTag = (id: string) => [{ type: TAG_TYPES.CHATBOT_DETAIL, id: `${id}:wa-outbound` }];

/** WA-B: WhatsApp templates, contacts with consent, and the automatic messages. */
export const whatsappOutboundApi = baseAPI.injectEndpoints({
  endpoints: builder => ({
    getMessageTemplates: builder.query<MessageTemplate[], string>({
      query: id => ({ url: ROUTES.templates(id), method: HttpMethod.GET }),
      providesTags: (_r, _e, id) => templatesTag(id),
    }),
    getTemplateFields: builder.query<TemplateFieldList[], string>({
      query: id => ({ url: `${ROUTES.templates(id)}/fields`, method: HttpMethod.GET }),
      providesTags: (_r, _e, id) => templatesTag(id),
    }),
    syncMessageTemplates: builder.mutation<{ synced: number }, string>({
      query: id => ({ url: `${ROUTES.templates(id)}/sync`, method: HttpMethod.POST }),
      invalidatesTags: (_r, _e, id) => templatesTag(id),
    }),
    createMessageTemplate: builder.mutation<
      MessageTemplate,
      {
        id: string;
        content: TemplateContent;
        variableMap?: Record<string, TemplateVariableMapping>;
        submit?: boolean;
      }
    >({
      query: ({ id, ...body }) => ({ url: ROUTES.templates(id), method: HttpMethod.POST, body }),
      invalidatesTags: (r, _e, { id }) => (r ? templatesTag(id) : []),
    }),
    updateMessageTemplate: builder.mutation<
      MessageTemplate,
      {
        id: string;
        templateId: string;
        content?: Partial<TemplateContent>;
        variableMap?: Record<string, TemplateVariableMapping>;
        submit?: boolean;
      }
    >({
      query: ({ id, templateId, ...body }) => ({
        url: ROUTES.template(id, templateId),
        method: HttpMethod.PATCH,
        body,
      }),
      invalidatesTags: (r, _e, { id }) => (r ? templatesTag(id) : []),
    }),

    getContacts: builder.query<{ items: ContactListItem[]; total: number }, ContactsQuery>({
      query: ({ id, tags, ...params }) => ({
        url: ROUTES.contacts(id),
        method: HttpMethod.GET,
        params: { ...params, ...(tags?.length ? { tags: tags.join(",") } : {}) },
      }),
      providesTags: (_r, _e, { id }) => contactsTag(id),
    }),
    getContactTags: builder.query<{ tag: string; count: number }[], string>({
      query: id => ({ url: `${ROUTES.contacts(id)}/tags`, method: HttpMethod.GET }),
      providesTags: (_r, _e, id) => contactsTag(id),
    }),
    getContact: builder.query<ContactDetail, { id: string; contactId: string }>({
      query: ({ id, contactId }) => ({
        url: ROUTES.contact(id, contactId),
        method: HttpMethod.GET,
      }),
      providesTags: (_r, _e, { id }) => contactsTag(id),
    }),
    updateContact: builder.mutation<
      ContactDetail,
      {
        id: string;
        contactId: string;
        name?: string | null;
        tags?: string[];
        customFields?: Record<string, string>;
      }
    >({
      query: ({ id, contactId, ...body }) => ({
        url: ROUTES.contact(id, contactId),
        method: HttpMethod.PATCH,
        body,
      }),
      invalidatesTags: (r, _e, { id }) => (r ? contactsTag(id) : []),
    }),
    recordContactConsent: builder.mutation<
      ContactDetail,
      {
        id: string;
        contactId: string;
        kind: "opt_in" | "opt_out";
        purposes: OutboundPurpose[];
        how: "form" | "owner" | "in_chat";
        statement?: string;
      }
    >({
      query: ({ id, contactId, ...body }) => ({
        url: `${ROUTES.contact(id, contactId)}/consents`,
        method: HttpMethod.POST,
        body,
      }),
      invalidatesTags: (r, _e, { id }) => (r ? contactsTag(id) : []),
    }),
    previewContactImport: builder.mutation<
      ImportPreview,
      { id: string; csv: string; mapping: ColumnMapping; defaultCountryCode?: string }
    >({
      query: ({ id, ...body }) => ({
        url: `${ROUTES.contacts(id)}/import/preview`,
        method: HttpMethod.POST,
        body,
      }),
    }),
    importContacts: builder.mutation<
      ImportResult,
      {
        id: string;
        csv: string;
        mapping: ColumnMapping;
        defaultCountryCode?: string;
        statement: string;
        purposes: OutboundPurpose[];
        tags?: string[];
      }
    >({
      query: ({ id, ...body }) => ({
        url: `${ROUTES.contacts(id)}/import`,
        method: HttpMethod.POST,
        body,
      }),
      invalidatesTags: (r, _e, { id }) => (r ? contactsTag(id) : []),
    }),

    getOutboundSettings: builder.query<OutboundSettings, string>({
      query: id => ({ url: `${ROUTES.outbound(id)}/settings`, method: HttpMethod.GET }),
      providesTags: (_r, _e, id) => outboundTag(id),
    }),
    saveOutboundSettings: builder.mutation<
      OutboundSettings,
      { id: string } & Partial<OutboundSettings>
    >({
      query: ({ id, ...body }) => ({
        url: `${ROUTES.outbound(id)}/settings`,
        method: HttpMethod.PUT,
        body,
      }),
      invalidatesTags: (r, _e, { id }) => (r ? outboundTag(id) : []),
    }),
    getOutboundSends: builder.query<OutboundSendRow[], string>({
      query: id => ({ url: `${ROUTES.outbound(id)}/sends`, method: HttpMethod.GET }),
      providesTags: (_r, _e, id) => outboundTag(id),
    }),
  }),
});

export const {
  useGetMessageTemplatesQuery,
  useGetTemplateFieldsQuery,
  useSyncMessageTemplatesMutation,
  useCreateMessageTemplateMutation,
  useUpdateMessageTemplateMutation,
  useGetContactsQuery,
  useGetContactTagsQuery,
  useGetContactQuery,
  useUpdateContactMutation,
  useRecordContactConsentMutation,
  usePreviewContactImportMutation,
  useImportContactsMutation,
  useGetOutboundSettingsQuery,
  useSaveOutboundSettingsMutation,
  useGetOutboundSendsQuery,
} = whatsappOutboundApi;
