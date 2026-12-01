import { describe, expect, it } from "vitest";

import { fileTypeOf, isInFlight, problemLine, statusLabel, statusWordOf } from "../handbookStatus";
import { overviewView } from "../handbookRun";
import { overviewOf, source } from "./harness";

describe("status words", () => {
  it.each([
    ["uploading", "Waiting"],
    ["queued", "Waiting"],
    ["reading", "Reading"],
    ["ready", "Ready"],
    ["failed", "Couldn't read"],
    ["duplicate", "Duplicate"],
  ] as const)("%s reads as %s", (status, word) => {
    expect(statusLabel(statusWordOf(status))).toBe(word);
  });

  it("treats exactly uploading, queued and reading as in flight", () => {
    expect(
      (
        ["uploading", "queued", "reading", "ready", "failed", "duplicate", "removed"] as const
      ).filter(isInFlight),
    ).toEqual(["uploading", "queued", "reading"]);
  });
});

describe("problemLine", () => {
  const failed = (errorCode: string | null) => source({ status: "failed", errorCode });

  it.each([
    ["scanned_pdf", "This PDF is a scan with no readable text. We can't read it yet."],
    ["protected_file", "This file is protected. Remove the protection and add it again."],
    ["unreadable", "We couldn't read this file. Check that it opens normally, then add it again."],
    ["too_long", "This document is too long. Split it into parts and add them separately."],
    ["no_key_points", "We couldn't find ideas worth keeping in this document."],
    ["upload_incomplete", "The upload didn't finish. Add the file again."],
    ["processing_failed", "Something went wrong while reading this. You can try again."],
  ])("says %s in plain words", (code, line) => {
    expect(problemLine(failed(code))).toBe(line);
  });

  it("names the document a duplicate repeats", () => {
    expect(problemLine(source({ status: "duplicate", duplicateOfLabel: "Document 012" }))).toBe(
      "Already added as Document 012.",
    );
  });

  it("never shows a raw code, for an unknown or missing one", () => {
    expect(problemLine(failed("brand_new_code"))).not.toContain("brand_new_code");
    expect(problemLine(failed(null))).toBe(
      "We couldn't read this document. You can remove it and add it again.",
    );
  });

  it("says nothing about a document that is fine", () => {
    expect(problemLine(source({ status: "ready" }))).toBeNull();
    expect(problemLine(source({ status: "reading" }))).toBeNull();
  });
});

describe("fileTypeOf", () => {
  it("reads only the extension, whatever the case", () => {
    expect(fileTypeOf("a.pdf")).toBe("pdf");
    expect(fileTypeOf("A.PDF")).toBe("pdf");
    expect(fileTypeOf("b.EPUB")).toBe("epub");
    expect(fileTypeOf("c.docx")).toBeNull();
    expect(fileTypeOf("pdf")).toBeNull();
    expect(fileTypeOf("archive.pdf.zip")).toBeNull();
  });

  it("returns a type, never any part of the name", () => {
    expect(["pdf", "epub", null]).toContain(fileTypeOf("Zebra-Quartz.pdf"));
  });
});

describe("overviewView", () => {
  const view = (sources: Parameters<typeof overviewOf>[0], over = {}) =>
    overviewView(overviewOf(sources, over));

  it("is empty when nothing has been added", () => {
    expect(view([])).toBe("empty");
  });

  it("is reading while anything is on its way in", () => {
    expect(view([source({ status: "queued" }), source({ id: "b" })])).toBe("reading");
  });

  it("is ready_first when no ready document is in a version, pending when some are", () => {
    expect(view([source(), source({ id: "b" })])).toBe("ready_first");
    expect(view([source({ includedInVersion: "v1" }), source({ id: "b" })])).toBe("pending");
  });

  it("is up_to_date when every ready document is in a version", () => {
    expect(view([source({ includedInVersion: "v1" })])).toBe("up_to_date");
  });

  it("is none_ready, never up_to_date, when nothing could be read", () => {
    expect(view([source({ status: "failed", errorCode: "scanned_pdf" })])).toBe("none_ready");
  });

  it("prefers the server's own state once it sends one", () => {
    expect(view([source()], { state: "running" })).toBe("running");
  });
});
