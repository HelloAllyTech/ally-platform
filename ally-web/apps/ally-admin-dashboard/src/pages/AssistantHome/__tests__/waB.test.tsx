import React from "react";

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { WA_B } from "../copy/waB";
import { sectionFromUrl } from "../sections";
import { AutomaticMessages } from "../sections/whatsapp/AutomaticMessages";
import { ContactsPart } from "../sections/whatsapp/ContactsPart";
import { guessPhoneColumn, ImportSheet } from "../sections/whatsapp/ImportSheet";
import { choiceOf, detailsIn, mappingOf, TemplateForm } from "../sections/whatsapp/TemplateForm";
import { TemplatesPart } from "../sections/whatsapp/TemplatesPart";

const api = vi.hoisted(() => ({
  templates: { data: undefined as unknown, isLoading: false, isError: false },
  settings: { data: undefined as unknown },
  sends: { data: undefined as unknown },
  contacts: { data: undefined as unknown, isLoading: false, isError: false },
  fields: { data: [] as unknown },
  sync: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  save: vi.fn(),
  preview: vi.fn(),
  runImport: vi.fn(),
}));

vi.mock("@api", () => ({
  OUTBOUND_PURPOSES: ["confirmation", "reminder", "follow_up", "campaign"],
  TEMPLATE_VARIABLE_SOURCES: [
    "person_name",
    "assistant_name",
    "organisation_name",
    "entry_date",
    "entry_time",
    "entry_place",
    "entry_title",
  ],
  useGetMessageTemplatesQuery: vi.fn(() => api.templates),
  useGetTemplateFieldsQuery: vi.fn(() => api.fields),
  useSyncMessageTemplatesMutation: vi.fn(() => [api.sync, { isLoading: false }]),
  useCreateMessageTemplateMutation: vi.fn(() => [api.create, { isLoading: false }]),
  useUpdateMessageTemplateMutation: vi.fn(() => [api.update, { isLoading: false }]),
  useGetOutboundSettingsQuery: vi.fn(() => api.settings),
  useSaveOutboundSettingsMutation: vi.fn(() => [api.save, { isLoading: false }]),
  useGetOutboundSendsQuery: vi.fn(() => api.sends),
  useGetContactsQuery: vi.fn(() => api.contacts),
  useGetContactTagsQuery: vi.fn(() => ({ data: [{ tag: "volunteer", count: 2 }] })),
  useGetContactQuery: vi.fn(() => ({ data: undefined })),
  useUpdateContactMutation: vi.fn(() => [vi.fn(), { isLoading: false }]),
  useRecordContactConsentMutation: vi.fn(() => [vi.fn(), { isLoading: false }]),
  usePreviewContactImportMutation: vi.fn(() => [api.preview, { isLoading: false }]),
  useImportContactsMutation: vi.fn(() => [api.runImport, { isLoading: false }]),
}));

const ok = <T,>(value: T) => ({ unwrap: () => Promise.resolve(value) });
const refuse = (data: unknown) => ({ unwrap: () => Promise.reject({ data }) });

const SETTINGS = {
  confirmations: false,
  reminders: false,
  callbackFollowUps: false,
  quietHours: { start: "21:00", end: "08:00" },
};

const template = (over: Record<string, unknown> = {}) => ({
  id: "t1",
  name: "appointment_reminder",
  language: "en",
  category: "UTILITY",
  status: "approved",
  rejectedReason: null,
  content: {
    name: "appointment_reminder",
    language: "en",
    category: "UTILITY",
    body: "Hi {{1}}, see you on {{2}}.",
    bodyExamples: ["Priya", "Tue 1 Dec"],
  },
  variableMap: {},
  lastSyncedAt: null,
  statusChangedAt: null,
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  api.settings = { data: SETTINGS };
  api.sends = { data: [] };
});

describe("WA-B: Channels parts", () => {
  it("opens Templates and Contacts from the URL", () => {
    expect(sectionFromUrl(new URLSearchParams("section=channels&part=templates"))).toMatchObject({
      section: "channels",
      part: "templates",
    });
    expect(sectionFromUrl(new URLSearchParams("section=channels&part=nope")).part).toBeNull();
  });
});

