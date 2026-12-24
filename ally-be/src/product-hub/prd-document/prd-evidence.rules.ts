/**
 * What may stand as evidence in a PRD, decided in code (owner, 12-23). The writer once put "Support
 * data shows…" over nothing but the idea's own words, and "Research found…" over the same. So:
 * - a line is evidence only when it cites something outside the people asking: a usage figure, an
 *   interview, a bug report, a Roadmap item, a linked idea or a web page. Never the agent itself;
 * - what a person said is kept, in their own words, as theirs and not checked yet;
 * - "research found" or "data shows" stands only over such a source;
 * - code paths and pull request numbers are for whoever builds it, not for the reader.
 */
import type { DocItem, DocSource } from './prd-document.rules';

/** The line when nothing but people's own accounts backs the idea. */
export const NO_EVIDENCE_YET =
  "No evidence yet beyond the person's own account.";

/** Findings whose key says where they came from, and that say something about people's needs. */
const OUTSIDE_FINDING = /^(?:interviews|bugs|roadmap):/;

/** Whether a source is evidence by itself: not a person's word, the agent, a plan or the code. */
export function isOutsideEvidence(s: DocSource | undefined): boolean {
  if (!s) return false;
  if (s.kind === 'analytics' || s.kind === 'web' || s.kind === 'linked_idea')
    return true;
  if (s.kind !== 'finding') return false;
  // A link someone gave (a finding with an outside link) is something the reader can open.
  return (
    OUTSIDE_FINDING.test(s.key) ||
    (s.key.startsWith('finding:') &&
      /^https?:\/\//.test(s.href ?? '') &&
      !isTechnical(s.key.slice('finding:'.length)) &&
      !/^https?:\/\/(?:www\.)?github\.com\//.test(s.href ?? ''))
  );
}

/** A sentence that says a study, data or research backs it. */
export const CLAIMS_RESEARCH =
  /\b(?:(?:our |the |internal |support |usage |user |customer )*(?:research|data|analytics|analysis|studies|surveys?|evidence|statistics|metrics|interviews|reports|tickets)\s+(?:has |have |clearly |also )?(?:found|finds?|shows?|showed|shown|suggests?|suggested|indicates?|indicated|confirms?|confirmed|reveals?|revealed|proves?|proved|demonstrates?)|according to (?:our |the |internal |support |usage |user |customer )*(?:research|data|analytics|analysis|studies|surveys?|statistics|metrics))\b/i;

/** Whether a claim of research may stand over these sources. */
export const backsResearch = (sources: (DocSource | undefined)[]): boolean =>
  sources.some(
    (s) =>
      isOutsideEvidence(s) || s?.kind === 'finding' || s?.kind === 'strategy',
  );

const FILE_PATH =
  /(?:\b[\w.@-]+\/)+[\w.@-]+\.(?:ts|tsx|js|jsx|py|dart|sql|ya?ml|json|txt|md)\b|\b(?:(?:src|libs?|ally-[a-z-]+)[/:]|apps\/[\w-]+\/)[\w/.@-]+|\b[\w-]+\.(?:service|entity|enum|dto|controller|module|spec)\.ts\b|\b[\w-]+\.(?:tsx?|py|dart)\b/;
const PULL_REQUEST = /\b(?:pull request|PR)\s*#?\d+/i;
const MIGRATION = /\b[A-Z]\w+ migration\b/;

/** Whether a text names a file, a folder of code or a pull request. */
export const isTechnical = (text: string): boolean =>
  FILE_PATH.test(text) || PULL_REQUEST.test(text) || MIGRATION.test(text);

/** The plain name of a code source; the file or pull request itself stays in `technical`. */
export function plainSource(label: string): {
  label: string;
  technical: string | null;
} {
  if (!isTechnical(label)) return { label, technical: null };
  return {
    label: PULL_REQUEST.test(label)
      ? 'Past changes to Ally'
      : 'How Ally works today',
    technical: label,
  };
}

/** A person's own words as evidence shows them: theirs, and not checked. */
const claimText = (who: string, words: string, max: number): string => {
  const said = words
    .replace(/["“”]/g, "'")
    .replace(/[.…\s]+$/, '')
    .trim();
  const cut =
    said.length > max
      ? `${said.slice(0, said.lastIndexOf(' ', max) > 20 ? said.lastIndexOf(' ', max) : max)}…`
      : said;
  return `${who} says: “${cut}”. Not checked yet.`;
};

const CLAIM_CHARS = 240;

/**
 * The evidence section as it may be shown. `factOf` gives the words of the fact a source key came
 * from, so a person's claim is quoted, never the writer's rewording of it.
 */
export function honestEvidence(input: {
  header: string | null;
  items: DocItem[];
  sources: Record<string, DocSource>;
  /** The facts an item cites, with their text and sources. */
  factsOf: (item: number) => { text: string; sources: string[] }[];
}): { header: string | null; items: DocItem[] } {
  const real: DocItem[] = [];
  const claims: DocItem[] = [];
  input.items.forEach((item, n) => {
    const outside = item.sources.filter((k) =>
      isOutsideEvidence(input.sources[k]),
    );
    if (outside.length) {
      // Everything it said was refused (a file name, a number nobody gave).
      if (!item.text) return;
      real.push({
        ...item,
        // The agent can't back its own line.
        sources: item.sources.filter((k) => input.sources[k]?.kind !== 'agent'),
      });
      return;
    }
    for (const f of input.factsOf(n)) {
      const key = f.sources.find((k) => input.sources[k]?.kind === 'answer');
      if (!key) continue;
      const name = String(input.sources[key].name ?? '').trim();
      const text = claimText(
        name ? name.split(/\s+/)[0] : 'The person asking',
        f.text,
        CLAIM_CHARS,
      );
      if (!claims.some((c) => c.text === text))
        claims.push({ text, sources: [key] });
    }
  });
  // A web page says something about the world outside, never that people using Ally need this.
  const need = real.some((i) =>
    i.sources.some(
      (k) =>
        isOutsideEvidence(input.sources[k]) && input.sources[k]?.kind !== 'web',
    ),
  );
  return {
    header: need ? input.header : NO_EVIDENCE_YET,
    items: [...real, ...claims],
  };
}
