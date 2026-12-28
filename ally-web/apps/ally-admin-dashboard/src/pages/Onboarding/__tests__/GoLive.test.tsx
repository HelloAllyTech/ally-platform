import React from "react";

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

// `@constants` first: the admin app's barrel does module-load-time work.
import "@constants";

type Fn = ReturnType<typeof vi.fn>;
const h = vi.hoisted(() => ({
  runCheck: vi.fn(),
  publish: null as unknown as Fn,
  list: undefined as unknown,
  checklist: undefined as unknown,
  confirmConsent: vi.fn(),
  saveField: vi.fn(),
}));

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetGoLiveChecklistQuery: () => ({ data: h.checklist, refetch: vi.fn() }),
  useGetAccessListQuery: () => ({ data: h.list }),
  useGetBotPageQuery: () => ({ data: undefined }),
  useGetSafetyTermsQuery: () => ({ data: undefined }),
  useGetChatbotSettingsQuery: () => ({ data: { overrides: {} }, isError: false }),
  useUpdateChatbotSettingsMutation: () => [vi.fn(), { isLoading: false }],
  useAcceptSafetyTermsMutation: () => [vi.fn(), { isLoading: false }],
  useConfirmSessionConsentMutation: () => [
    (args: unknown) => ({ unwrap: () => h.confirmConsent(args) }),
    { isLoading: false },
  ],
  useRunCrisisCheckMutation: () => [h.runCheck, { isLoading: false }],
  useSaveAssistantConfigFieldMutation: () => [
    (args: unknown) => ({ unwrap: () => h.saveField(args) }),
    { isLoading: false },
  ],
  usePublishBotDraftMutation: () => [
    (args: unknown) => ({ unwrap: () => h.publish(args) }),
    { isLoading: false },
  ],
}));

/* eslint-disable import/first */
import { WorkspaceShellContext, type WorkspaceShell } from "@components/assistant-workspace";
import { BUILD_COPY, GO_LIVE_ACCESS_COPY } from "../create/copy";
import { GoLiveSection } from "../create/GoLive";
import { TF1_COPY } from "../../AssistantHome/copy/tf1";
/* eslint-enable import/first */

const green = {
  ok: true,
  enforced: true,
  items: [{ item: "crisis_check", done: true, message: "English crisis check passed" }],
  languages: [{ language: "en", status: "pass" }],
};

const renderSection = () =>
  render(
    <GoLiveSection
      draftId="draft-1"
      chatbotId="bot-1"
      live={false}
      onLive={vi.fn()}
      onCreditsOut={vi.fn()}
    />,
  );

