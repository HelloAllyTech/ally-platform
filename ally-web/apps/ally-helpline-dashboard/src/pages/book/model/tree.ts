import type { Tree, TreeNode } from "../types";

/** A tree node with its children attached, in reading order. */
export type NavNode = TreeNode & { children: NavNode[] };

export type NavIndex = {
  roots: NavNode[];
  byId: Map<string, NavNode>;
  byPath: Map<string, NavNode>;
  /** Every chapter in reading order (depth-first by position). */
  chapters: NavNode[];
  /** Ancestors of a node, outermost first (not including the node). */
  ancestors: (id: string) => NavNode[];
  /** Chapters under a node (or the node itself if it is a chapter), reading order. */
  chaptersUnder: (id: string) => NavNode[];
};

/**
 * Builds the nested Contents from the flat list the API sends (CONTRACT `Tree`).
 * Children are ordered by `position` — reading order, never alphabetical. Orphans
 * (a parent id that isn't in the list) are dropped rather than promoted to the
 * top level, where they would show up as a phantom section.
 */
export const buildNav = (tree: Pick<Tree, "nodes">): NavIndex => {
  const byId = new Map<string, NavNode>();
  for (const n of tree.nodes) byId.set(n.id, { ...n, children: [] });

  const roots: NavNode[] = [];
  for (const node of byId.values()) {
    if (node.parentId === null) roots.push(node);
    else byId.get(node.parentId)?.children.push(node);
  }
  const sort = (list: NavNode[]) => {
    list.sort((a, b) => a.position - b.position);
    list.forEach(c => sort(c.children));
  };
  sort(roots);

  // Only nodes reachable from a root count; that is what drops orphans.
  const reachable = new Map<string, NavNode>();
  const byPath = new Map<string, NavNode>();
  const chapters: NavNode[] = [];
  const walk = (node: NavNode) => {
    reachable.set(node.id, node);
    byPath.set(node.path, node);
    if (node.type === "chapter") chapters.push(node);
    node.children.forEach(walk);
  };
  roots.forEach(walk);

  const ancestors = (id: string): NavNode[] => {
    const out: NavNode[] = [];
    let cur = reachable.get(id);
    while (cur?.parentId) {
      const parent = reachable.get(cur.parentId);
      if (!parent) break;
      out.unshift(parent);
      cur = parent;
    }
    return out;
  };

  const chaptersUnder = (id: string): NavNode[] => {
    const start = reachable.get(id);
    if (!start) return [];
    const out: NavNode[] = [];
    const visit = (n: NavNode) => {
      if (n.type === "chapter") out.push(n);
      n.children.forEach(visit);
    };
    visit(start);
    return out;
  };

  return { roots, byId: reachable, byPath, chapters, ancestors, chaptersUnder };
};

/** The top-level section a node belongs to (itself if it is one). */
export const sectionOf = (nav: NavIndex, id: string): NavNode | undefined => {
  const node = nav.byId.get(id);
  if (!node) return undefined;
  return node.parentId === null ? node : nav.ancestors(id)[0];
};

const normalise = (s: string) => s.toLocaleLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "");

/**
 * The instant title filter in Contents (PLAN §9.9). Returns the chapters whose
 * title contains every word of the query, plus the ids of all their ancestors so
 * the filtered tree can show them expanded. Sections and subsections whose own
 * title matches bring all of their chapters along.
 */
export const filterByTitle = (
  nav: NavIndex,
  query: string,
): { matches: NavNode[]; visible: Set<string> } => {
  const words = normalise(query).split(/\s+/).filter(Boolean);
  const visible = new Set<string>();
  if (words.length === 0) return { matches: [], visible };
  const hit = (title: string) => {
    const t = normalise(title);
    return words.every(w => t.includes(w));
  };
  const matches: NavNode[] = [];
  for (const chapter of nav.chapters) {
    const chain = [...nav.ancestors(chapter.id), chapter];
    if (chain.some(n => hit(n.title))) {
      matches.push(chapter);
      chain.forEach(n => visible.add(n.id));
    }
  }
  return { matches, visible };
};

/**
 * Splits `text` around case-insensitive occurrences of the query's words, for
 * highlighting a title match. Pure data so the caller renders <mark> itself.
 */
export const highlightParts = (text: string, query: string): { text: string; hit: boolean }[] => {
  const words = query
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map(w => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  if (words.length === 0) return [{ text, hit: false }];
  // With a capturing group, split() puts the captured matches at odd indices.
  const re = new RegExp(`(${words.join("|")})`, "i");
  return text
    .split(new RegExp(re.source, "gi"))
    .map((part, i) => ({ text: part, hit: i % 2 === 1 }))
    .filter(part => part.text !== "");
};
