import { type ReactNode, useId, useMemo, useState } from "react";

import { ChevronRight, Link2, Scale } from "lucide-react";
import ReactMarkdown, { type Components } from "react-markdown";
import { Link } from "react-router-dom";
import remarkGfm from "remark-gfm";

import { Diagram } from "./Diagram";
import { GlossaryTerm } from "./GlossaryTerm";
import { slugify } from "./parseBody";
import { remarkGlossary } from "./remarkGlossary";
import { COPY } from "../copy";

import type { BodyBlock, GlossaryEntry, MdBlock, ParsedBody } from "./parseBody";
import type { DepthPref } from "../state/bookLocalState";

const C = COPY.chapter;

const textOf = (children: ReactNode): string => {
  if (typeof children === "string" || typeof children === "number") return String(children);
  if (Array.isArray(children)) return children.map(textOf).join("");
  if (children && typeof children === "object" && "props" in children)
    return textOf((children as { props: { children?: ReactNode } }).props.children);
  return "";
};

/** Only http(s), mailto and in-site paths survive; anything else becomes plain text. */
export const safeHref = (href: string | undefined): string | null => {
  if (!href) return null;
  const h = href.trim();
  if (h.startsWith("#") || (h.startsWith("/") && !h.startsWith("//"))) return h;
  try {
    const url = new URL(h);
    return ["http:", "https:", "mailto:"].includes(url.protocol) ? h : null;
  } catch {
    return null;
  }
};

const Heading = ({ level, children }: { level: 2 | 3 | 4; children: ReactNode }) => {
  const id = slugify(textOf(children));
  const Tag = `h${level}` as "h2";
  return (
    <Tag id={id} className="book-h">
      {children}
      <a
        className="book-h__anchor"
        href={`#${id}`}
        aria-label={`${C.linkToSection}: ${textOf(children)}`}
      >
        <Link2 aria-hidden="true" size={16} />
      </a>
    </Tag>
  );
};

const makeComponents = (
  glossary: GlossaryEntry[],
  related: (term: string) => { href: string } | null,
): Components =>
  ({
    // The chapter title is the page's only h1; body headings start at h2.
    h1: ({ children }) => <Heading level={2}>{children}</Heading>,
    h2: ({ children }) => <Heading level={2}>{children}</Heading>,
    h3: ({ children }) => <Heading level={3}>{children}</Heading>,
    h4: ({ children }) => <Heading level={4}>{children}</Heading>,
    h5: ({ children }) => <h4>{children}</h4>,
    h6: ({ children }) => <h4>{children}</h4>,
    a: ({ href, children }) => {
      const safe = safeHref(href);
      if (!safe) return <>{children}</>;
      if (safe.startsWith("/")) return <Link to={safe}>{children}</Link>;
      if (safe.startsWith("#")) return <a href={safe}>{children}</a>;
      return (
        <a href={safe} target="_blank" rel="noopener noreferrer">
          {children}
        </a>
      );
    },
    // Images aren't part of the chapter format; drop them rather than load remote URLs.
    img: () => null,
    table: ({ children }) => (
      <div className="book-table" role="region" aria-label={C.tableLabel} tabIndex={0}>
        <table>{children}</table>
      </div>
    ),
    "glossary-term": ({ children, ...props }: { children?: ReactNode; "data-term"?: string }) => {
      const term = props["data-term"] ?? textOf(children);
      const entry = glossary.find(g => g.term === term);
      if (!entry) return <>{children}</>;
      return (
        <GlossaryTerm definition={entry.definition} more={related(entry.term)}>
          {children}
        </GlossaryTerm>
      );
    },
  }) as Components;