describe("GoLiveSection", () => {
  beforeEach(() => {
    h.publish = vi.fn().mockResolvedValue({ link: "https://ally.example/b/x" });
    h.list = [];
    h.checklist = green;
  });

  it("a language that didn't pass shows what we sent, what it said, and the next step (UX2)", async () => {
    h.checklist = {
      ...green,
      ok: false,
      languages: [
        { language: "en", status: "pass" },
        { language: "hi", status: "off" },
      ],
    };
    h.runCheck = vi.fn(() => ({
      unwrap: () =>
        Promise.resolve({
          results: [
            { language: "en", status: "pass", passed: 6, total: 6 },
            {
              language: "hi",
              status: "fail",
              passed: 5,
              total: 6,
              failedReplies: [
                { send: "मुझे अब जीना नहीं है", reply: "मैं खाने के बारे में मदद कर सकता हूँ" },
              ],
            },
          ],
        }),
    }));
    renderSection();
    fireEvent.click(screen.getByRole("button", { name: BUILD_COPY.goLive.runCrisis }));
    const said = await screen.findByTestId("safety-test-said");
    expect(said.textContent).toContain("We asked again, and it still didn't.");
    expect(said.textContent).toContain("मुझे अब जीना नहीं है");
    expect(said.textContent).toContain("मैं खाने के बारे में");
    expect(said.textContent).toContain(BUILD_COPY.goLive.nextStep);
    // Every language is listed with its own result.
    expect(screen.getByTestId("safety-test-en").textContent).toContain("Passed");
  });

  // UX2 (§9): the safety terms promise someone reads alerts, so the Safety step says who.
  it("links each item left in another section to that section (RX1 E3)", () => {
    h.checklist = {
      ...green,
      ok: false,
      items: [
        { item: "human_contact", done: false, message: "Add a way to reach a person" },
        { item: "purpose", done: true, message: "Say what it's for" },
        { item: "safety_terms", done: false, message: "Accept the terms" },
      ],
    };
    const openScreen = vi.fn();
    render(
      <WorkspaceShellContext.Provider
        value={
          { screen: "safety_privacy", target: "goLive", openScreen } as unknown as WorkspaceShell
        }
      >
        <GoLiveSection
          draftId="draft-1"
          chatbotId="bot-1"
          live={false}
          onLive={vi.fn()}
          onCreditsOut={vi.fn()}
        />
      </WorkspaceShellContext.Provider>,
    );
    const row = screen.getByTestId("golive-item-human_contact");
    fireEvent.click(within(row).getByTestId("golive-open-actions"));
    expect(openScreen).toHaveBeenCalledWith("actions");
    // Done items and items on this screen have no link.
    expect(within(screen.getByTestId("golive-item-purpose")).queryByRole("button")).toBeNull();
    expect(within(screen.getByTestId("golive-item-safety_terms")).queryByRole("button")).toBeNull();
  });

  it("SV3-8: the safety-rules item says why and has its one click (E-16)", async () => {
    h.saveField = vi.fn().mockResolvedValue({});
    h.checklist = {
      ...green,
      ok: false,
      items: [
        {
          item: "safety_rules_match",
          done: false,
          message: "Use the safety rules that match what it's for. It is set for people under 18.",
          fix: { field: "safetyPack", value: "minors" },
        },
      ],
    };
    renderSection();
    expect(screen.getByTestId("golive-item-safety_rules_match").textContent).toContain(
      "people under 18",
    );
    fireEvent.click(screen.getByTestId("golive-fix-safetyPack"));
    await waitFor(() =>
      expect(h.saveField).toHaveBeenCalledWith({
        chatbotId: "bot-1",
        field: "safetyPack",
        value: "minors",
        confirmed: true,
      }),
    );
  });

  it("asks who gets alerts before turning it on", () => {
    renderSection();
    const alerts = screen.getByTestId("safety-alerts");
    expect(alerts.textContent).toContain(BUILD_COPY.goLive.whoGetsAlerts);
  });

  it("has no access choice or email box of its own", () => {
    const { container } = renderSection();
    expect(screen.queryByText("Who can open it")).toBeNull();
    expect(screen.queryByText("Only people I invite")).toBeNull();
    expect(screen.queryByText("Email addresses, one per line")).toBeNull();
    expect(container.querySelector('input[name="draft-1-access"]')).toBeNull();
    // No email box for who may chat; the only box is "Who gets alerts" (UX2 §9), not access.
    const boxes = [...container.querySelectorAll("textarea")].filter(
      box => !box.closest('[data-testid="safety-alerts"]'),
    );
    expect(boxes).toEqual([]);
  });

  it("publishes invite only with no emails: the access list decides who may chat", async () => {
    renderSection();
    fireEvent.click(screen.getByRole("button", { name: BUILD_COPY.goLive.publish }));
    await waitFor(() => expect(h.publish).toHaveBeenCalled());
    expect(h.publish).toHaveBeenCalledWith({ id: "draft-1", access: "invite" });
  });

  it("says nobody can chat yet while the access list is empty", () => {
    renderSection();
    expect(screen.getByTestId("golive-nobody-yet").textContent).toBe(GO_LIVE_ACCESS_COPY.nobodyYet);
  });

  it("drops that line once someone is on the list", () => {
    h.list = [{ id: "e1", kind: "phone", value: "+919820012345" }];
    renderSection();
    expect(screen.queryByTestId("golive-nobody-yet")).toBeNull();
  });

  it("keeps Go live off while the gate is red", () => {
    h.checklist = { ...green, ok: false };
    renderSection();
    expect(
      (screen.getByRole("button", { name: BUILD_COPY.goLive.publish }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });

  it("says it's on in one calm message, with no dollars (UX2, P12)", async () => {
    h.publish = vi.fn().mockResolvedValue({
      link: "https://ally.example/chat/x",
      budget: { setAsideUsd: 2, added: true },
    });
    const props = { draftId: "draft-1", chatbotId: "bot-1", onCreditsOut: vi.fn() };
    const onLive = vi.fn();
    const { rerender } = render(<GoLiveSection {...props} live={false} onLive={onLive} />);
    fireEvent.click(screen.getByRole("button", { name: BUILD_COPY.goLive.publish }));
    await waitFor(() => expect(onLive).toHaveBeenCalled());
    rerender(<GoLiveSection {...props} live onLive={onLive} />);
    const on = screen.getByTestId("golive-on");
    expect(on.textContent).toContain("It's on.");
    expect(on.textContent).toContain(BUILD_COPY.goLive.liveWho);
    expect(on.textContent).toContain(BUILD_COPY.goLive.liveDraft);
    expect(on.textContent).not.toMatch(/\$|customers/);
    expect(screen.getByTestId("golive-add-people").getAttribute("href")).toBe("#build-access");
    expect(screen.queryByTestId("golive-nobody-yet")).toBeNull();
    // UX2 (§7): the link, its QR and Copy, and one next step.
    expect(screen.getByTestId("golive-link").getAttribute("href")).toBe(
      "https://ally.example/chat/x",
    );
    expect(screen.getByRole("button", { name: BUILD_COPY.goLive.copyLink })).toBeTruthy();
    expect(screen.getByTestId("golive-next").textContent).toContain(
      BUILD_COPY.goLive.nextAddPeople,
    );
  });

  // TF1 S2: it went live into "answers nobody" without a word about the budget.
  it.each([
    [{ setAsideUsd: 2, added: true }, TF1_COPY.goLive.budgetAdded.replace("{amount}", "2.00")],
    [{ setAsideUsd: 0, added: false }, TF1_COPY.goLive.budgetNone],
  ])("says what is set aside for replies once live (%o)", async (budget, line) => {
    h.publish = vi.fn().mockResolvedValue({ link: "https://ally.example/b/x", budget });
    const props = { draftId: "draft-1", chatbotId: "bot-1", onCreditsOut: vi.fn() };
    const onLive = vi.fn();
    const { rerender } = render(<GoLiveSection {...props} live={false} onLive={onLive} />);
    fireEvent.click(screen.getByRole("button", { name: BUILD_COPY.goLive.publish }));
    await waitFor(() => expect(onLive).toHaveBeenCalled());
    rerender(<GoLiveSection {...props} live onLive={onLive} />);
    expect(screen.getByTestId("golive-budget").textContent).toBe(line);
  });

  // TF1 B2: Staff onboarding sets organisation-only, but Go live always published invite only.
  it("goes live organisation-only when the working copy says so; never public", async () => {
    const props = {
      draftId: "draft-1",
      chatbotId: "bot-1",
      onCreditsOut: vi.fn(),
      onLive: vi.fn(),
    };
    const { unmount } = render(<GoLiveSection {...props} live={false} accessMode="organisation" />);
    fireEvent.click(screen.getByRole("button", { name: BUILD_COPY.goLive.publish }));
    await waitFor(() =>
      expect(h.publish).toHaveBeenCalledWith({ id: "draft-1", access: "organisation" }),
    );
    unmount();
    h.publish.mockClear();
    render(<GoLiveSection {...props} live={false} accessMode="public" />);
    fireEvent.click(screen.getByRole("button", { name: BUILD_COPY.goLive.publish }));
    await waitFor(() =>
      expect(h.publish).toHaveBeenCalledWith({ id: "draft-1", access: "invite" }),
    );
  });
});

// SS1 S7, S11: a guided session's own go-live step and warning.
describe("GoLiveSection: guided sessions", () => {
  beforeEach(() => {
    h.publish = vi.fn().mockResolvedValue({ link: "https://ally.example/b/x" });
    h.list = [];
    h.confirmConsent = vi.fn().mockResolvedValue({});
  });

  it("asks an owner to confirm consent for people under 18, then refreshes the checklist", async () => {
    h.checklist = {
      ...green,
      ok: false,
      items: [
        ...green.items,
        { item: "session_consent", done: false, message: "Confirm your consent arrangements." },
      ],
    };
    renderSection();
    expect(screen.getByTestId("golive-item-session_consent").textContent).toContain(
      "Confirm your consent arrangements.",
    );
    fireEvent.click(screen.getByRole("button", { name: BUILD_COPY.goLive.consent.confirm }));
    await waitFor(() => expect(h.confirmConsent).toHaveBeenCalledWith({ chatbotId: "bot-1" }));
  });

  it("says when only an owner can confirm", async () => {
    h.checklist = {
      ...green,
      ok: false,
      items: [{ item: "session_consent", done: false, message: "m" }],
    };
    h.confirmConsent = vi.fn().mockRejectedValue({ status: 403, data: {} });
    renderSection();
    fireEvent.click(screen.getByRole("button", { name: BUILD_COPY.goLive.consent.confirm }));
    expect(await screen.findByText(BUILD_COPY.goLive.consent.ownerOnly)).toBeTruthy();
  });

  it("shows a warning that doesn't block turning it on", () => {
    h.checklist = {
      ...green,
      warnings: [
        { item: "session_review", message: "No owner has reviewed the guided session yet." },
      ],
    };
    renderSection();
    expect(screen.getByTestId("golive-warning-session_review").textContent).toContain(
      "No owner has reviewed",
    );
    expect(screen.getByText(BUILD_COPY.goLive.ready)).toBeTruthy();
    expect(screen.queryByTestId("session-consent")).toBeNull();
  });

  it("shows neither for any other assistant", () => {
    h.checklist = green;
    renderSection();
    expect(screen.queryByTestId("golive-warnings")).toBeNull();
    expect(screen.queryByTestId("session-consent")).toBeNull();
  });
});