describe("WA-B: WhatsApp templates", () => {
  it("lists templates with Meta's status, and a rejection's reason", () => {
    api.templates = {
      data: [
        template(),
        template({
          id: "t2",
          name: "event_update",
          status: "rejected",
          rejectedReason: "INVALID_FORMAT",
        }),
      ],
      isLoading: false,
      isError: false,
    };
    render(<TemplatesPart botId="b1" canEdit />);
    const rows = screen.getAllByTestId("wa-template-row");
    expect(within(rows[0]).getByText(WA_B.templates.status.approved)).toBeTruthy();
    expect(within(rows[1]).getByText(WA_B.templates.status.rejected)).toBeTruthy();
    expect(within(rows[1]).getByText("Meta's reason: INVALID_FORMAT")).toBeTruthy();
  });

  it("syncs from Meta, and says when there is no number", async () => {
    api.templates = { data: [], isLoading: false, isError: false };
    api.sync.mockReturnValueOnce(refuse({ errorCode: "no_whatsapp_number" }));
    render(<TemplatesPart botId="b1" canEdit />);
    expect(screen.getByText(WA_B.templates.empty)).toBeTruthy();
    fireEvent.click(screen.getByTestId("wa-sync"));
    await waitFor(() => expect(screen.getByText(WA_B.noNumber)).toBeTruthy());
    expect(api.sync).toHaveBeenCalledWith("b1");
  });

  it("viewers can't sync or edit", () => {
    api.templates = { data: [template()], isLoading: false, isError: false };
    render(<TemplatesPart botId="b1" canEdit={false} />);
    expect(screen.queryByTestId("wa-sync")).toBeNull();
    expect(screen.queryByText(WA_B.templates.edit)).toBeNull();
  });

  it("shows each of Meta's rules a new template breaks, in plain words", async () => {
    api.create.mockReturnValueOnce(
      refuse({ errorCode: "template_invalid", problems: ["name_invalid", "variable_at_edge"] }),
    );
    render(<TemplateForm botId="b1" health={false} onDone={vi.fn()} />);
    fireEvent.change(screen.getByTestId("wa-template-name"), { target: { value: "Bad Name" } });
    fireEvent.change(screen.getByTestId("wa-template-body"), { target: { value: "{{1}} hi" } });
    fireEvent.click(screen.getByText(WA_B.templateForm.submit));
    const problems = await screen.findByTestId("wa-template-problems");
    expect(problems.textContent).toContain(WA_B.templateForm.problems.name_invalid);
    expect(problems.textContent).toContain(WA_B.templateForm.problems.variable_at_edge);
    expect(api.create).toHaveBeenCalledWith(
      expect.objectContaining({
        id: "b1",
        submit: true,
        content: expect.objectContaining({ category: "UTILITY" }),
      }),
    );
  });

  it("asks for an example and a fill for each detail; a health assistant can't say what it's for", () => {
    expect(detailsIn("Hi {{1}}, {{2}} and {{1}} again")).toEqual([1, 2]);
    render(<TemplateForm botId="b1" health onDone={vi.fn()} />);
    fireEvent.change(screen.getByTestId("wa-template-body"), {
      target: { value: "Hi {{1}}, on {{2}} ok" },
    });
    expect(screen.getByTestId("wa-detail-1")).toBeTruthy();
    expect(screen.getByTestId("wa-detail-2")).toBeTruthy();
    expect(screen.getByText(WA_B.templateForm.healthNote)).toBeTruthy();
    expect(screen.queryByText(WA_B.templateForm.sources.entry_title)).toBeNull();
  });

  it("reads and writes a detail filled from a list field, keeping its fallback", () => {
    expect(choiceOf("entry_date")).toBe("entry_date");
    expect(choiceOf({ list: "volunteer_shifts", field: "place" })).toBe(
      "field:volunteer_shifts.place",
    );
    expect(choiceOf(undefined)).toBe("");
    expect(mappingOf("field:volunteer_shifts.place")).toEqual({
      list: "volunteer_shifts",
      field: "place",
    });
    expect(
      mappingOf("field:volunteer_shifts.name", {
        list: "volunteer_shifts",
        field: "place",
        fallback: "entry_place",
      }),
    ).toEqual({ list: "volunteer_shifts", field: "name", fallback: "entry_place" });
    expect(mappingOf("person_name")).toBe("person_name");
    expect(mappingOf("")).toBeUndefined();
  });

  it("offers the assistant's list fields for a detail, with what to use when it's empty", async () => {
    api.fields.data = [
      {
        list: "volunteer_shifts",
        name: "Volunteer shifts",
        fields: [{ key: "place", label: "Place", type: "text" }],
      },
    ];
    api.create.mockReturnValue(ok({}));
    render(<TemplateForm botId="b1" health={false} onDone={vi.fn()} />);
    expect(screen.getByText(WA_B.templateForm.fieldsHint)).toBeTruthy();
    fireEvent.change(screen.getByTestId("wa-template-body"), {
      target: { value: "Hi {{1}}, see you at {{2}} tomorrow" },
    });
    const detail = screen.getByTestId("wa-detail-2");
    await userEvent.click(within(detail).getByRole("combobox"));
    await userEvent.click(screen.getByRole("option", { name: "Volunteer shifts → Place" }));
    expect(within(detail).getByText(WA_B.templateForm.fallback)).toBeTruthy();
    fireEvent.submit(screen.getByTestId("wa-template-form"));
    await waitFor(() =>
      expect(api.create).toHaveBeenCalledWith(
        expect.objectContaining({
          variableMap: { "2": { list: "volunteer_shifts", field: "place" } },
        }),
      ),
    );
    api.fields.data = [];
  });
});

