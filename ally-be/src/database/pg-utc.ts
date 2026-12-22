import { defaults, types } from 'pg';

/**
 * FX20 J (TR-23): `timestamp without time zone` values are UTC, read and written, whatever the
 * host's time zone.
 *
 * Most tables keep their times in `timestamp` columns (no zone) that Postgres fills with `now()`
 * in the session's zone, UTC. node-postgres, left to itself, reads such a value as the HOST's local
 * time and writes a `Date` in it too. On a UTC server the two agree; on a host in India the chat
 * page showed every message 5.5 hours early (`createdAt` 03:10Z for a message sent at 08:40Z): the
 * column held 08:40, written by `now()` in UTC, and was read back as 08:40 IST.
 *
 * Read as UTC (the parser for type 1114) and written as UTC (`parseInputDatesAsUTC`), the app sees
 * the same instants on every host, as it does in production. `timestamptz` (1184) carries its own
 * zone and is unchanged. Imported by every data source before it connects.
 */
export const TIMESTAMP_WITHOUT_TIME_ZONE = 1114;

const fallback = types.getTypeParser(TIMESTAMP_WITHOUT_TIME_ZONE) as (
  value: string,
) => unknown;

export function readTimestampAsUtc(value: string | null): unknown {
  if (value === null) return null;
  // "2026-12-21 08:40:00.123456": the wall time in UTC. Anything else ("infinity", a BC date)
  // as node-postgres reads it.
  if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d+)?$/.test(value)) {
    return fallback(value);
  }
  return new Date(`${value.replace(' ', 'T')}Z`);
}

types.setTypeParser(TIMESTAMP_WITHOUT_TIME_ZONE, readTimestampAsUtc);
(defaults as { parseInputDatesAsUTC?: boolean }).parseInputDatesAsUTC = true;
