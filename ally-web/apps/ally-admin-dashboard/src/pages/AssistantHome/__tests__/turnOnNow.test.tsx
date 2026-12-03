import React from "react";

import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@constants";

/** 2 Dec: turning it on from the home's header and NEXT card, through the same go-live check. */
const h = vi.hoisted(() => ({
  wc: { draftId: "d1", live: false } as unknown,
  gate: undefined as unknown,
  access: "invite" as string,
  publish: vi.fn(),
  refetch: vi.fn(),
  setStatus: vi.fn(),
}));
vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetChatbotWorkingCopyQuery: () => ({ data: h.wc, refetch: h.refetch }),
  useGetBotDraftQuery: () => ({ data: { draft: { access: { mode: h.access } } } }),
  useGetGoLiveChecklistQuery: () => ({ data: h.gate, refetch: vi.fn() }),
  usePublishBotDraftMutation: () => [
    (args: unknown) => ({ unwrap: () => h.publish(args) }),
    { isLoading: false },
  ],
  useSetChatbotStatusMutation: () => [
    (args: unknown) => ({ unwrap: () => h.setStatus(args) }),
    { isLoading: false },
  ],
}));

/* eslint-disable import/first */
import { UX3_COPY } from "../copy/ux3";
import { ResumeNow, TurnOnButton, TurnOnNow } from "../ui/TurnOnNow";
/* eslint-enable import/first */

const T = UX3_COPY.turnOn;
const READY = { ok: true, enforced: true, missing: [], items: [{ item: "purpose", done: true }] };
const NOT_READY = {
  ok: false,
  enforced: true,
  missing: [{ item: "human_contact", message: "Say how people can reach a person." }],
  items: [{ item: "human_contact", done: false }],
};

describe("Turning it on from the home", () => {
  beforeEach(() => {
    h.wc = { draftId: "d1", live: false };
    h.access = "invite";
    h.publish.mockReset();
  });

  it("turns it on from the NEXT card when the check passes, invite only, then offers Add people", async () => {
    h.gate = READY;
    h.publish.mockResolvedValue({ link: "https://x/chat/1" });
    const onAddPeople = vi.fn();
    render(<TurnOnNow botId="b1" onFix={vi.fn()} onAddPeople={onAddPeople} />);
    expect(screen.getByTestId("turn-on-now").textContent).toContain(T.ready);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: T.button }));
    });
    expect(h.publish).toHaveBeenCalledWith({ id: "d1", access: "invite" });
    expect(screen.getByTestId("turn-on-now").textContent).toContain(T.on);
    fireEvent.click(screen.getByRole("button", { name: T.addPeople }));
    expect(onAddPeople).toHaveBeenCalled();
  });

  it("says what's still needed and opens it, without a way round the check", () => {
    h.gate = NOT_READY;
    const onFix = vi.fn();
    render(<TurnOnNow botId="b1" onFix={onFix} onAddPeople={vi.fn()} />);
    const card = screen.getByTestId("turn-on-now");
    expect(card.textContent).toContain(T.needs);
    expect(card.textContent).toContain("Say how people can reach a person.");
    expect(screen.queryByRole("button", { name: T.button })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: T.fix }));
    expect(onFix).toHaveBeenCalled();
  });

  it("asks before turning on when a must-pass question failed", async () => {
    h.gate = READY;
    h.publish.mockRejectedValueOnce({
      status: 409,
      data: { errorCode: "must_pass_failed", message: "A must-pass question failed." },
    });
    h.publish.mockResolvedValueOnce({ link: "https://x/chat/1" });
    render(<TurnOnNow botId="b1" onFix={vi.fn()} onAddPeople={vi.fn()} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: T.button }));
    });
    expect(screen.getByRole("alert").textContent).toContain("A must-pass question failed.");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: T.anyway }));
    });
    expect(h.publish).toHaveBeenLastCalledWith({
      id: "d1",
      access: "invite",
      confirmMustPass: true,
    });
  });

  it("keeps an organisation-only assistant organisation-only", async () => {
    h.gate = READY;
    h.access = "organisation";
    h.publish.mockResolvedValue({ link: null });
    render(<TurnOnButton botId="b1" />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: T.button }));
    });
    expect(h.publish).toHaveBeenCalledWith({ id: "d1", access: "organisation" });
  });

  it("shows the header button only when it's ready and not on", () => {
    h.gate = NOT_READY;
    const { container, unmount } = render(<TurnOnButton botId="b1" />);
    expect(container.textContent).toBe("");
    unmount();
    h.gate = READY;
    h.wc = { draftId: "d1", live: true };
    const second = render(<TurnOnButton botId="b1" />);
    expect(second.container.textContent).toBe("");
  });
});

describe("Turning a paused assistant back on from NEXT (FX1 N17)", () => {
  it("is one press: it sets it live", async () => {
    h.setStatus.mockResolvedValue({});
    render(<ResumeNow botId="b1" label="Turn it on" />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Turn it on" }));
    });
    expect(h.setStatus).toHaveBeenCalledWith({ id: "b1", status: "live" });
  });
});
