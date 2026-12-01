import React from "react";

import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import "@constants";

/** UX2 (§4, P6): exactly what it read and what it took from each. */
const h = vi.hoisted(() => ({
  pages: [] as unknown[],
  documents: [] as unknown[],
}));

vi.mock("@api", async importOriginal => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useGetSourcesQuery: () => ({ data: h.pages, refetch: vi.fn() }),
  // UX3: the add panel and a website that couldn't be reached.
  useGetChatbotWorkingCopyQuery: () => ({ data: undefined }),
  useGetAssistantChecklistQuery: () => ({ data: undefined }),
  useGetBotDraftSourcesQuery: () => ({ data: undefined }),
  useForgetFailedSiteMutation: () => [vi.fn(), { isLoading: false }],
  useAddBotDraftSourcesMutation: () => [vi.fn()],
  useCreateChatbotDocumentUploadUrlMutation: () => [vi.fn()],
}));
vi.mock("../useHomeList", () => ({
  useHomeList: () => ({ items: h.documents }),
}));

/* eslint-disable import/first */
import { ReadsFrom, documentStatus, readsFromSummary } from "../sections/ReadsFrom";
/* eslint-enable import/first */

const fact = (id: string, sourceUrl: string, text = `Fact ${id}`) =>
  ({ id, section: "about", text, sourceUrl, version: "1" }) as never;

beforeEach(() => {
  h.pages = [];
  h.documents = [];
});

describe("ReadsFrom", () => {
  it("one honest summary, each source with its status and its facts", () => {
    h.pages = [
      { url: "https://g.org/", title: "Home", details: 2, removed: false, eventId: null },
      { url: "https://g.org/donate", title: "Donate", details: 1, removed: false, eventId: null },
    ];
    h.documents = [
      { id: "d1", title: "Ghar-Ki-Roti.pdf", status: "indexed", private: true, archived: false },
    ];
    render(
      <ReadsFrom
        botId="b1"
        facts={[
          fact("1", "https://g.org/", "Lunch is free"),
          fact("2", "https://g.org/"),
          fact("3", "https://g.org/donate"),
          fact("4", "document:d1#page=2", "Rice at the desk"),
        ]}
      />,
    );
    expect(screen.getByTestId("reads-from-summary").textContent).toBe(
      "Learned from 2 web pages and 1 document · 4 facts",
    );
    const rows = screen.getAllByTestId("reads-from-row");
    expect(rows[0].textContent).toContain("Web page · Ready · 2 facts");
    expect(rows[0].textContent).toContain("Lunch is free");
    expect(rows[2].textContent).toContain("Document · Ready · 1 fact");
    expect(rows[2].textContent).toContain("Rice at the desk");
  });

  it("says Still reading only while something is, and why a file couldn't be read", () => {
    h.documents = [
      {
        id: "d1",
        title: "Scan.pdf",
        status: "failed",
        statusMessage: "It's a scan with no text.",
        private: true,
        archived: false,
      },
      { id: "d2", title: "Plan.docx", status: "processing", private: true, archived: false },
    ];
    render(<ReadsFrom botId="b1" facts={[]} />);
    expect(screen.getByTestId("reads-from-summary").textContent).toContain("Still reading");
    const failed = screen.getAllByTestId("reads-from-row")[0];
    expect(failed.textContent).toContain("Couldn't read");
    expect(failed.textContent).toContain("It's a scan with no text.");
    expect(failed.textContent).toContain("Try a Word file");
  });

  it("a failed file whose facts were used is partly read, not 'Couldn't read'", () => {
    expect(documentStatus({ status: "failed" } as never, 3)).toBe("partly");
    expect(documentStatus({ status: "failed" } as never, 0)).toBe("failed");
    expect(documentStatus({ status: "needs_review" } as never, 0)).toBe("held");
  });

  it("words the summary for one, many and nothing", () => {
    expect(readsFromSummary(1, 0, 1)).toBe("Learned from 1 web page · 1 fact");
    expect(readsFromSummary(0, 0, 0)).toBe(
      "Nothing to read from yet. Add your website or a document.",
    );
  });
});
