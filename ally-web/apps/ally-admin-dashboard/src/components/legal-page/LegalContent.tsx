import React from "react";

import { useGetPrivacyQuery, useGetTermsQuery } from "@api";
import { sanitizeHtml } from "@components/rich-text-editor/richTextSanitizer";

export type LegalKind = "terms" | "privacy";

/**
 * The body of the Terms of Service or the Privacy Policy, for a panel inside a page (the login's
 * side drawer, the account menu). One source for every place that shows them: the Ally-level
 * documents Ally staff edit in Settings, read through the same queries and the same sanitiser as
 * the public `/terms` and `/privacy` pages, so a change there is a change here. Fetched only once
 * mounted, so draw it only while it is on screen.
 */
export const LegalContent: React.FC<{ kind: LegalKind }> = ({ kind }) => {
  const terms = useGetTermsQuery(undefined, { skip: kind !== "terms" });
  const privacy = useGetPrivacyQuery(undefined, { skip: kind !== "privacy" });
  const active = kind === "terms" ? terms : privacy;
  const html = sanitizeHtml(active.data?.html ?? "");

  if (active.isFetching) return <p className="text-typography-500">Loading…</p>;
  if (!html) return <p className="text-typography-500">This content has not been published yet.</p>;
  return (
    <div
      className="prose prose-sm max-w-none break-words text-typography-800 [&_img]:h-auto [&_img]:max-w-full [&_pre]:overflow-x-auto [&_table]:block [&_table]:overflow-x-auto [&_h1]:my-2 [&_h1]:text-xl [&_h1]:font-bold [&_h2]:my-1.5 [&_h2]:text-lg [&_h2]:font-semibold [&_h3]:my-1 [&_h3]:text-base [&_h3]:font-semibold [&_p]:my-2 [&_ul]:my-2 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:my-2 [&_ol]:list-decimal [&_ol]:pl-6 [&_li]:my-0.5 [&_blockquote]:my-2 [&_blockquote]:border-l-4 [&_blockquote]:border-[#C4532D] [&_blockquote]:pl-4 [&_blockquote]:italic"
      data-testid={`legal-content-${kind}`}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
};
