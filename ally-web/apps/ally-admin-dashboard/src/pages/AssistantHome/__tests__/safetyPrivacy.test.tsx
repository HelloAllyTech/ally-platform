import React from "react";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@constants";

const h = vi.hoisted(() => ({
  settings: { overrides: {} } as {
    overrides: Record<string, unknown>;
    features?: { riskPolicyV2: boolean };
  },
  put: vi.fn(),
  approve: vi.fn(),
  review: [] as unknown[],
  replies: [] as unknown[],
  change: vi.fn(),
}));

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetChatbotSettingsQuery: () => ({ data: h.settings, isError: false }),
  useUpdateChatbotSettingsMutation: () => [h.put, { isLoading: false }],
  useGetKnowledgeReviewQuery: () => ({ data: { documents: h.review } }),
  useApproveKnowledgeMutation: () => [h.approve],
  useExcludeKnowledgeMutation: () => [vi.fn()],
  useGetKnowledgeFreshnessQuery: () => ({ data: { knowledgeStaleDays: 12 } }),
  useGetChatbotDocumentsQuery: () => ({ data: [] }),
  useReadSourceAgainMutation: () => [vi.fn(), { isLoading: false }],
  useGetChatbotsQuery: () => ({ data: { chatbots: [] } }),
  useCopyKnowledgeFromMutation: () => [vi.fn(), { isLoading: false }],
  useGetCuratedKnowledgeQuery: () => ({ data: { documents: [] } }),
  useAddKnowledgeFromPoolMutation: () => [vi.fn()],
}));

vi.mock("../useHomeList", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useHomeList: () => ({
    loading: false,
    failed: false,
    saving: false,
    error: null,
    items: h.replies,
    change: h.change,
    refetch: vi.fn(),
  }),
}));

/* eslint-disable import/first */
import { KnowledgeTools } from "../sections/KnowledgeTools";
import { QuickReplies, isLocked } from "../sections/QuickReplies";
import { SafetyPrivacy } from "../safety/SafetyPrivacy";
/* eslint-enable import/first */

const reject = (status: number, message?: string) => ({
  unwrap: () => Promise.reject({ status, data: message ? { message } : {} }),
});

beforeEach(() => {
  h.settings = { overrides: { rateLimit: 5 } };
  h.put.mockReset().mockReturnValue({ unwrap: () => Promise.resolve({ overrides: {} }) });
  h.change.mockReset().mockResolvedValue(true);
  h.review = [];
  h.replies = [];
});

describe("Safety and privacy settings", () => {
  it("saves the audience on top of the stored settings, so nothing else is wiped", async () => {
    render(<SafetyPrivacy botId="b1" canEdit />);
    fireEvent.click(screen.getByLabelText("Adults only"));
    await waitFor(() => expect(h.put).toHaveBeenCalled());
    expect(h.put).toHaveBeenCalledWith({
      id: "b1",
      settings: { rateLimit: 5, audienceAge: "adults" },
    });
  });

  it("shows the author-only refusal plainly", async () => {
    h.put.mockReturnValue(reject(403));
    render(<SafetyPrivacy botId="b1" canEdit />);
    fireEvent.click(screen.getByLabelText("Adults only"));
    expect(
      await screen.findByText(/Only an author can make this setting less strict/),
    ).toBeTruthy();
  });

  it("shows the backend's validation message", async () => {
    h.put.mockReturnValue(reject(400, "retentionDays is a whole number from 7 to 365"));
    render(<SafetyPrivacy botId="b1" canEdit />);
    const box = screen.getByLabelText(/Keep chats for/);
    fireEvent.change(box, { target: { value: "2" } });
    fireEvent.blur(box);
    expect(await screen.findByText(/whole number from 7 to 365/)).toBeTruthy();
  });

  it("offers alerts only as straight away or digest, never off", () => {
    render(<SafetyPrivacy botId="b1" canEdit />);
    const group = screen.getByTestId("safety-alerts");
    expect(group.querySelectorAll('input[type="radio"]').length).toBe(2);
  });

  it("hides the safeguarding contact while risk policy v2 is off (RX1 condition 6)", () => {
    render(<SafetyPrivacy botId="b1" canEdit />);
    expect(screen.queryByTestId("safety-safeguarding")).toBeNull();
  });

  it("saves the safeguarding contact on top of the stored settings (RX1 decision 3)", async () => {
    h.settings = { overrides: { rateLimit: 5 }, features: { riskPolicyV2: true } };
    render(<SafetyPrivacy botId="b1" canEdit />);
    const box = screen.getByTestId("safety-safeguarding");
    const [name, email] = Array.from(box.querySelectorAll("input"));
    fireEvent.change(name, { target: { value: " Anita Rao " } });
    fireEvent.change(email, { target: { value: "dsl@school.test" } });
    fireEvent.click(screen.getByText("Save safeguarding contact"));
    await waitFor(() =>
      expect(h.put).toHaveBeenCalledWith({
        id: "b1",
        settings: {
          rateLimit: 5,
          safeguardingContact: { name: "Anita Rao", email: "dsl@school.test" },
        },
      }),
    );
  });

  it("is read-only for a viewer", () => {
    render(<SafetyPrivacy botId="b1" canEdit={false} />);
    expect(screen.getByTestId("safety-audience")).toBeDisabled();
  });
});

