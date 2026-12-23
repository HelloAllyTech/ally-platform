import type { CodeToolsService } from 'src/builder/service/code-tools.service';
import type { SourceItem } from './generator.store';

/**
 * The Hub agent's look at what Ally already has (12-23): before a draft is written, it can read the
 * product catalogue, the code, the developer wiki and the pull requests merged lately. The same
 * read-only code tools the interview uses, answered as items a draft can cite.
 *
 * What exists is never proof that someone has a problem, so these refs count for nothing toward
 * the evidence bar (`CONTEXT_SOURCES`).
 */
export const CODEBASE_PLACES = ['product', 'code', 'wiki', 'changes'] as const;
export type CodebasePlace = (typeof CODEBASE_PLACES)[number];

export type CodebaseReader = Pick<
  CodeToolsService,
  'knowledge' | 'searchCode' | 'searchMergedPulls' | 'wikiSearch' | 'wikiRead'
>;

const CHANGE_DAYS = 120;
const CATALOG_HITS = 8;
const REPO_MAPS = 3;
const CODE_HITS = 8;
const WIKI_PAGES = 2;
const TEXT_MAX = 700;
const PAGE_PARTS = 6;
/** One sentence at most. */
const SENTENCE = 320;
const WIKI_PAGE = /^wiki\/.+\.md$/;
/** Pages about the wiki itself (its indexes and edit log), not about the product. */
const WIKI_INDEX = /(^|\/)(ROUTING|README|index|log)\.md$/i;

const words = (query: string): string[] => [
  ...new Set(
    query
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 4),
  ),
];

/**
 * The sentences of a page that say most of the query's words, best first, each after its section's
 * name (which counts too), in at most `max` characters.
 */
export function excerpt(page: string, query: string, max = TEXT_MAX): string {
  const wanted = words(query);
  if (!wanted.length) return '';
  const found: { text: string; hits: number }[] = [];
  let section = '';
  for (const raw of page.split('\n')) {
    const line = raw.trim();
    const heading = /^#{1,6}\s+(.+)$/.exec(line);
    if (heading) {
      section = heading[1];
      continue;
    }
    for (const sentence of line.split(/(?<=[.;])\s+/)) {
      const own = sentence.toLowerCase();
      if (!wanted.some((w) => own.includes(w))) continue;
      const all = `${section} ${own}`.toLowerCase();
      found.push({
        text: `${section ? `${section}: ` : ''}${sentence.slice(0, SENTENCE)}`,
        hits: wanted.filter((w) => all.includes(w)).length,
      });
    }
  }
  const out: string[] = [];
  let used = 0;
  // A stable sort: equally good sentences stay in the page's order.
  for (const { text } of found.sort((a, b) => b.hits - a.hits)) {
    if (used + text.length > max) break;
    out.push(text);
    used += text.length + 1;
  }
  return out.join('\n');
}

/** A whole wiki page: the reader answers a long one in parts (the concepts page is four). */
async function wholePage(
  code: CodebaseReader,
  path: string,
): Promise<{ ok: true; text: string } | { ok: false; error?: string }> {
  const parts: string[] = [];
  let startLine = 1;
  for (let n = 0; n < PAGE_PARTS; n++) {
    const part = await code.wikiRead(path, { startLine });
    if (!part?.ok)
      return parts.length
        ? { ok: true, text: parts.join('\n') }
        : (part as { ok: false });
    parts.push(String(part.content ?? ''));
    if (!(part.endLine < part.totalLines)) break;
    startLine = part.endLine + 1;
  }
  return { ok: true, text: parts.join('\n') };
}

export type CodebaseAnswer =
  | { ok: true; items: SourceItem[] }
  | { ok: false; error: string };

const failed = (out: Record<string, any>): CodebaseAnswer => ({
  ok: false,
  error: String(out?.error ?? 'unknown').slice(0, 80),
});

/** One lookup in one place. Finding nothing is an empty list; not being able to look is an error. */
export async function lookUpCodebase(
  code: CodebaseReader,
  place: CodebasePlace,
  query: string,
  now = new Date().toISOString(),
): Promise<CodebaseAnswer> {
  const item = (
    ref: string,
    title: string,
    text: string,
    seenAt: string | null = now,
  ): SourceItem => ({
    sourceRef: `codebase:${ref}`.slice(0, 500),
    title: title.slice(0, 200),
    text: text.slice(0, TEXT_MAX),
    seenAt,
  });

  if (place === 'product') {
    const out = await code.knowledge(query);
    if (!out?.ok) return failed(out);
    return {
      ok: true,
      items: [
        ...(out.catalog ?? [])
          .slice(0, CATALOG_HITS)
          .map((h: Record<string, string>) =>
            item(
              `product/${h.kind}/${h.repo}/${h.name}`,
              `${h.name} (${h.kind}, ${h.repo})`,
              h.detail || `${h.name} exists in ${h.repo}.`,
            ),
          ),
        ...(out.repoMaps ?? [])
          .slice(0, REPO_MAPS)
          .map(
            (m: {
              repo: string;
              generatedAt: string | null;
              lines: string[];
            }) =>
              item(
                `product/map/${m.repo}`,
                `What ${m.repo} has`,
                m.lines.join('\n'),
                m.generatedAt,
              ),
          ),
      ],
    };
  }

  if (place === 'code') {
    const out = await code.searchCode(query);
    if (!out?.ok) return failed(out);
    return {
      ok: true,
      items: ((out.results ?? []) as { repo: string; path: string }[])
        .slice(0, CODE_HITS)
        .map((r) =>
          item(
            `code/${r.repo}/${r.path}`,
            `${r.repo}: ${r.path}`,
            `The code mentions this in ${r.repo}, file ${r.path}.`,
          ),
        ),
    };
  }

  if (place === 'changes') {
    const out = await code.searchMergedPulls(query, CHANGE_DAYS);
    if (!out?.ok) return failed(out);
    return {
      ok: true,
      items: (out.results ?? [])
        .filter((r: { number: number | null }) => r.number)
        .map(
          (r: {
            number: number;
            title: string;
            mergedAt: string | null;
            summary: string;
          }) =>
            item(
              `change/${r.number}`,
              `Pull request #${r.number}: ${r.title}`,
              `${r.title}.${r.mergedAt ? ` Merged ${r.mergedAt}.` : ''} ${r.summary}`.trim(),
              r.mergedAt,
            ),
        ),
    };
  }

  const found = await code.wikiSearch(query);
  if (!found?.ok) return failed(found);
  const pages = ((found.results ?? []) as { path: string }[])
    .map((r) => r.path)
    .filter((p) => WIKI_PAGE.test(p) && !WIKI_INDEX.test(p))
    .slice(0, WIKI_PAGES);
  const read = await Promise.all(
    pages.map(async (path) => ({ path, page: await wholePage(code, path) })),
  );
  if (read.length && read.every((r) => !r.page.ok)) return failed(read[0].page);
  return {
    ok: true,
    items: read
      .map(({ path, page }) => ({
        path,
        text: page.ok ? excerpt(page.text, query) : '',
      }))
      .filter((p) => p.text)
      .map((p) => item(`wiki/${p.path}`, `Developer wiki: ${p.path}`, p.text)),
  };
}
