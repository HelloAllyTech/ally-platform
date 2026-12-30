import { render, screen } from "@testing-library/react";

import { ReplyText, parseBlocks, safeHref } from "../components/ReplyText";

const draw = (text: string) => render(<ReplyText text={text} />).container;

describe("ReplyText: the markdown a reply may carry", () => {
  it("draws bold, italic and inline code", () => {
    const box = draw("This is **bold**, *italic* and `code`.");
    expect(box.querySelector("strong")).toHaveTextContent("bold");
    expect(box.querySelector("em")).toHaveTextContent("italic");
    expect(box.querySelector("code")).toHaveTextContent("code");
    expect(box).toHaveTextContent("This is bold, italic and code.");
  });

  it("nests italic and a link inside bold, a few levels deep and no further", () => {
    const box = draw("**a *b* [c](https://example.com/c)**");
    expect(box.querySelector("strong em")).toHaveTextContent("b");
    expect(box.querySelector("strong a")).toHaveAttribute("href", "https://example.com/c");
  });

  it("shows a heading as bold text, not a big one", () => {
    const box = draw("## Fees\nSessions cost 1500.");
    expect(box.querySelector("h1,h2,h3,h4,h5,h6")).toBeNull();
    expect(box.querySelector("p strong")).toHaveTextContent("Fees");
    expect(box).toHaveTextContent("Sessions cost 1500.");
  });

  it("draws bulleted and numbered lists, keeping the number a list starts at", () => {
    const box = draw("Options:\n- one\n- two\n\n3. third\n4. fourth");
    expect([...box.querySelectorAll("ul li")].map(li => li.textContent)).toEqual(["one", "two"]);
    const ordered = box.querySelector("ol");
    expect(ordered).toHaveAttribute("start", "3");
    expect([...box.querySelectorAll("ol li")].map(li => li.textContent)).toEqual([
      "third",
      "fourth",
    ]);
  });

  it("is not fooled by bullets that are really bold or a sum", () => {
    const box = draw("**Note:** read this\n2 * 3 * 4 is 24");
    expect(box.querySelector("ul")).toBeNull();
    expect(box.querySelector("em")).toBeNull();
    expect(box).toHaveTextContent("2 * 3 * 4 is 24");
  });

  it("leaves snake_case words and underscores alone", () => {
    const box = draw("Use my_file_name and __init__ here");
    expect(box.querySelector("em,strong")).toBeNull();
    expect(box).toHaveTextContent("Use my_file_name and __init__ here");
  });

  it("draws a fenced code block as written, without formatting inside", () => {
    const box = draw("Try:\n```js\nconst a = **b**;\n  <b>x</b>\n```\nDone");
    const pre = box.querySelector("pre code");
    expect(pre?.textContent).toBe("const a = **b**;\n  <b>x</b>");
    expect(pre?.querySelector("strong,b")).toBeNull();
    expect(box).toHaveTextContent("Done");
  });

  it("closes a code fence the reply never closes", () => {
    const box = draw("```\nstill typing");
    expect(box.querySelector("pre code")?.textContent).toBe("still typing");
  });

  it("keeps a table's lines as written", () => {
    const box = draw("| Plan | Fee |\n|---|---|\n| Basic | 100 |");
    expect(box.querySelector("table")).toBeNull();
    expect(box).toHaveTextContent("| Plan | Fee |");
    expect(box).toHaveTextContent("| Basic | 100 |");
  });

  it("keeps the line breaks of a paragraph", () => {
    const box = draw("one\ntwo\n\nthree");
    expect(box.querySelectorAll("p")).toHaveLength(2);
    expect(box.querySelectorAll("p")[0].querySelectorAll("br")).toHaveLength(1);
  });

  it("links a bare address without its closing punctuation", () => {
    const box = draw("See https://example.com/fees, or (https://example.org/a).");
    const links = [...box.querySelectorAll("a")];
    expect(links.map(a => a.getAttribute("href"))).toEqual([
      "https://example.com/fees",
      "https://example.org/a",
    ]);
    expect(box).toHaveTextContent("See https://example.com/fees, or (https://example.org/a).");
  });

  it("opens every link in a new tab, safely", () => {
    const box = draw(
      "[a](https://example.com) [b](mailto:help@example.com) [c](tel:+911234567890)",
    );
    const links = [...box.querySelectorAll("a")];
    expect(links).toHaveLength(3);
    for (const a of links) {
      expect(a).toHaveAttribute("target", "_blank");
      expect(a.getAttribute("rel")).toBe("noopener noreferrer");
    }
  });

  it("puts the typing caret at the end of the last line, beside the words", () => {
    const { container } = render(
      <ReplyText text={"Steps:\n- first\n- sec"} trailing={<span data-testid="caret" />} />,
    );
    expect(screen.getByTestId("caret").closest("li")).toHaveTextContent("sec");
    expect(container.querySelectorAll("li")).toHaveLength(2);
  });

  it("draws nothing for an empty reply", () => {
    expect(draw("").textContent).toBe("");
  });
});

