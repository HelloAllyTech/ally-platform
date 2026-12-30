import React from "react";

import { fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  outbound: { current: undefined as unknown },
  asked: vi.fn(),
}));

vi.mock("@api", () => ({
  useGetOutboundSettingsQuery: (id: string, options?: { skip?: boolean }) => {
    h.asked(id, options);
    return { data: options?.skip ? undefined : h.outbound.current };
  },
}));

// eslint-disable-next-line import/first
import { FOLLOW_UPS_COPY as C } from "../followUps/copy";
// eslint-disable-next-line import/first
import { EXAMPLE_END, FollowUpsPreview } from "../followUps/FollowUpsPreview";

/** A library tab switches on mouse-down (what Radix listens for), not on click. */
const pickTab = (name: string | RegExp) =>
  fireEvent.mouseDown(screen.getByRole("tab", { name }), { button: 0 });

const fill = (text: string, values: Record<string, string | number>) =>
  text.replace(/\{(\w+)\}/g, (_m, key: string) => String(values[key] ?? ""));

/** The lever's value as the config snapshot sends it (`followUpsLever` in ally-be). */
const lever = (over: Record<string, unknown> = {}) => ({
  on: true,
  delayHours: 24,
  text: "Checking in. How did your plan go?",
  textHi: null,
  textHiLatn: "Namaste, aapka plan kaisa raha?",
  templateName: null,
  quietStart: null,
  quietEnd: null,
  nightMode: true,
  checkIns: [
    {
      id: "next_day",
      after: "session",
      delayHours: 24,
      text: {
        en: "Checking in. How did your plan go?",
        "hi-latn": "Namaste, aapka plan kaisa raha?",
      },
    },
  ],
  ...over,
});

const preview = (value: unknown) => render(<FollowUpsPreview chatbotId="b1" value={value} />);

describe("FollowUpsPreview (Good Bots phase 5)", () => {
  beforeEach(() => {
    h.outbound.current = { quietHours: { start: "21:00", end: "08:00" } };
    h.asked.mockReset();
  });

  it("says follow-ups are off, and which setting turns them on", () => {
    preview(lever({ on: false, checkIns: [] }));
    expect(screen.getByText(C.off)).toBeTruthy();
    expect(screen.queryByTestId("follow-up-0")).toBeNull();
    expect(h.asked).toHaveBeenCalledWith("b1", { skip: true });
  });

  it("shows each check-in's words and when it goes for a session ending at the example time", () => {
    expect(EXAMPLE_END).toBe("20:00");
    preview(lever());
    const first = within(screen.getByTestId("follow-up-0"));
    expect(
      first.getByText(fill(C.checkIn, { n: 1, delay: fill(C.hours.other, { n: 24 }) })),
    ).toBeTruthy();
    expect(first.getByText("Checking in. How did your plan go?")).toBeTruthy();
    expect(first.getByTestId("follow-up-0-when").textContent).toContain(
      fill(C.sendsAt[1], { at: "20:00" }),
    );
    // Exactly 24 hours later, with no template: outside the window, so not sent.
    expect(first.getByTestId("follow-up-0-how").textContent).toBe(C.how.skipped);
  });

  it("switches language, and says when a language falls back to another", () => {
    preview(lever());
    pickTab(C.languageNames["hi-latn"]);
    expect(screen.getByText("Namaste, aapka plan kaisa raha?")).toBeTruthy();
    expect(screen.queryByRole("tab", { name: C.languageNames.hi })).toBeNull();
  });

  it("follows the good bot's own quiet hours when the follow-ups set none, and says so", () => {
    h.outbound.current = { quietHours: { start: "19:00", end: "09:00" } };
    preview(
      lever({
        checkIns: [
          { id: "soon", after: "session", delayHours: 2, text: { en: "Quick check." } },
          {
            id: "later",
            after: "session",
            delayHours: 48,
            text: { en: "Two days on." },
            templateName: "check_in_2",
          },
        ],
      }),
    );
    expect(h.asked).toHaveBeenCalledWith("b1", { skip: false });
    // 20:00 + 2h = 22:00, inside 19:00 to 09:00: held to 09:00 the next day, 13 hours after.
    const soon = within(screen.getByTestId("follow-up-0"));
    expect(soon.getByTestId("follow-up-0-when").textContent).toBe(
      `${fill(C.sendsAt[1], { at: "09:00" })} ${C.moved}`,
    );
    expect(soon.getByTestId("follow-up-0-how").textContent).toBe(C.how.text);
    const later = within(screen.getByTestId("follow-up-1"));
    expect(later.getByTestId("follow-up-1-how").textContent).toBe(
      fill(C.how.template, { name: "check_in_2" }),
    );
    expect(screen.getByText(fill(C.rule.quietBot, { start: "19:00", end: "09:00" }))).toBeTruthy();
    expect(screen.getByText(C.rule.night)).toBeTruthy();
  });

  it("uses the follow-ups' own quiet hours and leaves night mode out when it is off", () => {
    preview(lever({ quietStart: "23:00", quietEnd: "06:00", nightMode: false }));
    expect(h.asked).toHaveBeenCalledWith("b1", { skip: true });
    expect(screen.getByText(fill(C.rule.quiet, { start: "23:00", end: "06:00" }))).toBeTruthy();
    expect(screen.queryByText(C.rule.night)).toBeNull();
    expect(screen.getByText(fill(C.rule.more, { n: 3 }))).toBeTruthy();
  });
});
