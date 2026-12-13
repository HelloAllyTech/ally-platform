import React from "react";

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@constants";

/** UX2: read the website or documents first, then ask only what they don't answer. */
const h = vi.hoisted(() => ({
  documents: [] as unknown[],
  getAnswers: vi.fn(),
}));

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetChatbotDocumentsQuery: () => ({ data: h.documents }),
  useGetUseCaseAnswersMutation: () => [(args: unknown) => ({ unwrap: () => h.getAnswers(args) })],
}));

/* eslint-disable import/first */
import { READ_FIRST_COPY as C } from "../create/copy";
import { ReadThenAsk } from "../create/ReadThenAsk";
/* eslint-enable import/first */

const TEMPLATE = {
  id: "food_bank",
  name: "Food bank",
  setup: [
    { key: "where", ask: "Where are you?", kind: "text" },
    { key: "shifts", ask: "When can volunteers help?", kind: "long_text" },
    { key: "tax", ask: "Are gifts tax-deductible?", kind: "yes_no" },
  ],
} as never;

const draft = (over: Record<string, unknown> = {}) =>
  ({
    id: "d1",
    chatbotId: "b1",
    draft: { name: "Untitled assistant" },
    crawl: { status: "idle", domain: null, pagesRead: 0 },
    learned: { facts: [] },
    ...over,
  }) as never;

const show = (props: Record<string, unknown> = {}) => {
  const onSetUp = vi.fn();
  const addAddress = vi.fn().mockResolvedValue({ failure: null });
  const utils = render(
    <ReadThenAsk
      draftId="d1"
      template={TEMPLATE}
      draft={draft()}
      busy={false}
      problem={null}
      creditsOut={false}
      addAddress={addAddress}
      addFiles={vi.fn()}
      onSetUp={onSetUp}
      onBack={vi.fn()}
      {...props}
    />,
  );
  return { ...utils, onSetUp, addAddress };
};

beforeEach(() => {
  h.documents = [];
  h.getAnswers.mockReset();
});