const Md = ({
  block,
  glossary,
  related,
}: {
  block: MdBlock;
  glossary: GlossaryEntry[];
  related: (t: string) => { href: string } | null;
}) => {
  const plugins = useMemo(() => [remarkGfm, remarkGlossary({ terms: glossary })], [glossary]);
  const components = useMemo(() => makeComponents(glossary, related), [glossary, related]);
  // No rehype-raw: raw HTML in the Markdown is never turned into elements.
  return (
    <ReactMarkdown remarkPlugins={plugins} components={components} skipHtml>
      {block.text}
    </ReactMarkdown>
  );
};

/** "Going deeper": folded under Essentials, open under Full; the reader can flip either. */
const Deeper = ({
  label,
  minutes,
  defaultOpen,
  children,
}: {
  label: string | null;
  minutes: number;
  defaultOpen: boolean;
  children: ReactNode;
}) => {
  const [openState, setOpen] = useState<boolean | null>(null);
  const open = openState ?? defaultOpen;
  const id = useId();
  return (
    <section
      className="book-deeper"
      data-open={open ? "true" : "false"}
      aria-labelledby={`${id}-h`}
    >
      <h2 className="book-deeper__heading" id={`${id}-h`}>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={`${id}-b`}
          className="book-deeper__toggle"
          onClick={() => setOpen(!open)}
        >
          <ChevronRight className="book-deeper__chevron" aria-hidden="true" size={18} />
          <span className="book-deeper__eyebrow">{C.goingDeeper}</span>
          {label && <span className="book-deeper__label">{label}</span>}
          <span className="book-deeper__meta">
            {C.goingDeeperOptional} · {C.minutes(minutes)}
          </span>
        </button>
      </h2>
      <div id={`${id}-b`} className="book-deeper__body" hidden={!open}>
        {children}
      </div>
    </section>
  );
};

const Views = ({
  question,
  views,
  render,
}: {
  question: string | null;
  views: MdBlock[];
  render: (b: MdBlock) => ReactNode;
}) => {
  const id = useId();
  return (
    <aside className="book-views" aria-labelledby={id}>
      <h2 className="book-views__heading" id={id}>
        <Scale aria-hidden="true" size={18} />
        <span>{C.viewsDiffer}</span>
      </h2>
      {question && <p className="book-views__question">{question}</p>}
      <div className="book-views__list">
        {views.map((v, i) => (
          <div key={v.id} className="book-views__view">
            <h3 className="book-views__label">
              {C.viewLabels[i] ?? C.viewLabels[C.viewLabels.length - 1]}
            </h3>
            {render(v)}
          </div>
        ))}
      </div>
    </aside>
  );
};

/** Words → minutes at the same pace the API used for the whole chapter. */
const minutesFor = (words: number, totalWords: number, totalMinutes: number) =>
  Math.max(1, Math.round((words / Math.max(1, totalWords)) * totalMinutes));

export const ChapterBody = ({
  parsed,
  depth,
  readingMinutes,
  related,
}: {
  parsed: ParsedBody;
  depth: DepthPref;
  readingMinutes: number;
  related: (term: string) => { href: string } | null;
}) => {
  const renderMd = (b: MdBlock) => (
    <Md
      key={b.id}
      block={b}
      glossary={parsed.glossaryByChunk.get(b.id) ?? NONE}
      related={related}
    />
  );
  const render = (blocks: BodyBlock[]): ReactNode[] =>
    blocks.map((b, i) => {
      switch (b.kind) {
        case "md":
          return renderMd(b);
        case "diagram":
          return <Diagram key={`d${i}`} code={b.code} alt={b.alt} caption={b.caption} />;
        case "deeper":
          return (
            <Deeper
              key={`${depth}-p${i}`}
              label={b.label}
              minutes={minutesFor(b.words, parsed.words.total, readingMinutes)}
              defaultOpen={depth === "full"}
            >
              {render(b.blocks)}
            </Deeper>
          );
        case "views":
          return <Views key={`v${i}`} question={b.question} views={b.views} render={renderMd} />;
        default:
          return null;
      }
    });
  return <div className="book-prose">{render(parsed.blocks)}</div>;
};

const NONE: GlossaryEntry[] = [];
