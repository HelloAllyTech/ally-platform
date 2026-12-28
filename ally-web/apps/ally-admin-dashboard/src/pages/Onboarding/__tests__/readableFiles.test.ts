import { describe, expect, it } from "vitest";

// `@constants` first: the admin app's barrel does module-load-time work.
import "@constants";

import { BUILD_COPY } from "../create/copy";
import { filesOk, readableFiles } from "../create/useSources";
import { fill } from "../copy";

const file = (name: string) => new File(["x"], name);

describe("readableFiles (S-67)", () => {
  it("keeps the PDF and Word files and names the .txt FAQ, instead of refusing all three", () => {
    const chosen = [file("leaflet.pdf"), file("FAQ.txt"), file("Handbook.DOCX")];
    // Before S-67 the screens checked the whole selection, so one .txt refused every file.
    expect(filesOk(chosen)).toBe(false);

    const { files, leftOut } = readableFiles(chosen);
    expect(files.map(f => f.name)).toEqual(["leaflet.pdf", "Handbook.DOCX"]);
    expect(leftOut).toEqual(["FAQ.txt"]);
    expect(filesOk(files)).toBe(true);
  });

  it("names every file it leaves out in one line", () => {
    const { leftOut } = readableFiles([file("a.txt"), file("b.png"), file("c.pdf")]);
    expect(fill(BUILD_COPY.start.leftOut, { names: leftOut.join(", ") })).toBe(
      "Left out a.txt, b.png: only PDF and Word files can be read here.",
    );
  });

  it("leaves out nothing when every file can be read", () => {
    expect(readableFiles([file("a.pdf")]).leftOut).toEqual([]);
  });
});
