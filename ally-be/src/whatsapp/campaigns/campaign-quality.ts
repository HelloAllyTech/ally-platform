/**
 * WA-C: Meta's warnings about a number's health, from the webhook (`phone_number_quality_update`
 * and `account_update`). Any flag or downgrade pauses that account's running campaigns; an
 * upgrade or an unflag pauses nothing (the owner resumes).
 */

/** Quality events that pause campaigns. */
const QUALITY_WARNINGS = new Set(['FLAGGED', 'DOWNGRADE']);
/** Account events that pause campaigns. */
const ACCOUNT_WARNINGS = new Set([
  'ACCOUNT_VIOLATION',
  'ACCOUNT_RESTRICTION',
  'DISABLED_UPDATE',
]);

export interface QualityWarning {
  /** The WhatsApp business account (the webhook entry's id). */
  wabaId: string;
  field: 'phone_number_quality_update' | 'account_update';
  event: string;
  displayPhoneNumber: string | null;
}

export function parseQualityWarnings(body: unknown): QualityWarning[] {
  const out: QualityWarning[] = [];
  const entries = (body as { entry?: unknown })?.entry;
  if (!Array.isArray(entries)) return out;
  for (const entry of entries) {
    const wabaId = String((entry as { id?: unknown })?.id ?? '');
    const changes = (entry as { changes?: unknown })?.changes;
    if (!wabaId || !Array.isArray(changes)) continue;
    for (const change of changes) {
      const field = (change as { field?: unknown })?.field;
      const value = (change as { value?: Record<string, unknown> })?.value;
      const event = String(value?.event ?? '').toUpperCase();
      const warns =
        (field === 'phone_number_quality_update' &&
          QUALITY_WARNINGS.has(event)) ||
        (field === 'account_update' && ACCOUNT_WARNINGS.has(event));
      if (!warns) continue;
      out.push({
        wabaId,
        field,
        event,
        displayPhoneNumber:
          typeof value?.display_phone_number === 'string'
            ? value.display_phone_number
            : null,
      });
    }
  }
  return out;
}
