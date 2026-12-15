import { describe, expect, it, vi } from "vitest";

import { scrollToSection } from "../scrollToSection";

const box = (rectTop: number, scroll?: { height: number; client: number }) => {
  const el = document.createElement("div");
  if (scroll) {
    el.style.overflowY = "auto";
    Object.defineProperty(el, "scrollHeight", { value: scroll.height });
    Object.defineProperty(el, "clientHeight", { value: scroll.client });
  }
  el.getBoundingClientRect = () => ({ top: rectTop }) as DOMRect;
  return el;
};

// FIX-14DEC 10: choosing a section scrolled the split's outer box too, hiding the pane titles.
describe("scrollToSection", () => {
  it("scrolls only the pane the section is in, not the boxes around it", () => {
    const outer = box(0, { height: 2000, client: 800 });
    const pane = box(60, { height: 3000, client: 700 });
    const section = box(460);
    section.scrollIntoView = vi.fn();
    outer.appendChild(pane);
    pane.appendChild(section);
    document.body.appendChild(outer);

    scrollToSection(section);

    expect(pane.scrollTop).toBe(400);
    expect(outer.scrollTop).toBe(0);
    expect(section.scrollIntoView).not.toHaveBeenCalled();
    outer.remove();
  });

  it("outside a scrolling pane, scrolls the page to it", () => {
    const section = box(300);
    section.scrollIntoView = vi.fn();
    document.body.appendChild(section);
    scrollToSection(section);
    expect(section.scrollIntoView).toHaveBeenCalledWith({ block: "start" });
    section.remove();
  });
});
