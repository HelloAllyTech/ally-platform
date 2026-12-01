import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { buildTextMap, offsetOfPoint, rangeOf, selectionOffsets } from "../model/domText";

const Sample = () => (
  <div data-testid="root">
    <section>
      <h2>
        Heading text
        <a className="book-h__anchor" href="#h">
          <svg>
            <text>ICON</text>
          </svg>
        </a>
      </h2>
      <p>
        First <strong>paragraph</strong> here.
      </p>
      <p>Second paragraph.</p>
      <figure>
        <svg>
          <text>DIAGRAM LABEL</text>
        </svg>
      </figure>
      <span className="book-term__card" hidden>
        A definition that should not count
      </span>
    </section>
  </div>
);

describe("flattened chapter text", () => {
  it("separates blocks with a newline and skips icons, diagrams and glossary cards", () => {
    const { getByTestId } = render(<Sample />);
    const map = buildTextMap(getByTestId("root"));
    expect(map.text).toContain("Heading text\nFirst paragraph here.\nSecond paragraph.");
    expect(map.text).not.toContain("ICON");
    expect(map.text).not.toContain("DIAGRAM");
    expect(map.text).not.toContain("definition");
  });

  it("maps a selection to offsets and back to a range", () => {
    const { getByTestId } = render(<Sample />);
    const root = getByTestId("root");
    const map = buildTextMap(root);
    const strong = root.querySelector("strong")!.firstChild!;
    const second = root.querySelectorAll("p")[1].firstChild!;
    const range = document.createRange();
    range.setStart(strong, 0);
    range.setEnd(second, 6);
    const sel = window.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(range);
    const got = selectionOffsets(root, map, sel)!;
    expect(map.text.slice(got.start, got.end)).toBe("paragraph here.\nSecond");
    expect(rangeOf(map, got.start, got.end)!.toString()).toBe("paragraph here.Second");
  });

  it("an element boundary resolves to the next text", () => {
    const { getByTestId } = render(<Sample />);
    const root = getByTestId("root");
    const map = buildTextMap(root);
    const paras = root.querySelectorAll("p");
    // (second <p>, 0) = before its first character
    expect(map.text.slice(offsetOfPoint(map, paras[1], 0))).toMatch(/^Second paragraph\./);
  });

  it("a selection outside the root is not ours", () => {
    const { getByTestId } = render(
      <>
        <Sample />
        <p data-testid="outside">elsewhere</p>
      </>,
    );
    const root = getByTestId("root");
    const map = buildTextMap(root);
    const range = document.createRange();
    range.selectNodeContents(getByTestId("outside"));
    const sel = window.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(range);
    expect(selectionOffsets(root, map, sel)).toBeNull();
  });
});
