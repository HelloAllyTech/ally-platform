import "@constants";

import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { TemplateInstallResult, TemplateLeverOutcome } from "@types";

const h = vi.hoisted(() => ({ save: vi.fn() }));
vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useSaveAssistantConfigFieldMutation: () => [h.save],
}));

import { leverValueWords } from "../leverValueWords";
import { TemplateResult } from "../TemplateSetup";

const none: TemplateLeverOutcome = {
  applied: [],
  same: [],
  kept: [],
  toConfirm: [],
  refused: [],
  later: [],
};

const result = (levers: Partial<TemplateLeverOutcome>): TemplateInstallResult => ({
  template: { id: "callback_requests", name: "Callback requests" },
  added: [],
  skipped: [],
  pack: { outcome: "none" },
  checkups: 0,
  examples: 0,
  channels: null,
  levers: { ...none, ...levers },
});

const WHO = {
  key: "who_can_chat",
  label: "Who can chat",
  field: "accessMode",
  value: { whatsapp: "listed", chatPage: "organisation" },
};

const resolves = (value: unknown) => ({ unwrap: () => Promise.resolve(value) });
const rejects = (message: string) => ({
  unwrap: () => Promise.reject({ status: 409, data: { message } }),
});

describe("TemplateResult: the settings a template sets", () => {
  beforeEach(() => h.save.mockReset());

  it("names what it set, what it kept and what was refused, and nothing for the rest", () => {
    render(
      <TemplateResult
        result={result({
          applied: [
            { key: "greeting", label: "Greeting" },
            { key: "suggested_questions", label: "Suggested questions" },
          ],
          kept: [{ key: "how_it_sounds", label: "How it sounds" }],
          same: [{ key: "answer_mode", label: "Answer mode" }],
          refused: [
            {
              key: "start_notice",
              label: "Start notice",
              message: "It must say an AI answers and people may read the chat.",
            },
          ],
          later: [{ key: "reply_style", label: "Reply style", phase: 5 }],
        })}
        onDone={vi.fn()}
      />,
    );
    expect(
      screen.getByText(
        "Also set from the template: Greeting, Suggested questions. You can undo any of them in History.",
      ),
    ).toBeTruthy();
    expect(screen.getByText("You’d already set How it sounds, so we kept yours.")).toBeTruthy();
    expect(
      screen.getByText(
        "Start notice wasn’t set: It must say an AI answers and people may read the chat.",
      ),
    ).toBeTruthy();
    // Already the same, and not built yet: nothing for the author to do or know.
    expect(screen.queryByText(/Answer mode/)).toBeNull();
    expect(screen.queryByText(/Reply style/)).toBeNull();
  });

  it("says nothing about settings when the template sets none", () => {
    render(<TemplateResult result={result({})} onDone={vi.fn()} />);
    expect(screen.queryByText(/set from the template/)).toBeNull();
    expect(screen.queryByTestId("template-lever-offers")).toBeNull();
  });

  it("offers a setting that asks first, in plain words, and saves it only on its own yes", async () => {
    h.save.mockReturnValue(resolves({ staged: false }));
    render(
      <TemplateResult result={result({ toConfirm: [WHO] })} chatbotId="bot-1" onDone={vi.fn()} />,
    );
    const offers = screen.getByTestId("template-lever-offers");
    expect(within(offers).getByText("The template suggests these too. Use them?")).toBeTruthy();
    const row = screen.getByTestId("lever-offer-who_can_chat");
    expect(row.textContent).toContain(
      "Who can chat: WhatsApp: only the people on its list; chat page: people in your organisation",
    );
    expect(h.save).not.toHaveBeenCalled();

    fireEvent.click(within(row).getByRole("button", { name: "Use this: Who can chat" }));
    await waitFor(() => expect(within(row).getByText("Done.")).toBeTruthy());
    expect(h.save).toHaveBeenCalledWith({
      chatbotId: "bot-1",
      field: "accessMode",
      value: { whatsapp: "listed", chatPage: "organisation" },
      confirmed: true,
    });
    expect(within(row).queryByRole("button")).toBeNull();
  });

  it("says a confirmed setting waits for Apply on a live good bot", async () => {
    h.save.mockReturnValue(resolves({ staged: true }));
    render(
      <TemplateResult result={result({ toConfirm: [WHO] })} chatbotId="bot-1" onDone={vi.fn()} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Use this: Who can chat" }));
    await waitFor(() => expect(screen.getByText("Done. It’s waiting for Apply.")).toBeTruthy());
  });

  it("shows the setting's own reason when it can't be saved, and lets the author try again", async () => {
    h.save.mockReturnValue(rejects("Only an author can make this setting less strict."));
    render(
      <TemplateResult result={result({ toConfirm: [WHO] })} chatbotId="bot-1" onDone={vi.fn()} />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Use this: Who can chat" }));
    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toBe(
        "Only an author can make this setting less strict.",
      ),
    );
    expect(screen.getByRole("button", { name: "Use this: Who can chat" })).toBeTruthy();
  });

  it("offers nothing without a good bot to save to (setup writes them all)", () => {
    render(<TemplateResult result={result({ toConfirm: [WHO] })} onDone={vi.fn()} />);
    expect(screen.queryByTestId("template-lever-offers")).toBeNull();
  });
});

describe("leverValueWords", () => {
  it("reads each setting that asks first as the author sees it elsewhere", () => {
    expect(leverValueWords("how_much_it_reads", "focused")).toBe(
      "Focused: fewer passages, and only close ones",
    );
    expect(leverValueWords("audience_age", "adults")).toBe("Adults only");
    expect(leverValueWords("who_can_chat", { whatsapp: "anyone" })).toBe(
      "WhatsApp: anyone who messages it",
    );
    expect(
      leverValueWords("what_it_keeps", {
        remembersPeople: false,
        keepChatsDays: 30,
        neverRemember: ["Health details", " "],
      }),
    ).toBe(
      "Doesn’t remember people between chats. Keeps chats for 30 days. Never remembers: Health details",
    );
    expect(leverValueWords("start_notice", "  An AI answers here.  ")).toBe(
      "“An AI answers here.”",
    );
    expect(leverValueWords("age_check", { on: true, minimumAge: 18 })).toBe("On, for 18 and over");
    expect(leverValueWords("age_check", { on: false })).toBe("Off");
    expect(
      leverValueWords("risk_ladder", {
        possible: "ask_first",
        at_risk: "hand_over",
        emergency: null,
        safeguarding: null,
      }),
    ).toBe("A possible sign of risk: ask first; At risk: also hand over to a person");
    expect(
      leverValueWords("risk_ladder", [
        { level: "safeguarding", step: "hand_over" },
        { level: "emergency", step: "show_resources" },
      ]),
    ).toBe(
      "A worry about a child: also hand over to a person; An emergency: show crisis resources",
    );
    expect(leverValueWords("risk_ladder", [])).toBe("Default for its safety pack");
    expect(leverValueWords("risk_ladder", { possible: null, at_risk: null })).toBe(
      "Default for its safety pack",
    );
  });

  it("gives nothing for a value it can't read", () => {
    expect(leverValueWords("how_much_it_reads", "custom")).toBeNull();
    expect(leverValueWords("who_can_chat", {})).toBeNull();
    expect(leverValueWords("what_it_keeps", 3)).toBeNull();
    expect(leverValueWords("age_check", { on: true })).toBeNull();
  });
});
