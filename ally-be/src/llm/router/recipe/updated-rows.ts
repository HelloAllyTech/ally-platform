/**
 * How many rows an `UPDATE … RETURNING` changed. TypeORM's Postgres driver answers an UPDATE or a
 * DELETE with `[rows, affectedCount]`, not the rows, so `result.length` is always 2: a guarded write
 * ("only if nobody changed it meanwhile") must read the count, never the array's length.
 */
export function updatedRows(result: unknown): number {
  if (
    Array.isArray(result) &&
    result.length === 2 &&
    Array.isArray(result[0]) &&
    typeof result[1] === 'number'
  ) {
    return result[1];
  }
  return Array.isArray(result) ? result.length : 0;
}