describe("Locked quick replies", () => {
  const reply = (over: Record<string, unknown>) => ({
    id: "r1",
    kind: "crisis",
    name: "Crisis",
    patterns: ["help"],
    responseText: "Call findahelpline.com",
    active: true,
    required: true,
    state: "default",
    defaultId: null,
    defaultResponseText: null,
    ...over,
  });

  it("treats crisis, STOP and START as locked and FAQs as editable", () => {
    expect(isLocked(reply({}) as never)).toBe(true);
    expect(isLocked(reply({ kind: "command" }) as never)).toBe(true);
    expect(isLocked(reply({ kind: "faq", required: false }) as never)).toBe(false);
    expect(isLocked(reply({ kind: "faq", required: false, locked: true }) as never)).toBe(true);
  });

  it("a locked row has no reword, and saves regional numbers", async () => {
    h.replies = [reply({}), reply({ id: "r2", kind: "faq", required: false, name: "Hours" })];
    render(<QuickReplies botId="b1" canEdit />);
    // One Reword button (the FAQ), one regional-numbers button (the locked row).
    expect(screen.getAllByRole("button", { name: "Reword" }).length).toBe(1);
    fireEvent.click(screen.getByRole("button", { name: "Regional numbers to add" }));
    fireEvent.change(screen.getByLabelText("Regional numbers to add"), {
      target: { value: "1800 111\n1800 222" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save numbers" }));
    await waitFor(() =>
      expect(h.change).toHaveBeenCalledWith(
        { op: "edit", id: "r1", item: { extraNumbers: ["1800 111", "1800 222"] } },
        expect.any(Function),
      ),
    );
  });
});

describe("Knowledge review", () => {
  it("lists held sources with what was found in its words, and uses one (UX2, P15)", async () => {
    h.review = [
      {
        id: "d1",
        title: "Volunteer page",
        status: "held",
        findings: [{ kind: "phone", sample: "98******23", count: 2 }],
        examples: [
          {
            kind: "phone",
            value: "98000 11223",
            context: "Desk volunteer Meera: call 98000 11223 (10 am to 2 pm) to sign up.",
          },
        ],
      },
    ];
    h.approve.mockReturnValue({ unwrap: () => Promise.resolve() });
    render(<KnowledgeTools bot={{ id: "b1" } as never} canEdit canManage />);
    expect(screen.getByText("Volunteer page")).toBeTruthy();
    const finding = screen.getByTestId("review-finding");
    expect(finding.textContent).toContain("We found a phone number: 98000 11223");
    expect(finding.textContent).toContain("call 98000 11223 (10 am to 2 pm)");
    expect(finding.textContent).toContain("1 more like this in the same file.");
    fireEvent.click(screen.getByRole("button", { name: "It's fine, use it" }));
    await waitFor(() => expect(h.approve).toHaveBeenCalledWith({ id: "b1", documentId: "d1" }));
  });

  it("an older server's masked sample still reads plainly", () => {
    h.review = [
      {
        id: "d1",
        title: "Staff.pdf",
        status: "held",
        findings: [{ kind: "email", sample: "a***z", count: 1 }],
      },
    ];
    render(<KnowledgeTools bot={{ id: "b1" } as never} canEdit canManage />);
    expect(screen.getByTestId("review-finding").textContent).toBe(
      "We found an email address: a***z",
    );
  });

  it("only an author can approve", () => {
    h.review = [{ id: "d1", title: "Staff.pdf", status: "held", findings: [] }];
    render(<KnowledgeTools bot={{ id: "b1" } as never} canEdit canManage={false} />);
    expect(screen.getByRole("button", { name: "It's fine, use it" })).toBeDisabled();
  });
});
