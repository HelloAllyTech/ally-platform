import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vitest";

import { ChapterBody, safeHref } from "../markdown/ChapterBody";
import { parseBody, splitViews } from "../markdown/parseBody";
import { snippetParts } from "../markdown/snippet";

const BODY = `## Why it matters

A **model** learns from examples. The model then guesses.

:::deeper The three families
Classifiers pick a label. A model can also predict.

\`\`\`
:::views this is code, not a fence
\`\`\`
:::

\`\`\`mermaid alt="A loop of four steps" caption="The training loop"
flowchart LR
  A --> B
\`\`\`

:::views Do bigger models always do better?
**One view:** Scale wins.

**Another view:** Data wins.
:::

Closing paragraph with <script>alert(1)</script> and <img src=x onerror="alert(2)"> raw HTML.
[bad](javascript:alert(3)) and [good](/book/ai/foundations) links.
`;

describe("parseBody — custom blocks", () => {
  const parsed = parseBody(BODY, [{ term: "model", definition: "The learned part." }]);
  const kinds = parsed.blocks.map(b => b.kind);

  it("splits markdown, Going deeper, diagrams and Where views differ in order", () => {
    expect(kinds).toEqual(["md", "deeper", "diagram", "views", "md"]);
  });

  it("treats ::: inside a code fence as code", () => {
    const deeper = parsed.blocks[1];
    expect(deeper.kind === "deeper" && deeper.label).toBe("The three families");
    const inner = deeper.kind === "deeper" ? deeper.blocks : [];
    expect(inner).toHaveLength(1);
    expect(inner[0].kind === "md" && inner[0].text).toContain(":::views this is code");
  });

  it("reads alt and caption from the mermaid fence", () => {
    expect(parsed.blocks[2]).toMatchObject({
      kind: "diagram",
      alt: "A loop of four steps",
      caption: "The training loop",
    });
  });

  it("splits views and drops the author's own labels", () => {
    const views = parsed.blocks[3];
    expect(views.kind === "views" && views.question).toBe("Do bigger models always do better?");
    expect(views.kind === "views" && views.views.map(v => v.text)).toEqual([
      "Scale wins.",
      "Data wins.",
    ]);
    expect(splitViews("- First\n- Second")).toEqual(["First", "Second"]);
  });

  it("counts Going deeper words separately (for the Depth reading time)", () => {
    expect(parsed.words.deeper).toBeGreaterThan(0);
    expect(parsed.words.total).toBeGreaterThan(parsed.words.deeper);
  });

  it("an unclosed block ends at the end of the body", () => {
    const p = parseBody("Intro\n\n:::deeper\nNever closed");
    expect(p.blocks.map(b => b.kind)).toEqual(["md", "deeper"]);
  });

  it("assigns each glossary term to the first chunk that mentions it", () => {
    expect(
      [...parsed.glossaryByChunk.entries()].map(([id, terms]) => [id, terms.map(t => t.term)]),
    ).toEqual([[0, ["model"]]]);
  });
});

describe("rendering", () => {
  const renderBody = (depth: "full" | "essentials") =>
    render(
      <MemoryRouter>
        <ChapterBody
          parsed={parseBody(BODY, [{ term: "model", definition: "The learned part." }])}
          depth={depth}
          readingMinutes={6}
          related={() => null}
        />
      </MemoryRouter>,
    );

  it("never turns raw HTML into elements", () => {
    const { container } = renderBody("full");
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("img")).toBeNull();
    expect(container.innerHTML).not.toContain("onerror");
  });

  it("drops javascript: links and keeps in-site ones", () => {
    renderBody("full");
    expect(screen.queryByRole("link", { name: "bad" })).toBeNull();
    expect(screen.getByRole("link", { name: "good" })).toHaveAttribute(
      "href",
      "/book/ai/foundations",
    );
    expect(safeHref("data:text/html,x")).toBeNull();
    expect(safeHref("//evil.example")).toBeNull();
  });

  it("underlines a glossary term on first use only", () => {
    renderBody("full");
    const terms = screen.getAllByRole("button", { name: "model" });
    expect(terms).toHaveLength(1);
    expect(terms[0]).toHaveAttribute("aria-expanded", "false");
  });

  it("Going deeper is open under Full and folded under Essentials", () => {
    const { unmount } = renderBody("full");
    expect(screen.getByRole("button", { name: /Going deeper/ })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    unmount();
    renderBody("essentials");
    expect(screen.getByRole("button", { name: /Going deeper/ })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  });

  it("labels views itself, never with a source", () => {
    renderBody("full");
    const box = screen.getByRole("complementary", { name: "Where views differ" });
    expect(within(box).getByRole("heading", { name: "One view" })).toBeInTheDocument();
    expect(within(box).getByRole("heading", { name: "Another view" })).toBeInTheDocument();
  });

  it("wraps tables in a focusable, labelled scroll region", () => {
    render(
      <MemoryRouter>
        <ChapterBody
          parsed={parseBody("| a | b |\n|---|---|\n| 1 | 2 |")}
          depth="full"
          readingMinutes={1}
          related={() => null}
        />
      </MemoryRouter>,
    );
    const region = screen.getByRole("region", { name: "Table" });
    expect(region).toHaveAttribute("tabindex", "0");
    expect(within(region).getByRole("table")).toBeInTheDocument();
  });
});

describe("search snippets — only <mark> survives", () => {
  it("keeps marks and text", () => {
    expect(snippetParts("how a <mark>token</mark> works")).toEqual([
      { text: "how a ", mark: false },
      { text: "token", mark: true },
      { text: " works", mark: false },
    ]);
  });
  it("reduces every other tag to its text and drops scripts", () => {
    expect(
      snippetParts(
        '<b>bold</b> <img src=x onerror="alert(1)"><script>alert(2)</script><a href="javascript:x">link</a>',
      ),
    ).toEqual([{ text: "bold link", mark: false }]);
  });
  it("decodes entities as text, never as markup", () => {
    expect(snippetParts("a &lt;b&gt; <mark>c</mark>")).toEqual([
      { text: "a <b> ", mark: false },
      { text: "c", mark: true },
    ]);
  });
});
