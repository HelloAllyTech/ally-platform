/**
 * What the build half and the test pane tell each other in split build: the pane says which
 * questions it couldn't answer, and the build half asks the pane to show them. A tiny store
 * rather than lifted state, so the pane stays unchanged when nothing is listening.
 */
export interface SplitBridge {
  get: () => number;
  /** The pane reports how many questions it couldn't answer. */
  setUnanswered: (n: number) => void;
  subscribe: (listener: () => void) => () => void;
  /** The pane registers how it opens its list of them (null when it goes away). */
  setOpener: (open: (() => void) | null) => void;
  openUnanswered: () => void;
  /** The pane registers how it asks a question (null when it goes away): the copilot's "Try it". */
  setAsker: (ask: ((question: string) => void) | null) => void;
  /** Ask the pane a question; false when no pane is listening. */
  ask: (question: string) => boolean;
}

export const createSplitBridge = (): SplitBridge => {
  let unanswered = 0;
  let opener: (() => void) | null = null;
  let asker: ((question: string) => void) | null = null;
  const listeners = new Set<() => void>();
  return {
    get: () => unanswered,
    setUnanswered: n => {
      if (n === unanswered) return;
      unanswered = n;
      listeners.forEach(l => l());
    },
    subscribe: listener => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setOpener: open => {
      opener = open;
    },
    openUnanswered: () => opener?.(),
    setAsker: ask => {
      asker = ask;
    },
    ask: question => {
      if (!asker) return false;
      asker(question);
      return true;
    },
  };
};
