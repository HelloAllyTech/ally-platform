import { Children, isValidElement } from "react";

import { Components } from "react-markdown";

import { MermaidBlock } from "./MermaidBlock";

import "./markdown.css";

/**
 * Compact markdown renderers for the copilot chat. Kept local to
 * the builder surfaces (report-content keeps its own map) with tighter spacing
 * suited to chat bubbles and side panels.
 */
export const sharedMarkdownComponents: Components = {
  h1: ({ children }) => <h1 className="ds-type-body ally-md__h1">{children}</h1>,
  h2: ({ children }) => <h2 className="ds-type-body ally-md__h2">{children}</h2>,
  h3: ({ children }) => <h3 className="ds-type-body-compact ally-md__h3">{children}</h3>,
  p: ({ children }) => <p className="ds-type-body-compact ally-md__p">{children}</p>,
  ul: ({ children }) => <ul className="ally-md__list ally-md__list--bullets">{children}</ul>,
  ol: ({ children }) => <ol className="ally-md__list ally-md__list--numbers">{children}</ol>,
  li: ({ children }) => <li className="ds-type-body-compact ally-md__li">{children}</li>,
  hr: () => <hr className="ally-md__hr" />,
  strong: ({ children }) => <strong className="ally-md__strong">{children}</strong>,
  em: ({ children }) => <em className="ally-md__em">{children}</em>,
  a: ({ children, href }) => (
    <a href={href} target="_blank" rel="noreferrer" className="ally-md__link">
      {children}
    </a>
  ),
  code: ({ children }) => <code className="ds-type-caption ally-md__code">{children}</code>,
  pre: ({ children }) => {
    const code = Children.toArray(children).find(isValidElement);
    const props = code?.props as { className?: string; children?: unknown } | undefined;
    if (props?.className?.includes("language-mermaid")) {
      return <MermaidBlock chart={String(props.children ?? "").trim()} />;
    }
    return <pre className="ds-type-caption ally-md__pre">{children}</pre>;
  },
  table: ({ children }) => (
    <div className="ally-md__table-wrap">
      <table className="ds-type-body-compact ally-md__table">{children}</table>
    </div>
  ),
  th: ({ children }) => <th className="ally-md__th">{children}</th>,
  td: ({ children }) => <td className="ally-md__td">{children}</td>,
};
