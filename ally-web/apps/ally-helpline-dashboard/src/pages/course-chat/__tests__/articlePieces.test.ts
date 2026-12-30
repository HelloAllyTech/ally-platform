import { describe, expect, it } from "vitest";

import { articlePieces } from "../articlePieces";

const words = (n: number) => Array.from({ length: n }, (_, i) => `w${i}`).join(" ");
const text = (html: string) => new DOMParser().parseFromString(html, "text/html").body.textContent;

describe("articlePieces", () => {
  it("keeps every word of the article, in order", () => {
    const html = `<h2>One</h2><p>${words(80)}</p><p>${words(30)}</p><h2>Two</h2><ul><li>a</li><li>b</li></ul>`;
    const pieces = articlePieces(html);
    const joined = pieces.map(p => (p.kind === "html" ? p.html : "")).join("");
    expect(text(joined)).toBe(text(html));
    expect(joined).toBe(html);
  });

  it("starts a new message at a heading and keeps the heading with its text", () => {
    const pieces = articlePieces(`<p>Intro.</p><h2>Next</h2><p>Body.</p>`);
    expect(pieces.map(p => (p.kind === "html" ? p.html : ""))).toEqual([
      "<p>Intro.</p>",
      "<h2>Next</h2><p>Body.</p>",
    ]);
  });

  it("cuts long text into several messages, on paragraph ends only", () => {
    const pieces = articlePieces(`<p>${words(75)}</p><p>${words(75)}</p><p>short</p>`);
    expect(pieces).toHaveLength(3);
    for (const piece of pieces) {
      expect(
        piece.kind === "html" && piece.html.startsWith("<p>") && piece.html.endsWith("</p>"),
      ).toBe(true);
    }
  });

  it("drops the empty paragraphs an editor leaves behind, but keeps pictures", () => {
    const pieces = articlePieces(`<p></p><p><br></p><p>Real.</p><p><img src="x.png" alt="x"></p>`);
    const joined = pieces.map(p => (p.kind === "html" ? p.html : "")).join("");
    expect(joined).toBe(`<p>Real.</p><p><img src="x.png" alt="x"></p>`);
  });

  it("gives nothing for an empty article", () => {
    expect(articlePieces("")).toEqual([]);
    expect(articlePieces("<p> </p>")).toEqual([]);
  });
});
