/**
 * FIX-14DEC 10: bring a section to the top of the pane that scrolls it, and nothing else.
 * `scrollIntoView` also scrolls every box around it, so the split's title row (Preview · Settings ·
 * Copilot) slid out of sight. Outside a scrolling pane (the page shell) it scrolls the page.
 */
export const scrollToSection = (el: HTMLElement | null) => {
  if (!el) return;
  let box = el.parentElement;
  while (box && box !== document.body) {
    const { overflowY } = getComputedStyle(box);
    if ((overflowY === "auto" || overflowY === "scroll") && box.scrollHeight > box.clientHeight) {
      box.scrollTop += el.getBoundingClientRect().top - box.getBoundingClientRect().top;
      return;
    }
    box = box.parentElement;
  }
  el.scrollIntoView?.({ block: "start" });
};
