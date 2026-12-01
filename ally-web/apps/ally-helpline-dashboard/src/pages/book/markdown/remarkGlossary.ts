import { type GlossaryEntry, termPattern } from "./parseBody";

/**
 * A remark plugin that wraps the first prose occurrence of each given term in a
 * `glossary-term` element (rendered by GlossaryTerm). Headings, links and code are
 * skipped: a definition card inside a link or heading would be unusable.
 *
 * Typed structurally rather than against @types/mdast, which this app doesn't
 * depend on directly.
 */
type MdNode = {
  type: string;
  value?: string;
  children?: MdNode[];
  data?: { hName?: string; hProperties?: Record<string, string> };
};

const SKIP = new Set([
  "heading",
  "link",
  "linkReference",
  "code",
  "inlineCode",
  "html",
  "definition",
]);

export const remarkGlossary = (options: { terms: GlossaryEntry[] }) => () => (tree: MdNode) => {
  const pending = [...options.terms];
  if (pending.length === 0) return;

  const visit = (node: MdNode) => {
    if (!node.children || SKIP.has(node.type) || pending.length === 0) return;
    for (let i = 0; i < node.children.length && pending.length > 0; i++) {
      const child = node.children[i];
      if (child.type !== "text" || !child.value) {
        visit(child);
        continue;
      }
      for (let t = 0; t < pending.length; t++) {
        const m = termPattern(pending[t].term).exec(child.value);
        if (!m) continue;
        const start = m.index + m[1].length;
        const matched = m[2];
        const before = child.value.slice(0, start);
        const after = child.value.slice(start + matched.length);
        const replacement: MdNode[] = [
          ...(before ? [{ type: "text", value: before }] : []),
          {
            type: "glossaryTerm",
            data: { hName: "glossary-term", hProperties: { dataTerm: pending[t].term } },
            children: [{ type: "text", value: matched }],
          },
          ...(after ? [{ type: "text", value: after }] : []),
        ];
        node.children.splice(i, 1, ...replacement);
        pending.splice(t, 1);
        // Re-scan from the text that followed the term for the remaining terms.
        i += before ? 1 : 0;
        break;
      }
    }
  };
  visit(tree);
};
