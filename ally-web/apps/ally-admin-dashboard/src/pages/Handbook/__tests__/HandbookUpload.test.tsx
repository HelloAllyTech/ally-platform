import React from "react";

import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  FakeServer,
  installFakeFetch,
  installFakeXhr,
  pdf,
  renderWithStore,
  source,
} from "./harness";

vi.mock("@api", async () => await import("../../../api/handbook"));
vi.mock("@store", () => ({
  store: { dispatch: vi.fn(), getState: vi.fn(), subscribe: vi.fn() },
}));
vi.mock("@components", () => ({
  cellTypes: new Proxy({}, { get: (_target, prop) => prop }),
}));
const toast = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

const { Handbook } = await import("../Handbook");

/**
 * Adding documents, and the owner's confidentiality rule: the original filename is never sent to
 * the server, stored, logged, or put in browser storage. These run the real page, the real RTK
 * Query slice and the real upload hook against a fake network, and then look at everything that
 * left the browser.
 *
 * The names below are invented for the test. They are deliberately distinctive so that a match
 * anywhere is unmistakable.
 */

const SECRET_BASE = "Zebra-Quartz-Ledger-Confidential";
const SECRET = `${SECRET_BASE}.pdf`;
const SECRET_EPUB = `${SECRET_BASE}-Two.epub`;

let server: FakeServer;
const consoleCalls: string[] = [];

const open = (sources: ReturnType<typeof source>[] = [], route = "/book/ai") => {
  server = new FakeServer(sources);
  installFakeFetch(server);
  installFakeXhr(server);
  return renderWithStore(<Handbook />, route);
};

const dropOnPage = (files: File[]) =>
  fireEvent.drop(screen.getByTestId("handbook-page"), {
    dataTransfer: { files, types: ["Files"] },
  });

/** Everything that went over the network, as one string a name could hide in. */
const everythingSent = (): string =>
  JSON.stringify({
    fetched: server.requests,
    // The body object itself is checked separately; here the parts that are serialised.
    puts: server.puts.map(p => ({ url: p.url, headers: p.headers })),
  });

