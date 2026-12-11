/**
 * RX1 B1, one-off and read-only: the PDFs on good bots that were read before the PDF reader kept
 * headings and paragraphs, and came out as one or two passages.
 *
 * Reading such a PDF again from the knowledge book re-cuts its stored text, which has no headings
 * (`KbIngestService.stageBookVersion` and `reindex` re-cut `raw_text` with no sections), so it stays
 * flat. Uploading the file again reads it with the new reader. This script only lists the
 * candidates, per bot, for whoever decides to ask owners (or support) to upload them again. It
 * writes nothing.
 *
 *   DB_HOST=… DB_PORT=… DB_USERNAME=… DB_PASSWORD=… DB_DATABASE=… \
 *     npx ts-node -r tsconfig-paths/register scripts/rx1-list-flat-pdfs.ts [--max-passages 2]
 *
 * NOT RUN anywhere by RX1: it reads a real database, so it waits for an OK.
 */

import { config as loadEnv } from 'dotenv';
loadEnv();

import { DataSource } from 'typeorm';

const MAX_PASSAGES = (() => {
  const i = process.argv.indexOf('--max-passages');
  const n = i === -1 ? 2 : Number(process.argv[i + 1]);
  return Number.isInteger(n) && n > 0 ? n : 2;
})();

async function main(): Promise<void> {
  const database = process.env.DB_DATABASE;
  if (!database) throw new Error('DB_DATABASE is not set.');
  const ds = new DataSource({
    type: 'postgres',
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT || '5432', 10),
    username: process.env.DB_USERNAME,
    password: process.env.DB_PASSWORD,
    database,
    entities: [],
    synchronize: false,
  });
  await ds.initialize();
  try {
    const rows = (await ds.query(
      `SELECT d.owner_chatbot_id AS chatbot_id, d.id, d.title, d.file_name,
              count(c.id)::int AS passages,
              coalesce(sum(c.token_count), 0)::int AS tokens
         FROM kb_documents d
         JOIN kb_document_chunks c
           ON c.document_id = d.id AND c.chunk_version = d.chunk_version AND c.state = 'live'
        WHERE d.source_type = 'pdf' AND d.archived_at IS NULL
          AND d.owner_chatbot_id IS NOT NULL
        GROUP BY d.id
       HAVING count(c.id) <= $1
        ORDER BY d.owner_chatbot_id, d.title`,
      [MAX_PASSAGES],
    )) as Array<{
      chatbot_id: string;
      id: string;
      title: string;
      file_name: string | null;
      passages: number;
      tokens: number;
    }>;
    for (const row of rows) {
      console.log(
        [
          row.chatbot_id,
          row.id,
          `${row.passages} passage(s)`,
          `${row.tokens} tokens`,
          row.file_name ?? row.title,
        ].join('\t'),
      );
    }
    console.log(
      `${rows.length} PDF(s) with ${MAX_PASSAGES} or fewer passages. Nothing was changed.`,
    );
  } finally {
    await ds.destroy();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
