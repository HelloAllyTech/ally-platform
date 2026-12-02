/**
 * Structured data for a chapter (schema.org JSON-LD): an `Article` and the
 * `BreadcrumbList` above it. Built only from what the public API already returns
 * about the chapter — its title, "In short", dates and path. The reader has no
 * source information to leak, and nothing here names one.
 */
import { bookHref } from "./format";

import type { Chapter } from "../types";

export type JsonLdInput = {
  origin: string;
  slug: string;
  siteTitle: string;
  chapter: Pick<Chapter, "title" | "path" | "inShort" | "lastUpdatedAt" | "breadcrumb" | "level">;
  /** When the chapter first appeared (the tree's `firstPublishedAt`), if known. */
  publishedAt?: string;
};

const iso = (v: string | undefined): string | undefined => {
  if (!v) return undefined;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
};

export const chapterJsonLd = ({
  origin,
  slug,
  siteTitle,
  chapter,
  publishedAt,
}: JsonLdInput): object[] => {
  const url = `${origin}${bookHref(slug, chapter.path)}`;
  const published = iso(publishedAt);
  const modified = iso(chapter.lastUpdatedAt);
  const article = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: chapter.title,
    description: chapter.inShort,
    inLanguage: "en",
    isAccessibleForFree: true,
    url,
    mainEntityOfPage: url,
    ...(published ? { datePublished: published } : {}),
    ...(modified ? { dateModified: modified } : {}),
    author: { "@type": "Organization", name: "Ally" },
    publisher: { "@type": "Organization", name: "Ally" },
    isPartOf: { "@type": "Book", name: siteTitle, url: `${origin}${bookHref(slug)}` },
  };
  const trail = [
    { name: siteTitle, url: `${origin}${bookHref(slug)}` },
    ...chapter.breadcrumb.map(r => ({ name: r.title, url: `${origin}${bookHref(slug, r.path)}` })),
    { name: chapter.title, url },
  ];
  const breadcrumbs = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: trail.map((t, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: t.name,
      item: t.url,
    })),
  };
  return [article, breadcrumbs];
};