const storageDump = (): string => {
  const dump = (s: Storage) =>
    Array.from({ length: s.length }, (_, i) => [s.key(i), s.getItem(s.key(i) as string)]);
  return JSON.stringify({ local: dump(localStorage), session: dump(sessionStorage) });
};

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  consoleCalls.length = 0;
  toast.error.mockClear();
  toast.success.mockClear();
  for (const level of ["log", "info", "warn", "error", "debug"] as const) {
    vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
      consoleCalls.push(args.map(a => String(a)).join(" "));
    });
  }
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("adding a document", () => {
  it("goes presign, then PUT to the returned address, then confirm", async () => {
    open([]);
    await screen.findByTestId("handbook-overview");
    const file = pdf(SECRET, 321);
    dropOnPage([file]);

    await waitFor(() =>
      expect(server.count("POST", "/api/v1/handbooks/ai/sources/src-1/confirm")).toBe(1),
    );

    // 1. presign: a type and a size, nothing else.
    const presign = server.requests.find(r => r.url.endsWith("/sources/presign"));
    expect(presign?.method).toBe("POST");
    expect(JSON.parse(presign?.body ?? "{}")).toEqual({ fileType: "pdf", sizeBytes: 321 });

    // 2. PUT to the presigned address, with the Content-Type the server named and nothing else.
    expect(server.puts).toHaveLength(1);
    expect(server.puts[0].url).toBe("https://storage.invalid/temp/src-1?sig=abc");
    expect(server.puts[0].headers).toEqual({ "Content-Type": "application/pdf" });
    // The admin's token must never reach the storage host.
    expect(JSON.stringify(server.puts[0].headers)).not.toMatch(/authorization/i);

    // 3. confirm: just the id in the path.
    const confirm = server.requests.find(r => r.url.endsWith("/src-1/confirm"));
    expect(confirm?.method).toBe("POST");
    expect(confirm?.body).toBe("");

    // Order: presign before the PUT before confirm.
    const order = server.requests.map(r =>
      r.url.split("?")[0].replace("/api/v1/handbooks/ai/", ""),
    );
    expect(order.indexOf("sources/presign")).toBeLessThan(order.indexOf("sources/src-1/confirm"));
  });

  it("sends the file's bytes as a bare body, never as multipart (which would carry the name)", async () => {
    open([]);
    await screen.findByTestId("handbook-overview");
    const file = pdf(SECRET);
    dropOnPage([file]);
    await waitFor(() => expect(server.puts).toHaveLength(1));

    const body = server.puts[0].body;
    expect(body).toBe(file);
    expect(body).not.toBeInstanceOf(FormData);
  });

  it("sends an EPUB with its own content type", async () => {
    open([]);
    await screen.findByTestId("handbook-overview");
    dropOnPage([new File([new Uint8Array(4)], SECRET_EPUB)]);
    await waitFor(() => expect(server.puts).toHaveLength(1));
    expect(server.puts[0].headers).toEqual({ "Content-Type": "application/epub+zip" });
    const presign = server.requests.find(r => r.url.endsWith("/sources/presign"));
    expect(JSON.parse(presign?.body ?? "{}")).toEqual({ fileType: "epub", sizeBytes: 4 });
  });

  it("accepts files chosen with the button, too", async () => {
    open([]);
    await screen.findByTestId("handbook-overview");
    fireEvent.change(screen.getByTestId("handbook-file-input"), {
      target: { files: [pdf("one.pdf"), pdf("two.pdf")] },
    });
    await waitFor(() => expect(server.puts).toHaveLength(2));
    await waitFor(() =>
      expect(server.count("POST", "/api/v1/handbooks/ai/sources/src-2/confirm")).toBe(1),
    );
  });

  it("lands on Documents when files are added from the Overview, where their progress is", async () => {
    open([]);
    await screen.findByTestId("handbook-overview");
    dropOnPage([pdf("a.pdf")]);
    expect(await screen.findByTestId("handbook-documents")).toBeInTheDocument();
  });

  it("shows the drop veil while a FILE is dragged over the page, and not for dragged text", async () => {
    open([]);
    await screen.findByTestId("handbook-overview");
    const page = screen.getByTestId("handbook-page");

    fireEvent.dragEnter(page, { dataTransfer: { types: ["text/plain"] } });
    expect(screen.queryByTestId("handbook-drop-veil")).not.toBeInTheDocument();

    fireEvent.dragEnter(page, { dataTransfer: { types: ["Files"] } });
    expect(screen.getByTestId("handbook-drop-veil")).toHaveTextContent(
      "Drop to add these documents",
    );
    fireEvent.dragLeave(page, { dataTransfer: { types: ["Files"] } });
    expect(screen.queryByTestId("handbook-drop-veil")).not.toBeInTheDocument();
  });
});

