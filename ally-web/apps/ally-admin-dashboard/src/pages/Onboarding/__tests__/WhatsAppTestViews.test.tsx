import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@api", () => ({
  useGetOutboundSettingsQuery: () => ({
    data: {
      confirmations: false,
      reminders: true,
      callbackFollowUps: false,
      quietHours: { start: "21:00", end: "08:00" },
    },
    isFetching: false,
  }),
}));

/* eslint-disable import/first */
import { SPLIT_COPY } from "../copy";
import { SkipAheadMenu, WhatsAppReplyView, skipAheadNotes } from "../WhatsAppTestViews";
/* eslint-enable import/first */

const W = SPLIT_COPY.whatsappView;
const K = SPLIT_COPY.skipAhead;

describe("WhatsAppReplyView (Good Bots phase 3)", () => {
  it("draws reply buttons that tap as in the chat", () => {
    const onTap = vi.fn();
    render(
      <WhatsAppReplyView
        view={{
          kind: "buttons",
          text: "Ready?",
          buttons: [{ title: "Yes", token: "t1" }],
          cut: [],
          dropped: 0,
        }}
        active
        onTap={onTap}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Yes" }));
    expect(onTap).toHaveBeenCalledWith("Yes", "t1");
  });

  it("says when WhatsApp cuts a label or drops choices", () => {
    render(
      <WhatsAppReplyView
        view={{
          kind: "list",
          text: "Pick one.",
          list: { button: "Choose", rows: [{ title: "How do I talk to my tee…", token: "t" }] },
          cut: [{ label: "How do I talk to my teenager?", shown: "How do I talk to my tee…" }],
          dropped: 2,
        }}
        active={false}
        onTap={vi.fn()}
      />,
    );
    expect(
      screen.getByText(W.cut("How do I talk to my teenager?", "How do I talk to my tee…")),
    ).toBeInTheDocument();
    expect(screen.getByText(W.dropped(2))).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "How do I talk to my tee…" })).toBeDisabled();
  });
});

describe("skipAheadNotes", () => {
  const settings = {
    confirmations: true,
    reminders: false,
    callbackFollowUps: true,
    quietHours: { start: "22:00", end: "07:00" },
  };

  it("uses the bot's own quiet hours", () => {
    const { title, notes } = skipAheadNotes("quiet_hours", settings);
    expect(title).toBe(K.title.quiet_hours("22:00", "07:00"));
    expect(notes).toContain(K.notes.held("07:00"));
  });

  it("names the automatic messages that still go as templates", () => {
    const { notes } = skipAheadNotes("after_window", settings);
    expect(notes).toContain(K.notes.templatesOn(`${K.notes.confirmations}, ${K.notes.followUps}`));
  });

  it("falls back to the default quiet hours and says when nothing starts", () => {
    expect(skipAheadNotes("quiet_hours", undefined).title).toBe(
      K.title.quiet_hours("21:00", "08:00"),
    );
    expect(skipAheadNotes("after_window", undefined).notes).toContain(K.notes.nothingStarts);
  });

  it("says what the next day brings", () => {
    const { notes } = skipAheadNotes("next_day", settings);
    expect(notes).toEqual([K.notes.remindersOff, K.notes.followUpsOn, K.notes.windowOpens]);
  });
});

describe("SkipAheadMenu", () => {
  it("adds what the bot's rules do then, from its own settings", () => {
    const onSkip = vi.fn();
    render(<SkipAheadMenu chatbotId="b1" disabled={false} onSkip={onSkip} />);
    fireEvent.click(screen.getByTestId("draft-test-skip-ahead"));
    fireEvent.click(screen.getByRole("button", { name: K.options.next_day }));
    expect(onSkip).toHaveBeenCalledWith({
      title: K.title.next_day,
      notes: [K.notes.remindersOn, K.notes.followUpsOff, K.notes.windowOpens],
    });
  });
});
