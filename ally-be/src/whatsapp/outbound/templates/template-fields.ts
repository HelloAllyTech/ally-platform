import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { isFieldMapping, TemplateVariableMap } from './template.types';

/** A field a template detail may be filled from. */
export interface TemplateField {
  key: string;
  label: string;
  type: string;
}

/** One list's fields that a template detail may be filled from. */
export interface TemplateFieldList {
  list: string;
  name: string;
  fields: TemplateField[];
}

/** Short values a message can say: never long text, people, contact details, yes/no or files. */
const OFFERED_TYPES = new Set(['text', 'select', 'number', 'date', 'datetime']);

/**
 * Words in a field's name that suggest something private or internal, left out even when the type
 * fits: a message to someone's phone must not read out notes, a reason, health details or contact
 * data. Matched against the name's parts (`visit_reason` → visit, reason), so `stage` isn't `age`.
 */
const PRIVATE_WORDS = new Set([
  'note',
  'notes',
  'reason',
  'comment',
  'comments',
  'description',
  'message',
  'details',
  'diagnosis',
  'symptom',
  'symptoms',
  'condition',
  'conditions',
  'medication',
  'medications',
  'medical',
  'allergy',
  'allergies',
  'health',
  'email',
  'phone',
  'mobile',
  'whatsapp',
  'dob',
  'birth',
  'birthday',
  'age',
  'gender',
  'aadhaar',
  'pan',
  'passport',
  'password',
  'secret',
  'token',
  'income',
  'salary',
  'caste',
  'religion',
]);

const isPrivateKey = (key: string): boolean =>
  key
    .toLowerCase()
    .split('_')
    .some((word) => PRIVATE_WORDS.has(word));

/** Whether a list field may fill a template detail. */
export function offeredField(field: {
  key: string;
  type: string;
  privacy?: { never_store?: boolean; masked?: boolean } | null;
}): boolean {
  return (
    OFFERED_TYPES.has(field.type) &&
    field.key !== 'status' &&
    !field.privacy?.never_store &&
    !field.privacy?.masked &&
    !isPrivateKey(field.key)
  );
}

/**
 * The assistant's list fields a template detail may be filled from (Share → WhatsApp templates).
 * A health assistant gets none: its details stay names, date, time and place.
 */
@Injectable()
export class TemplateFieldsService {
  constructor(private readonly dataSource: DataSource) {}

  async available(
    chatbotId: string,
    health: boolean,
  ): Promise<TemplateFieldList[]> {
    if (health) return [];
    const rows: {
      list: string;
      name: string;
      key: string;
      label: string | null;
      type: string;
      privacy: { never_store?: boolean; masked?: boolean } | null;
    }[] = await this.dataSource.query(
      `SELECT l.key AS list, l.name, f.key, f.label, f.type, f.privacy
         FROM collections l
         JOIN collection_fields f ON f.collection_id = l.id AND f.archived_at IS NULL
        WHERE l.chatbot_id = $1 AND l.deleted_at IS NULL AND l.kind = 'list'
        ORDER BY l.name, f.position, f.key`,
      [chatbotId],
    );
    const lists = new Map<string, TemplateFieldList>();
    for (const row of rows) {
      if (!offeredField(row)) continue;
      const entry = lists.get(row.list) ?? {
        list: row.list,
        name: row.name,
        fields: [],
      };
      entry.fields.push({
        key: row.key,
        label: row.label?.trim() || row.key,
        type: row.type,
      });
      lists.set(row.list, entry);
    }
    return [...lists.values()];
  }

  /** Whether every field a map names is one `available` offers (it may have been removed since). */
  async allOffered(
    chatbotId: string,
    map: TemplateVariableMap,
    health: boolean,
  ): Promise<boolean> {
    const wanted = Object.values(map).filter(isFieldMapping);
    if (!wanted.length) return true;
    const offered = await this.available(chatbotId, health);
    return wanted.every((m) =>
      offered.some(
        (l) => l.list === m.list && l.fields.some((f) => f.key === m.field),
      ),
    );
  }
}
