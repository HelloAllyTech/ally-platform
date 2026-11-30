import { describe, expect, it } from "vitest";

import "@constants";

import { proofLine } from "../TryIt";

import type { TestChatbotResponse } from "@types";

/** UX2 (§7, moments of proof): "Answered from page 2 of your PDF". */
const reply = (over: Partial<TestChatbotResponse>): TestChatbotResponse =>
  ({ reply: "", handledBy: "rag", citations: [], ...over }) as TestChatbotResponse;

describe("proofLine", () => {
  it("names the page and the document an answer came from", () => {
    expect(
      proofLine(
        reply({
          citations: [
            {
              passage_number: 1,
              document_title: "Ghar-Ki-Roti.pdf",
              page_from: 2,
              section_path: "",
            },
          ],
        }),
      ),
    ).toBe("It answered from page 2 of Ghar-Ki-Roti.pdf.");
  });

  it("names a web page without a page number", () => {
    expect(
      proofLine(
        reply({
          citations: [
            { passage_number: 1, document_title: "Donate food", page_from: 0, section_path: "" },
          ],
        }),
      ),
    ).toBe("It answered from Donate food.");
  });

  it("says nothing for a reply with no source", () => {
    expect(proofLine(reply({ handledBy: "declined" as never }))).toBeNull();
    expect(proofLine(reply({ citations: [] }))).toBeNull();
  });
});
