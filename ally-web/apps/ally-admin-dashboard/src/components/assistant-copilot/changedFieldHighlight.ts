/**
 * Build in minutes (25 Dec): whatever the Copilot fills or changes is highlighted on the matching
 * screen field, so a change is never silent. The field components already carry
 * `data-field="<name>"`; this marks the matching ones `data-copilot-changed` for a while, and
 * marks them when they mount later too (the person opens Settings after the reply). The look is
 * in `assistant-workspace/workspace.css`.
 */
const SHOWN_MS = 60_000;

/** A setting the Copilot names by one field and the screen shows inside another. */
const ALSO: Record<string, string[]> = {
  declineText: ["noAnswerMode", "when_it_doesnt_know"],
  purposeNote: ["purpose"],
  assistantName: ["name"],
};

const until = new Map<string, number>();
let observer: MutationObserver | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;

function paint() {
  const now = Date.now();
  for (const [field, end] of until) if (end <= now) until.delete(field);
  document.querySelectorAll<HTMLElement>("[data-copilot-changed]").forEach(el => {
    if (!until.has(el.dataset.field ?? "")) el.removeAttribute("data-copilot-changed");
  });
  for (const field of until.keys()) {
    document
      .querySelectorAll<HTMLElement>(
        `[data-field="${CSS.escape(field)}"]:not([data-copilot-changed])`,
      )
      .forEach(el => el.setAttribute("data-copilot-changed", "true"));
  }
  if (!until.size) {
    observer?.disconnect();
    observer = null;
    return;
  }
  if (!observer) {
    observer = new MutationObserver(() => paint());
    observer.observe(document.body, { childList: true, subtree: true });
  }
  if (timer) clearTimeout(timer);
  timer = setTimeout(paint, Math.max(250, Math.min(...until.values()) - now));
}

/** Mark the screen's field for a change the Copilot just made. Safe to call with anything. */
export function highlightChangedField(field: unknown): void {
  if (typeof field !== "string" || !field || typeof document === "undefined") return;
  const end = Date.now() + SHOWN_MS;
  for (const name of [field, ...(ALSO[field] ?? [])]) until.set(name, end);
  paint();
}
