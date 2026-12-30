import React from "react";

/** Where a fact came from: a link chip to the page (new tab), or a plain chip ("From you"). */
/**
 * FX1 N34 (TF2): only a web address opens; a document's own source (`document:<id>#page=1`) has no
 * page of its own here and opened nothing, so it reads as text (its file name and page).
 */
export const SourceChip: React.FC<{ label: string; href?: string | null }> = ({ label, href }) =>
  href && /^https?:\/\//i.test(href) ? (
    <a className="ally-source" href={href} target="_blank" rel="noreferrer" title={href}>
      <span aria-hidden="true">↗</span>
      {label}
    </a>
  ) : (
    <span className="ally-source">{label}</span>
  );