describe("ReadThenAsk", () => {
  it("asks what to read first; Next waits for something learned, and there's a way without", () => {
    const { addAddress } = show();
    expect(screen.getByRole("heading", { name: C.read.title })).toBeTruthy();
    expect(screen.getByTestId("read-first-next")).toBeDisabled();
    fireEvent.change(screen.getByLabelText(C.read.websiteLabel), {
      target: { value: "gharkiroti.org" },
    });
    fireEvent.click(screen.getByRole("button", { name: C.read.readIt }));
    expect(addAddress).toHaveBeenCalledWith("gharkiroti.org");
    expect(screen.getByRole("button", { name: C.read.none })).toBeTruthy();
  });

  it("offers “About this template” only when the template has a note or starter documents", () => {
    const { unmount } = show();
    expect(screen.queryByTestId("read-first-about")).toBeNull();
    unmount();
    show({
      template: { ...(TEMPLATE as object), documents: [{ title: "Read me" }] } as never,
    });
    fireEvent.click(screen.getByTestId("read-first-about"));
    expect(screen.getByRole("dialog").textContent).toContain("Read me");
  });

  it("shows the reading live, and what it has learned", () => {
    h.documents = [{ id: "doc1", title: "Ghar-Ki-Roti.pdf", status: "indexed" }];
    show({
      draft: draft({
        crawl: { status: "running", domain: "gharkiroti.org", pagesRead: 3 },
        learned: { facts: [{ id: "f1" }, { id: "f2" }] },
      }),
    });
    const progress = screen.getByTestId("read-first-progress").textContent;
    expect(progress).toContain("Reading gharkiroti.org… 3 pages so far");
    expect(progress).toContain("Ghar-Ki-Roti.pdf · Read");
    expect(screen.getByTestId("read-first-learned").textContent).toBe("2 things learned so far");
    expect(screen.getByTestId("read-first-next").textContent).toBe(C.read.nextWhileReading);
    expect(screen.getByTestId("read-first-next")).not.toBeDisabled();
  });

  it("fills what was found with where it came from, asks only the rest, and sets it up", async () => {
    h.getAnswers.mockResolvedValue({
      answers: [
        {
          key: "where",
          value: "Kothrud, Pune",
          sources: [{ title: "Ghar-Ki-Roti.pdf", url: "kb://1" }],
        },
        { key: "tax", value: true, sources: [{ title: "Donate food", url: "https://x/" }] },
      ],
      read: 12,
    });
    const { onSetUp } = show({
      draft: draft({
        crawl: { status: "done", domain: "gharkiroti.org", pagesRead: 4 },
        learned: { facts: [{ id: "f1" }] },
      }),
    });
    await act(async () => fireEvent.click(screen.getByTestId("read-first-next")));
    expect(h.getAnswers).toHaveBeenCalledWith({ draftId: "d1", template: "food_bank" });
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe(
      "We found 2 answers. 1 still needed.",
    );
    const found = screen.getAllByTestId("found-answer");
    expect(found).toHaveLength(2);
    expect(found[0].textContent).toContain("From Ghar-Ki-Roti.pdf");
    expect((found[0].querySelector("input") as HTMLInputElement).value).toBe("Kothrud, Pune");
    expect(screen.getAllByTestId("missing-answer")).toHaveLength(1);

    // The name is still a placeholder, so it's asked first.
    fireEvent.change(screen.getByTestId("read-first-name"), {
      target: { value: "Ghar Ki Roti Food Bank" },
    });
    // Changing a found answer says so instead of its source.
    fireEvent.change(found[0].querySelector("input")!, { target: { value: "Kothrud" } });
    expect(found[0].textContent).toContain(C.found.changed);

    fireEvent.click(screen.getByTestId("read-first-set-up"));
    expect(onSetUp).toHaveBeenCalledWith({ where: "Kothrud", tax: true }, "Ghar Ki Roti Food Bank");
  });

  // RX1 H3 (decision 1): a phone the owner types counts as confirmed for crisis replies; one read
  // from their pages and left as found doesn't, so ally-be is told which it was.
  it("tells the server a phone was read, not typed, unless the owner changed it", async () => {
    const PHONE = {
      id: "helpline",
      name: "Helpline",
      setup: [{ key: "helpline", ask: "What’s your helpline phone number?", kind: "phone" }],
    } as never;
    h.getAnswers.mockResolvedValue({
      answers: [
        { key: "helpline", value: "+91 20 4860 2525", sources: [{ title: "Contact", url: "x" }] },
      ],
      read: 3,
    });
    const ready = draft({
      draft: { name: "Umeed" },
      crawl: { status: "done", domain: "umeed.org", pagesRead: 2 },
      learned: { facts: [{ id: "f1" }] },
    });
    const first = show({ template: PHONE, draft: ready });
    await act(async () => fireEvent.click(screen.getByTestId("read-first-next")));
    fireEvent.click(screen.getByTestId("read-first-set-up"));
    expect(first.onSetUp).toHaveBeenCalledWith(
      { helpline: "+91 20 4860 2525", _read: ["helpline"] },
      null,
    );
    first.unmount();

    const second = show({ template: PHONE, draft: ready });
    await act(async () => fireEvent.click(screen.getByTestId("read-first-next")));
    const input = screen.getByTestId("found-answer").querySelector("input")!;
    fireEvent.change(input, { target: { value: "0731-4091122" } });
    fireEvent.click(screen.getByTestId("read-first-set-up"));
    expect(second.onSetUp).toHaveBeenCalledWith({ helpline: "0731-4091122" }, null);
  });

  it("without a website or document, asks everything; a failed look-up does the same", async () => {
    show();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: C.read.none })));
    expect(h.getAnswers).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe(C.found.titleNone);
    expect(screen.getAllByTestId("missing-answer")).toHaveLength(3);
  });

  it("a failed look-up asks everything, never a dead end", async () => {
    h.getAnswers.mockRejectedValue(new Error("down"));
    show({
      draft: draft({
        crawl: { status: "done", domain: "x.org", pagesRead: 1 },
        learned: { facts: [{ id: "f1" }] },
      }),
    });
    await act(async () => fireEvent.click(screen.getByTestId("read-first-next")));
    await waitFor(() => expect(screen.getAllByTestId("missing-answer")).toHaveLength(3));
  });
});