describe("the filename is never on the wire", () => {
  it("is in no request, no header, no storage, no log and no toast, across two files", async () => {
    open([]);
    await screen.findByTestId("handbook-overview");
    dropOnPage([pdf(SECRET, 111), new File([new Uint8Array(7)], SECRET_EPUB)]);

    await waitFor(() =>
      expect(server.count("POST", "/api/v1/handbooks/ai/sources/src-1/confirm")).toBe(1),
    );
    await waitFor(() =>
      expect(server.count("POST", "/api/v1/handbooks/ai/sources/src-2/confirm")).toBe(1),
    );
    await screen.findAllByTestId("handbook-row");

    // Requests: URLs, headers, bodies. Both the full name and the part without the extension.
    const sent = everythingSent();
    expect(server.requests.length).toBeGreaterThanOrEqual(4);
    expect(sent).not.toContain(SECRET_BASE);
    expect(sent.toLowerCase()).not.toContain("zebra");
    expect(sent.toLowerCase()).not.toContain("quartz");
    expect(sent.toLowerCase()).not.toContain("confidential");
    // No Content-Disposition (that is where a multipart filename lives).
    expect(sent.toLowerCase()).not.toContain("content-disposition");
    expect(sent.toLowerCase()).not.toContain("filename");

    // Browser storage.
    expect(storageDump().toLowerCase()).not.toContain("zebra");

    // Anything logged or toasted.
    expect(consoleCalls.join("\n").toLowerCase()).not.toContain("zebra");
    expect(
      JSON.stringify([...toast.error.mock.calls, ...toast.success.mock.calls]).toLowerCase(),
    ).not.toContain("zebra");
  });

  it("holds even when everything goes wrong: the failure paths carry no name either", async () => {
    open([]);
    await screen.findByTestId("handbook-overview");
    server.failingPuts.add("https://storage.invalid/temp/src-1?sig=abc");
    server.failures.set("POST /api/v1/handbooks/ai/sources/src-2/confirm", 500);
    dropOnPage([
      pdf(SECRET),
      pdf(`${SECRET_BASE}-B.pdf`),
      new File([new Uint8Array(3)], `${SECRET_BASE}.docx`),
    ]);

    await waitFor(() => expect(screen.getAllByTestId("handbook-row").length).toBe(3));
    await waitFor(() =>
      expect(
        screen
          .getAllByTestId("handbook-row")
          .every(r => r.getAttribute("data-status") === "failed"),
      ).toBe(true),
    );

    expect(everythingSent().toLowerCase()).not.toContain("zebra");
    expect(storageDump().toLowerCase()).not.toContain("zebra");
    expect(consoleCalls.join("\n").toLowerCase()).not.toContain("zebra");
    // The visible messages are the fixed lines: none says which file.
    for (const problem of screen.getAllByTestId("handbook-row-problem")) {
      expect(problem.textContent?.toLowerCase()).not.toContain("zebra");
    }
  });

  it("shows the name on the row for this page session, and only the label after a reload", async () => {
    const first = open([]);
    await screen.findByTestId("handbook-overview");
    dropOnPage([pdf(SECRET)]);
    await waitFor(() =>
      expect(server.count("POST", "/api/v1/handbooks/ai/sources/src-1/confirm")).toBe(1),
    );

    const row = await screen.findByTestId("handbook-row");
    expect(within(row).getByTestId("handbook-row-label")).toHaveTextContent("Document 001");
    expect(within(row).getByTestId("handbook-session-name")).toHaveTextContent(SECRET);
    // The name carries the capture-exclusion marker.
    expect(within(row).getByTestId("handbook-session-name")).toHaveClass("ph-no-capture");
    // The row's accessible names use the label, not the name.
    expect(screen.getByLabelText("Select Document 001")).toBeInTheDocument();
    expect(screen.queryByLabelText(new RegExp(SECRET_BASE))).not.toBeInTheDocument();

    // "Reload": a fresh page over the same server. The name was never anywhere it could come from.
    first.unmount();
    installFakeFetch(server);
    installFakeXhr(server);
    renderWithStore(<Handbook />, "/book/ai?tab=documents");
    const reloaded = await screen.findByTestId("handbook-row");
    expect(within(reloaded).getByTestId("handbook-row-label")).toHaveTextContent("Document 001");
    expect(screen.queryByTestId("handbook-session-name")).not.toBeInTheDocument();
    expect(document.body.textContent).not.toContain(SECRET_BASE);
  });
});

