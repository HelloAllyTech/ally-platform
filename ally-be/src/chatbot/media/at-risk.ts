import type { DataSource } from 'typeorm';

/** How long after a crisis or emergency reply nothing but crisis replies may go (the brief). */
export const AT_RISK_HOLD_HOURS = 24;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * MM1: whether this person was flagged at risk in the last 24 hours, in this conversation or any of
 * their conversations with the assistant. Then no file goes (a crisis reply never carries one).
 *
 * It reads every place a flag lands: the shared conversation's latest flag (`safety_at`, set by the
 * crisis flag service, keyword or late verdict), a crisis reply in the shared store, and a crisis
 * reply on WhatsApp's own tables (`wa_*` is WhatsApp's source of truth; the shared copy may be off).
 * A preview conversation (`preview-…`) has no record and is never at risk here: Try it sends to
 * nobody. Fails closed: if the check can't run, the answer is "at risk".
 */
export async function atRiskWithin24h(
  dataSource: Pick<DataSource, 'query'>,
  conversationId: string,
  contactId: string | null,
): Promise<boolean> {
  if (!UUID.test(conversationId)) return false;
  try {
    const rows = (await dataSource.query(
      `SELECT 1 FROM chatbot_conversations c
        WHERE c.safety_at > now() - ($3 || ' hours')::interval
          AND (c.id = $1 OR ($2::uuid IS NOT NULL AND c.contact_id = $2::uuid))
       UNION ALL
       SELECT 1 FROM chatbot_messages m
         JOIN chatbot_conversations c2 ON c2.id = m.conversation_id
        WHERE m.handled_by = 'crisis'
          AND m."createdAt" > now() - ($3 || ' hours')::interval
          AND (m.conversation_id = $1 OR ($2::uuid IS NOT NULL AND c2.contact_id = $2::uuid))
       UNION ALL
       SELECT 1 FROM wa_messages w
        WHERE w.handled_by = 'crisis'
          AND w."createdAt" > now() - ($3 || ' hours')::interval
          AND w.contact_id = (SELECT wc.contact_id FROM wa_conversations wc WHERE wc.id = $1)
       LIMIT 1`,
      [
        conversationId,
        contactId && UUID.test(contactId) ? contactId : null,
        String(AT_RISK_HOLD_HOURS),
      ],
    )) as unknown[];
    return rows.length > 0;
  } catch {
    return true;
  }
}
