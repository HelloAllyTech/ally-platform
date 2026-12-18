/**
 * RO1 F (M12-4): what the call log's readers count, said once. Live, the hourly checks, the
 * bench's rows and the cost report all read these, so a test bench run never looks like live
 * traffic and a hedge's cancelled loser never looks like a failure.
 */

/** Live traffic: not a test bench call. */
export const LIVE_CALL_SQL = 'bench_run_id IS NULL';

/**
 * A call that failed. A crisis hedge cancels the slower of its two calls once the other
 * answers: that loser (`error_code = 'cancelled'`) did nothing wrong.
 */
export const FAILED_CALL_SQL =
  "(NOT ok AND coalesce(error_code, '') <> 'cancelled')";
