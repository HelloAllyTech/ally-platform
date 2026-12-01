import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { assistantZone } from 'src/chatbot/agent-tools/list-tools';
import { offeredField } from '../templates/template-fields';
import { dayIn } from '../zone-time';

/**
 * What a message about one list entry may say: when it starts, where, and what it is. Only these
 * facts fill a template's variables, and a health assistant's never include what it's for.
 */
export interface EntryFacts {
  entryId: string;
  chatbotId: string;
  collectionKey: string;
  collectionName: string;
  contactId: string | null;
  status: string | null;
  /** When it starts: its own date-time field, else the date-time of the slot, class, event or shift it's for. */
  startsAt: Date | null;
  /** That start's day in the assistant's time zone (YYYY-MM-DD). */
  startsOnLocal: string | null;
  /** Where: a field named like location, place, address, venue, branch or centre. */
  place: string | null;
  /** What it's for: the related entry's title (e.g. an event's name), else the list's name. */
  title: string | null;
  /** The entry's own date field (a callback's preferred day), when it has no date-time. */
  day: string | null;
  timeZone: string;
  data: Record<string, unknown>;
}

interface FieldRow {
  key: string;
  type: string;
  options: { to?: string } | null;
  privacy?: { never_store?: boolean; masked?: boolean } | null;
}

const PLACE_KEY =
  /(location|place|address|venue|branch|centre|center|site|room)/i;

/** WA-B §4: an entry's start, place and title, for confirmations, reminders and segments. */
@Injectable()
export class EntryFactsService {
  constructor(private readonly dataSource: DataSource) {}

  async factsFor(
    chatbotId: string,
    entryId: string,
  ): Promise<EntryFacts | null> {
    const [entry]: {
      id: string;
      data: Record<string, unknown>;
      contact_id: string | null;
      collection_id: string;
      key: string;
      name: string;
      settings: { title_field?: string } | null;
      bot_settings: unknown;
    }[] = await this.dataSource.query(
      `SELECT r.id, r.data, r.contact_id, r.collection_id, l.key, l.name, l.settings,
              b.settings AS bot_settings
         FROM collection_records r
         JOIN collections l ON l.id = r.collection_id
         JOIN chatbots b ON b.id = r.chatbot_id
        WHERE r.id = $1 AND r.chatbot_id = $2 AND r.deleted_at IS NULL`,
      [entryId, chatbotId],
    );
    if (!entry) return null;
    const timeZone = assistantZone(
      (entry.bot_settings ?? null) as Parameters<typeof assistantZone>[0],
    );
    const fields = await this.fieldsOf(entry.collection_id);

    let startsAt = this.firstDateTime(fields, entry.data);
    let place = this.placeIn(fields, entry.data);
    let title: string | null = null;
    if (!startsAt || !place) {
      for (const f of fields) {
        if (
          f.type !== 'relation' ||
          !f.options?.to ||
          f.options.to === 'contact'
        )
          continue;
        const relatedId = entry.data[f.key];
        if (typeof relatedId !== 'string') continue;
        const related = await this.related(chatbotId, relatedId);
        if (!related) continue;
        const relatedFields = await this.fieldsOf(related.collection_id);
        startsAt ??= this.firstDateTime(relatedFields, related.data);
        place ??= this.placeIn(relatedFields, related.data);
        const titleKey = related.settings?.title_field;
        const titleValue = titleKey ? related.data[titleKey] : null;
        const titleType = relatedFields.find((rf) => rf.key === titleKey)?.type;
        if (
          !title &&
          typeof titleValue === 'string' &&
          titleType !== 'datetime'
        ) {
          title = titleValue.slice(0, 120);
        }
        if (startsAt) break;
      }
    }
    const dayField = fields.find((f) => f.type === 'date');
    const day =
      dayField && typeof entry.data[dayField.key] === 'string'
        ? String(entry.data[dayField.key]).slice(0, 10)
        : null;

    return {
      entryId: entry.id,
      chatbotId,
      collectionKey: entry.key,
      collectionName: entry.name,
      contactId: entry.contact_id,
      status: typeof entry.data.status === 'string' ? entry.data.status : null,
      startsAt,
      startsOnLocal: startsAt ? dayIn(timeZone, startsAt) : null,
      place,
      title: title ?? entry.name,
      day,
      timeZone,
      data: entry.data,
    };
  }

  /**
   * One field's raw value for a template detail: on the entry itself when it's in `list`, else on
   * the entry it relates to in `list` (a booking's shift). Null when there's none, or when the field
   * may no longer fill a message (removed, or marked private since the template was saved).
   */
  async fieldValue(
    chatbotId: string,
    entryId: string,
    list: string,
    field: string,
  ): Promise<{ type: string; value: unknown } | null> {
    const [entry]: {
      data: Record<string, unknown>;
      collection_id: string;
      key: string;
    }[] = await this.dataSource.query(
      `SELECT r.data, r.collection_id, l.key
         FROM collection_records r JOIN collections l ON l.id = r.collection_id
        WHERE r.id = $1 AND r.chatbot_id = $2 AND r.deleted_at IS NULL`,
      [entryId, chatbotId],
    );
    if (!entry) return null;
    const fields = await this.fieldsOf(entry.collection_id);
    const read = (rows: FieldRow[], data: Record<string, unknown>) => {
      const f = rows.find((r) => r.key === field);
      if (!f || !offeredField(f)) return null;
      const value = data[field];
      return value === null || value === undefined || value === ''
        ? null
        : { type: f.type, value };
    };
    if (entry.key === list) return read(fields, entry.data);
    for (const f of fields) {
      if (f.type !== 'relation' || !f.options?.to || f.options.to === 'contact')
        continue;
      const relatedId = entry.data[f.key];
      if (typeof relatedId !== 'string') continue;
      const related = await this.related(chatbotId, relatedId);
      if (!related || related.key !== list) continue;
      return read(await this.fieldsOf(related.collection_id), related.data);
    }
    return null;
  }

  private async fieldsOf(collectionId: string): Promise<FieldRow[]> {
    return this.dataSource.query(
      `SELECT key, type, options, privacy FROM collection_fields
        WHERE collection_id = $1 AND archived_at IS NULL
        ORDER BY position, key`,
      [collectionId],
    );
  }

  private async related(chatbotId: string, id: string) {
    const [row]: {
      collection_id: string;
      data: Record<string, unknown>;
      settings: { title_field?: string } | null;
      key: string;
    }[] = await this.dataSource.query(
      `SELECT r.collection_id, r.data, l.settings, l.key
         FROM collection_records r JOIN collections l ON l.id = r.collection_id
        WHERE r.id::text = $1 AND r.chatbot_id = $2 AND r.deleted_at IS NULL`,
      [id, chatbotId],
    );
    return row ?? null;
  }

  private firstDateTime(
    fields: FieldRow[],
    data: Record<string, unknown>,
  ): Date | null {
    for (const f of fields) {
      if (f.type !== 'datetime') continue;
      const value = data[f.key];
      if (typeof value !== 'string') continue;
      const at = new Date(value);
      if (!Number.isNaN(at.getTime())) return at;
    }
    return null;
  }

  private placeIn(
    fields: FieldRow[],
    data: Record<string, unknown>,
  ): string | null {
    for (const f of fields) {
      if (
        !PLACE_KEY.test(f.key) ||
        !['text', 'long_text', 'select'].includes(f.type)
      )
        continue;
      const value = data[f.key];
      if (typeof value === 'string' && value.trim())
        return value.trim().slice(0, 200);
    }
    return null;
  }
}
