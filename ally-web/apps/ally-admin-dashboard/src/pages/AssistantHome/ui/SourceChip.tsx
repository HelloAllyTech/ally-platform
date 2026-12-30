import React from "react";

import { Link, Tag } from "@ally-ui-mono/design-system";

/**
 * Where a fact came from: a link to the page (new tab), or a plain chip ("From you").
 * FX1 N34 (TF2): only a web address opens; a document's own source (`document:<id>#page=1`) has no
 * page of its own here and opened nothing, so it reads as text (its file name and page).
 */
export const SourceChip: React.FC<{ label: string; href?: string | null }> = ({ label, href }) =>
  href && /^https?:\/\//i.test(href) ? (
    <Link href={href} target="_blank" title={href}>
      <span aria-hidden="true">↗ </span>
      {label}
    </Link>
  ) : (
    <Tag>{label}</Tag>
  );
