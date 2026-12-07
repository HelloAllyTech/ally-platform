/**
 * Ids a model hands back are untrusted: one cut short ("invalid input syntax for type uuid") makes
 * Postgres throw and fails the whole run, and the answers it was processing are retried into the
 * same failure. Every query keyed on a model-supplied id filters through these first.
 */
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isUuid = (value: unknown): value is string =>
  typeof value === 'string' && UUID_RE.test(value);

export const onlyUuids = (ids: unknown[]): string[] => ids.filter(isUuid);
