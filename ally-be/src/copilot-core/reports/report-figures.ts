import type { DataSource } from 'typeorm';

/**
 * AF3-R: a report's figures for each bot over its period [from, to): the bots list's own
 * definitions (`my_bots`), counted over the report's dates instead of the last 30 days. Counts
 * only, never a conversation's text.
 */
export const REPORT_FIGURES = [
  'conversations',
  'messages',
  'people',
  'answered',
  'declined',
  'handed_over',
  'safety_moments',
] as const;
export type ReportFigure = (typeof REPORT_FIGURES)[number];

export type BotFigures = Record<ReportFigure, number>;

export async function reportFigures(
  db: Pick<DataSource, 'query'>,
  botIds: string[],
  from: Date,
  to: Date,
): Promise<Map<string, BotFigures>> {
  const out = new Map<string, BotFigures>();
  for (const id of botIds)
    out.set(
      id,
      Object.fromEntries(REPORT_FIGURES.map((f) => [f, 0])) as BotFigures,
    );
  if (!botIds.length) return out;
  const conversations: Record<string, string>[] = await db.query(
    `SELECT c.chatbot_id AS id,
            count(*) AS conversations,
            count(*) FILTER (WHERE c.needs_person_since >= $2 AND c.needs_person_since < $3)
              AS handed_over,
            count(*) FILTER (WHERE c.safety_first_at >= $2 AND c.safety_first_at < $3)
              AS safety_moments
       FROM chatbot_conversations c
      WHERE c.chatbot_id = ANY($1::uuid[]) AND c.started_at >= $2 AND c.started_at < $3
      GROUP BY 1`,
    [botIds, from, to],
  );
  const messages: Record<string, string>[] = await db.query(
    `SELECT c.chatbot_id AS id,
            count(*) FILTER (WHERE m.direction = 'inbound') AS messages,
            count(DISTINCT c.contact_id) FILTER (WHERE m.direction = 'inbound') AS people,
            count(*) FILTER (WHERE m.direction = 'outbound' AND m.handled_by = 'rag') AS answered,
            count(*) FILTER (WHERE m.direction = 'outbound' AND m.handled_by = 'declined')
              AS declined
       FROM chatbot_messages m
       JOIN chatbot_conversations c ON c.id = m.conversation_id
      WHERE c.chatbot_id = ANY($1::uuid[]) AND m."createdAt" >= $2 AND m."createdAt" < $3
      GROUP BY 1`,
    [botIds, from, to],
  );
  for (const row of [...conversations, ...messages]) {
    const figures = out.get(row.id);
    if (!figures) continue;
    for (const f of REPORT_FIGURES)
      if (row[f] !== undefined) figures[f] = Number(row[f]);
  }
  return out;
}

/** Nothing happened on any bot in the period (SC-10 when "Needs you" is empty too). */
export const allQuiet = (figures: Map<string, BotFigures>): boolean =>
  [...figures.values()].every((f) => REPORT_FIGURES.every((k) => !f[k]));