describe("ReplyText: hostile replies stay words", () => {
  const HOSTILE = [
    "<script>alert(1)</script>",
    '<img src=x onerror="alert(1)">',
    '<a href="javascript:alert(1)">click</a>',
    "<iframe src='https://evil.example'></iframe>",
    "<style>body{display:none}</style>",
    '<svg onload="alert(1)"></svg>',
    "**<script>alert(1)</script>**",
    "- <img src=x onerror=alert(1)>",
    "```\n<script>alert(1)</script>\n```",
    "## <img src=x onerror=alert(1)>",
  ];

  it.each(HOSTILE)("draws %j as text, with no element made from it", reply => {
    const box = draw(reply);
    expect(
      box.querySelector("script,img,iframe,style,svg,object,embed,form,input,link,meta"),
    ).toBeNull();
    expect(box.querySelector("[onerror],[onload],[onclick],[style]")).toBeNull();
    // A plain web address written in the text is shown as a link, and only as a safe one.
    for (const a of box.querySelectorAll("a")) {
      expect(["http:", "https:"]).toContain(new URL(a.href).protocol);
      expect(a.textContent).toMatch(/^https?:\/\//);
    }
  });

  it("never draws an unsafe address as a link", () => {
    const bad = [
      "javascript:alert(1)",
      "JaVaScRiPt:alert(1)",
      "  javascript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "vbscript:msgbox(1)",
      "file:///etc/passwd",
      "//evil.example/x",
      "/relative/path",
      "ftp://example.com/x",
      "blob:https://example.com/id",
    ];
    for (const address of bad) {
      expect(safeHref(address)).toBeNull();
      const box = draw(`[click me](${address.trim().replace(/\s/g, "")})`);
      expect(box.querySelector("a")).toBeNull();
      expect(box).toHaveTextContent("[click me](");
    }
  });

  it("only ever yields links on the four safe schemes", () => {
    const box = draw(
      [
        "[a](https://example.com)",
        "[b](javascript:alert(1))",
        "[c](HTTP://EXAMPLE.COM/X)",
        "[d](data:text/plain,hi)",
        "https://example.net/ok javascript:alert(1)",
      ].join("\n"),
    );
    for (const a of box.querySelectorAll("a")) {
      expect(["http:", "https:", "mailto:", "tel:"]).toContain(new URL(a.href).protocol);
    }
    expect(box.querySelectorAll("a")).toHaveLength(3);
  });

  it("survives a very long reply and deep nesting without hanging", () => {
    const started = Date.now();
    const box = draw(`${"**a *b `c` [d](https://e.example)** ".repeat(2000)}\n${"*".repeat(5000)}`);
    expect(box.querySelectorAll("strong").length).toBeGreaterThan(0);
    expect(Date.now() - started).toBeLessThan(3000);
  });
});

describe("parseBlocks", () => {
  it("splits blocks on blank lines and block starts", () => {
    expect(parseBlocks("a\n\nb\n- c\n1. d").map(b => b.kind)).toEqual(["p", "p", "ul", "ol"]);
  });

  it("reads CRLF line endings", () => {
    expect(parseBlocks("a\r\n- b\r\n- c")).toEqual([
      { kind: "p", lines: ["a"] },
      { kind: "ul", items: ["b", "c"], start: undefined },
    ]);
  });
});
