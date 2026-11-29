/**
 * P7 question: should the paste heading heuristic require blank-line separation?
 *
 * Re-cuts every pasted document of a database in memory four ways and counts headings, passages,
 * short passages (< 40 characters) and heading-only passages. Read only.
 *
 *   cd ally-be && PGURL=postgres://... npx ts-node -r tsconfig-paths/register \
 *     ../plans/assistant-book/spikes/paste-headings.ts
 *
 * Variants of the heading test (extractor/index.ts `extractPastedText`):
 *   today      any short, unpunctuated, capitalised line
 *   blankBefore  the same, and the line before is blank (or it is the first line)
 *   blankAround  the same, and blank lines both before and after
 */
import { Client } from 'pg';
import { chunkDocument } from 'src/knowledge-base/util/chunker';
import { KB_CHUNK_PROFILES } from 'src/knowledge-base/constants/knowledge-base.constants';
import { KbCorpus } from 'src/knowledge-base/enum/knowledge-base.enum';

type Variant = 'today' | 'blankBefore' | 'blankAround';

function sections(text: string, variant: Variant, inSections: boolean) {
  const out: Array<{ path: string; start: number; end: number }> = [];
  const lines = text.split('\n');
  let offset = 0;
  lines.forEach((line, i) => {
    const c = line.trim();
    let heading =
      c.length > 0 &&
      c.length <= 80 &&
      !/[.!?;:]$/.test(c) &&
      /^[A-Z0-9]/.test(c) &&
      c.split(/\s+/).length <= 10;
    const before = i === 0 || lines[i - 1].trim() === '';
    const after = i === lines.length - 1 || lines[i + 1].trim() === '';
    if (variant === 'blankBefore') heading = heading && before;
    if (variant === 'blankAround') heading = heading && before && after;
    if (heading) {
      if (out.length) out[out.length - 1].end = offset;
      out.push({
        path: c,
        start: inSections ? offset : offset + line.length,
        end: text.length,
      });
    }
    offset += line.length + 1;
  });
  return out;
}

async function main() {
  const db = new Client({ connectionString: process.env.PGURL });
  await db.connect();
  const docs = (
    await db.query(
      `SELECT d.id, d.raw_text, d.tags, c.knowledge_book, c.safety_pack
         FROM kb_documents d LEFT JOIN chatbots c ON c.id = d.owner_chatbot_id
        WHERE d.source_type = 'paste' AND d.archived_at IS NULL AND length(d.raw_text) > 0`,
    )
  ).rows;
  await db.end();
  const profile = KB_CHUNK_PROFILES[KbCorpus.WHATSAPP_QA];
  const rows: string[] = [];
  for (const book of [false, true]) {
    for (const variant of ['today', 'blankBefore', 'blankAround'] as Variant[]) {
      let headings = 0;
      let chunks = 0;
      let short = 0;
      let headingOnly = 0;
      let changedDocs = 0;
      for (const d of docs) {
        const text = String(d.raw_text).trim();
        // As ingest decides: onboarding pages and safety-pack assistants keep headings inside
        // their sections; a book assistant does too, and keeps them with their passage.
        const inSections =
          book || (d.tags ?? []).includes('onboarding') || Boolean(d.safety_pack);
        const s = sections(text, variant, inSections);
        const cut = chunkDocument(
          { text, pages: [], sections: s },
          profile,
          { headingsWithPassage: book },
        );
        const base = chunkDocument(
          { text, pages: [], sections: sections(text, 'today', inSections) },
          profile,
          { headingsWithPassage: book },
        );
        if (cut.map((c) => c.text).join('\u0000') !== base.map((c) => c.text).join('\u0000')) {
          changedDocs += 1;
        }
        headings += s.length;
        chunks += cut.length;
        short += cut.filter((c) => c.text.trim().length < 40).length;
        headingOnly += cut.filter((c) =>
          s.some((h) => h.path === c.text.trim()),
        ).length;
      }
      rows.push(
        `| ${book ? 'book' : 'pre-book'} | ${variant} | ${headings} | ${chunks} | ${short} | ${headingOnly} | ${changedDocs} of ${docs.length} |`,
      );
    }
  }
  console.log(
    '| Cut | Heading test | Headings | Passages | Under 40 chars | Heading alone | Documents cut differently from today |',
  );
  console.log('|---|---|---|---|---|---|---|');
  rows.forEach((r) => console.log(r));
}

void main();
