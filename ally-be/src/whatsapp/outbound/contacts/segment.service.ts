import { Injectable, Optional } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { Segment } from '../outbound.types';
import { EntryFactsService } from '../uses/entry-facts.service';

/** Entry statuses that are not a live booking or request. */
export const CLOSED_STATUSES = [
  'cancelled',
  'withdrawn',
  'no_show',
  'completed',
  'closed',
  'attended',
  'done',
  'called',
];

/**
 * WA-B §2: the contacts a segment covers, for one assistant. Every given condition must hold:
 * tags (all of them), an entry in a list (by status, and starting on a day), a chat in the last
 * N days, an opt-in for a purpose with no later opt-out.
 */
@Injectable()
export class SegmentService {
  constructor(
    private readonly dataSource: DataSource,
    @Optional() private readonly entries?: EntryFactsService,
  ) {}

  async contactIds(chatbotId: string, segment: Segment): Promise<string[]> {
    const where: string[] = ['c.chatbot_id = $1'];
    const params: unknown[] = [chatbotId];
    const add = (value: unknown) => {
      params.push(value);
      return `$${params.length}`;
    };

    if (segment.tags?.length) {
      // Case-insensitive: "Volunteers" and "volunteers" are one tag to an owner.
      where.push(
        `(SELECT array_agg(lower(t)) FROM unnest(c.tags) t) @> ${add(
          segment.tags.map((t) => t.toLowerCase()),
        )}::text[]`,
      );
    }
    if (segment.lastChatWithinDays && segment.lastChatWithinDays > 0) {
      where.push(
        `EXISTS (SELECT 1 FROM chatbot_conversations v
                  WHERE v.contact_id = c.id AND v.chatbot_id = c.chatbot_id
                    AND v.last_message_at > now() - make_interval(days => ${add(
                      Math.floor(segment.lastChatWithinDays),
                    )}))`,
      );
    }
    if (segment.optedInFor) {
      const purpose = add(segment.optedInFor);
      where.push(
        `(SELECT k.kind FROM contact_consents k
           WHERE k.chatbot_id = c.chatbot_id AND k.contact_id = c.id AND k.entry_id IS NULL
             AND (${purpose} = ANY(k.purposes) OR '*' = ANY(k.purposes))
           ORDER BY k."createdAt" DESC, k.id DESC LIMIT 1) = 'opt_in'`,
      );
    }
    let entryContacts: Set<string> | null = null;
    if (segment.listEntries) {
      entryContacts = new Set(
        await this.entryContactIds(chatbotId, segment.listEntries),
      );
      if (!entryContacts.size) return [];
      where.push(`c.id = ANY(${add([...entryContacts])}::uuid[])`);
    }

    const rows: { id: string }[] = await this.dataSource.query(
      `SELECT c.id FROM chatbot_contacts c WHERE ${where.join(' AND ')} ORDER BY c."createdAt"`,
      params,
    );
    return rows.map((r) => r.id);
  }

  private async entryContactIds(
    chatbotId: string,
    filter: NonNullable<Segment['listEntries']>,
  ): Promise<string[]> {
    const rows: { id: string; contact_id: string; status: string | null }[] =
      await this.dataSource.query(
        `SELECT r.id, r.contact_id, r.data->>'status' AS status
           FROM collection_records r
           JOIN collections l ON l.id = r.collection_id AND l.deleted_at IS NULL
          WHERE r.chatbot_id = $1 AND l.key = $2 AND r.deleted_at IS NULL
            AND r.contact_id IS NOT NULL`,
        [chatbotId, filter.collectionKey],
      );
    const wanted = filter.statuses?.length ? new Set(filter.statuses) : null;
    const live = rows.filter((r) =>
      wanted
        ? wanted.has(String(r.status ?? ''))
        : !CLOSED_STATUSES.includes(String(r.status ?? '')),
    );
    if (!filter.startsOn) return [...new Set(live.map((r) => r.contact_id))];
    if (!this.entries) return [];
    const out = new Set<string>();
    for (const r of live) {
      const facts = await this.entries.factsFor(chatbotId, r.id);
      if (facts?.startsOnLocal === filter.startsOn) out.add(r.contact_id);
    }
    return [...out];
  }
}
