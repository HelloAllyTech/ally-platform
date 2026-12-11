import { describe, expect, it, vi } from "vitest";

import { uploadErrorText, uploadKnowledgeFile } from "../upload";

/** RX1 F2: an upload says which step failed and why, never only "Check your connection". */
describe("uploadKnowledgeFile", () => {
  const file = new File(["x"], "Fees.pdf", { type: "application/pdf" });
  const ok = {
    createUrl: vi.fn().mockResolvedValue({ presignedUrl: "https://s3/put", fileUrl: "s3://f" }),
    put: vi.fn().mockResolvedValue(undefined),
  };

  it("hands back the file's address when the URL and storage steps work", async () => {
    await expect(uploadKnowledgeFile(file, "application/pdf", ok)).resolves.toBe("s3://f");
    expect(ok.put).toHaveBeenCalledWith("https://s3/put", file, "application/pdf");
  });

  const failure = async (over: Partial<typeof ok>) => {
    try {
      await uploadKnowledgeFile(file, "application/pdf", { ...ok, ...over });
    } catch (error) {
      return uploadErrorText(error, "fallback");
    }
    throw new Error("expected a failure");
  };

  it("the URL step: the server's own words", async () => {
    expect(
      await failure({
        createUrl: vi
          .fn()
          .mockRejectedValue({ status: 400, data: { message: "Files up to 50 MB." } }),
      }),
    ).toBe("Couldn't prepare the upload: Files up to 50 MB.");
  });

  it("the storage step refused: S3's code", async () => {
    expect(
      await failure({
        put: vi.fn().mockRejectedValue({
          response: { status: 403, data: "<Error><Code>AccessDenied</Code></Error>" },
        }),
      }),
    ).toBe("The file didn't reach storage (AccessDenied).");
  });

  it("the storage step blocked before any answer: the browser", async () => {
    expect(await failure({ put: vi.fn().mockRejectedValue({ message: "Network Error" }) })).toBe(
      "The file didn't reach storage (blocked by the browser).",
    );
  });

  it("the save step, after storage: the server's own words", () => {
    expect(uploadErrorText({ step: "save", reason: "That title is taken." }, "fallback")).toBe(
      "Saved the file, but couldn't add it: That title is taken.",
    );
  });

  it("an RTK error outside the steps keeps the server's message, else the fallback", () => {
    expect(uploadErrorText({ data: { message: "No." } }, "fallback")).toBe("No.");
    expect(uploadErrorText(new Error("x"), "fallback")).toBe("fallback");
  });
});
