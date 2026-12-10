/**
 * Web search on Gemini with Google Search grounding (owner, 12-10: Google models, not Anthropic).
 * Used by the Strategy Agent's web researcher in-process; ally-ai's shared researcher does the
 * same (`app/core/agent_parts/researcher.py`). Pure helpers only.
 *
 * A grounded answer names the pages Google Search returned in `groundingMetadata`:
 * `groundingChunks[].web` (uri, title) and `groundingSupports[]` (the answer's text each page
 * backs). Those pages, never the model's words, are what a finding may cite.
 */

/** Gemini 2.x bills per grounded request: $35 / 1,000 (Gemini API pricing, 12-2026). */
export const GROUNDED_REQUEST_USD = 0.035;
/** Gemini 3+ bills per search query the model runs: $14 / 1,000. */
export const GROUNDED_QUERY_USD = 0.014;

/** The provider's fee for one grounded answer (on top of its tokens). */
export function groundingFeeUsd(model: string, queries: number): number {
  return /^gemini-([3-9]|\d{2,})/i.test(model)
    ? GROUNDED_QUERY_USD * Math.max(1, queries)
    : GROUNDED_REQUEST_USD;
}

export interface GroundedPage {
  url: string;
  title: string;
  /** The parts of the answer this page backs, as Gemini said them. */
  text: string;
}

type Row = Record<string, any>;

/** The pages a grounded answer cites, one per URL, in the order Gemini lists them. */
export function groundedPages(response: unknown, limit = 30): GroundedPage[] {
  const meta: Row =
    (response as Row)?.candidates?.[0]?.groundingMetadata ??
    (response as Row)?.candidates?.[0]?.grounding_metadata ??
    {};
  const chunks: Row[] = meta.groundingChunks ?? meta.grounding_chunks ?? [];
  const supports: Row[] =
    meta.groundingSupports ?? meta.grounding_supports ?? [];
  const pages: (GroundedPage | null)[] = chunks.map((c) => {
    const url = String(c?.web?.uri ?? '');
    if (!/^https?:\/\//i.test(url)) return null;
    return {
      url: url.slice(0, 500),
      title: String(c?.web?.title ?? '').slice(0, 200),
      text: '',
    };
  });
  for (const s of supports) {
    const said = String(s?.segment?.text ?? '').trim();
    if (!said) continue;
    for (const i of s?.groundingChunkIndices ??
      s?.grounding_chunk_indices ??
      []) {
      const page = pages[Number(i)];
      if (page && !page.text.includes(said)) {
        page.text = `${page.text} ${said}`.trim().slice(0, 2000);
      }
    }
  }
  const out = new Map<string, GroundedPage>();
  for (const p of pages) {
    if (!p) continue;
    const seen = out.get(p.url);
    if (seen) {
      if (p.text && !seen.text.includes(p.text))
        seen.text = `${seen.text} ${p.text}`.trim().slice(0, 2000);
    } else out.set(p.url, { ...p, title: p.title || p.url });
  }
  return [...out.values()].slice(0, limit);
}

/** How many search queries the model ran (Gemini 3+ bills each). */
export function groundingQueries(response: unknown): number {
  const meta: Row = (response as Row)?.candidates?.[0]?.groundingMetadata ?? {};
  const q = meta.webSearchQueries ?? meta.web_search_queries;
  return Array.isArray(q) ? q.length : 0;
}

/** The pages as the researcher reads them after the search: cite only these. */
export function webResultsBlock(answer: string, pages: GroundedPage[]): string {
  return [
    '<web_results>',
    'Google Search returned these pages. Cite a page by its title (source) and URL; never cite a page that is not listed here.',
    ...pages.map(
      (p, i) =>
        `${i + 1}. ${p.title} | ${p.url}${p.text ? `\n   ${p.text}` : ''}`,
    ),
    '</web_results>',
    answer
      ? `\n<search_summary>\n${answer.slice(0, 6000)}\n</search_summary>`
      : '',
  ]
    .filter(Boolean)
    .join('\n');
}