describe("files that can't be added", () => {
  it("turns a wrong type away on the page, in plain words, without any request", async () => {
    open([]);
    await screen.findByTestId("handbook-overview");
    dropOnPage([new File([new Uint8Array(5)], "notes.docx")]);

    const row = await screen.findByTestId("handbook-row");
    expect(row).toHaveTextContent("Only PDF and EPUB files can be added.");
    expect(row).toHaveTextContent("notes.docx"); // this session's memory only
    expect(server.count("POST", "/api/v1/handbooks/ai/sources/presign")).toBe(0);
    expect(server.puts).toHaveLength(0);

    fireEvent.click(within(row).getByRole("button", { name: "Dismiss" }));
    await waitFor(() => expect(screen.queryByTestId("handbook-row")).not.toBeInTheDocument());
  });

  it("turns an oversize file away, saying to split it", async () => {
    open([]);
    await screen.findByTestId("handbook-overview");
    const big = new File([new Uint8Array(1)], "big.pdf");
    Object.defineProperty(big, "size", { value: 51 * 1024 * 1024 });
    dropOnPage([big]);
    expect(await screen.findByTestId("handbook-row-problem")).toHaveTextContent(
      "This file is over 50 MB. Split it into parts and add them separately.",
    );
    expect(server.count("POST", "/api/v1/handbooks/ai/sources/presign")).toBe(0);
  });

  it("turns an empty file away", async () => {
    open([]);
    await screen.findByTestId("handbook-overview");
    dropOnPage([new File([], "empty.pdf")]);
    expect(await screen.findByTestId("handbook-row-problem")).toHaveTextContent(
      "This file is empty.",
    );
  });

  it("says so when the server refuses to reserve a document, and sends nothing to storage", async () => {
    open([]);
    await screen.findByTestId("handbook-overview");
    server.failures.set("POST /api/v1/handbooks/ai/sources/presign", 400);
    dropOnPage([pdf("a.pdf")]);
    expect(await screen.findByTestId("handbook-row-problem")).toHaveTextContent(
      "We couldn't add this file. Try again in a moment.",
    );
    expect(server.puts).toHaveLength(0);
  });

  it("lets one failed file fail alone: the others still finish", async () => {
    open([]);
    await screen.findByTestId("handbook-overview");
    // The second file's upload is refused by storage.
    server.failingPuts.add("https://storage.invalid/temp/src-2?sig=abc");
    dropOnPage([pdf("first.pdf"), pdf("second.pdf"), pdf("third.pdf")]);

    await waitFor(() =>
      expect(server.count("POST", "/api/v1/handbooks/ai/sources/src-1/confirm")).toBe(1),
    );
    await waitFor(() =>
      expect(server.count("POST", "/api/v1/handbooks/ai/sources/src-3/confirm")).toBe(1),
    );
    // The failed one is never confirmed, and the empty row it reserved is cleared.
    expect(server.count("POST", "/api/v1/handbooks/ai/sources/src-2/confirm")).toBe(0);
    await waitFor(() =>
      expect(server.count("DELETE", "/api/v1/handbooks/ai/sources/src-2")).toBe(1),
    );

    const failed = await screen.findByText(
      "The upload didn't finish. Check your connection, then try again.",
    );
    expect(failed).toBeInTheDocument();
    const rows = screen.getAllByTestId("handbook-row");
    expect(rows.filter(r => r.getAttribute("data-status") === "failed")).toHaveLength(1);
  });

  it("tries a failed upload again from the file still held in the page", async () => {
    open([]);
    await screen.findByTestId("handbook-overview");
    server.failingPuts.add("https://storage.invalid/temp/src-1?sig=abc");
    dropOnPage([pdf("flaky.pdf")]);
    const row = await screen.findByText(
      "The upload didn't finish. Check your connection, then try again.",
    );

    fireEvent.click(
      within(row.closest("tr") as HTMLElement).getByRole("button", { name: "Try again" }),
    );
    // A fresh label and address; this one is allowed through.
    await waitFor(() =>
      expect(server.count("POST", "/api/v1/handbooks/ai/sources/src-2/confirm")).toBe(1),
    );
    expect(server.puts.map(p => p.url)).toEqual([
      "https://storage.invalid/temp/src-1?sig=abc",
      "https://storage.invalid/temp/src-2?sig=abc",
    ]);
  });
});