describe("WA-B: template buttons", () => {
  it("reads buttons written on one line with commas as separate buttons", async () => {
    api.create.mockReturnValue(ok({}));
    render(<TemplateForm botId="b1" health={false} onDone={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(new RegExp(WA_B.templateForm.buttons.slice(0, 20))), {
      target: { value: "Confirm, Change, Cancel" },
    });
    fireEvent.submit(screen.getByTestId("wa-template-form"));
    await waitFor(() =>
      expect(api.create).toHaveBeenCalledWith(
        expect.objectContaining({
          content: expect.objectContaining({ buttons: ["Confirm", "Change", "Cancel"] }),
        }),
      ),
    );
  });
});

describe("WA-B: automatic messages", () => {
  it("each is off until turned on, and turning one on saves it", async () => {
    api.save.mockReturnValue(ok(SETTINGS));
    render(<AutomaticMessages botId="b1" canEdit />);
    const reminders = screen.getByRole("switch", {
      name: new RegExp(`^${WA_B.automatic.reminders}`),
    });
    expect(reminders.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(reminders);
    await waitFor(() => expect(api.save).toHaveBeenCalledWith({ id: "b1", reminders: true }));
  });

  it("shows why a message wasn't sent", () => {
    api.sends = {
      data: [
        {
          id: "s1",
          purpose: "reminder",
          status: "skipped",
          skipReason: "at_risk",
          deferredFor: null,
          failureCode: null,
          failureReason: null,
          template: "appointment_reminder",
          notBefore: "2026-11-30T10:00:00Z",
          sentAt: null,
          createdAt: "2026-11-30T10:00:00Z",
          contactName: "Priya",
        },
      ],
    };
    render(<AutomaticMessages botId="b1" canEdit />);
    expect(screen.getByTestId("wa-send").textContent).toContain(WA_B.sends.reasons.at_risk);
  });
});

describe("WA-B: contacts and import", () => {
  it("lists contacts by the last 4 of their number and what they agreed to", () => {
    api.contacts = {
      data: {
        total: 1,
        items: [
          {
            id: "c1",
            name: "Priya Test",
            whatsappLast4: "0011",
            onWhatsApp: true,
            tags: ["volunteer"],
            source: "import",
            lastChatAt: null,
            consent: {
              confirmation: "no_opt_in",
              reminder: "opted_in",
              follow_up: "no_opt_in",
              campaign: "opted_out",
            },
            createdAt: "2026-11-30T10:00:00Z",
          },
        ],
      },
      isLoading: false,
      isError: false,
    };
    render(<ContactsPart botId="b1" canEdit />);
    const row = screen.getByTestId("wa-contact-row");
    expect(row.textContent).toContain("ending 0011");
    expect(row.textContent).toContain(WA_B.purposes.reminder);
    expect(row.textContent).not.toContain(WA_B.purposes.campaign);
    expect(row.textContent).not.toContain("919800000011");
  });

  it("an import needs what they agreed to and the owner's words for how", async () => {
    expect(guessPhoneColumn(["Name", "Mobile"])).toBe(1);
    api.preview.mockReturnValue(
      ok({
        header: ["Name", "Phone"],
        sample: [["Priya", "9800000011"]],
        rows: [{ line: 2, phoneE164: "919800000011", name: "Priya", tags: [] }],
        problems: [{ line: 3, problem: "bad_phone", value: "123" }],
        totalLines: 3,
        existing: 0,
        optedOut: 0,
      }),
    );
    api.runImport.mockReturnValue(ok({ created: 1, updated: 0, keptOptedOut: 0, problems: [] }));
    render(<ImportSheet botId="b1" onDone={vi.fn()} />);
    fireEvent.change(screen.getByTestId("wa-import-paste"), {
      target: { value: "Name,Phone\nPriya,9800000011\nBad,123" },
    });
    fireEvent.click(screen.getByTestId("wa-import-check"));
    await screen.findByTestId("wa-import-summary");
    expect(screen.getByTestId("wa-import-problems").textContent).toContain(
      'Line 3: "123" isn\'t a phone number.',
    );

    const run = screen.getByTestId("wa-import-run") as HTMLButtonElement;
    expect(run.disabled).toBe(true);
    fireEvent.click(screen.getByRole("switch", { name: new RegExp(`^${WA_B.purposes.reminder}`) }));
    expect(run.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("wa-import-statement"), { target: { value: "too short" } });
    expect(run.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("wa-import-statement"), {
      target: { value: "They ticked the WhatsApp box on our sign-up form." },
    });
    expect(run.disabled).toBe(false);
    fireEvent.click(run);
    await screen.findByTestId("wa-import-done");
    expect(api.runImport).toHaveBeenCalledWith(
      expect.objectContaining({
        purposes: ["reminder"],
        mapping: { phone: 1 },
        defaultCountryCode: "91",
      }),
    );
  });
});
