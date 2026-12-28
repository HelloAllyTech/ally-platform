/**
 * AF3-X: the `analyze` tool's shapes (chunk-af3 §3 AF3-X, SANDBOX.md).
 *
 * The Copilot writes Python; Ally's code masks the data it runs over and hands both to a
 * locked-down runtime; what comes back is only what the code gave to `out`: named numbers,
 * tables and charts (SVG plus the rows behind them). Every run leaves a receipt.
 */

/** How a column is treated before it enters the sandbox. */
export type ColumnKind =
  /** Counts, dates, categories, numbers, bot names: kept, but scanned for a phone, email or ID. */
  | 'keep'
  /** A visitor's name. */
  | 'name'
  | 'phone'
  | 'email'
  /** A college, member, roll or other ID. */
  | 'id'
  /** Free text a person wrote: replaced whole, so code can count it but never read it. */
  | 'text'
  /** Never sent at all. */
  | 'drop';

export interface DatasetColumn {
  key: string;
  kind: ColumnKind;
}

/** One table of a single org's data, as Ally's code read it (unmasked; never leaves Ally). */
export interface Dataset {
  /** File name in the sandbox: lower_snake_case, `.csv` is added. */
  name: string;
  columns: DatasetColumn[];
  rows: Array<Record<string, unknown>>;
}

/** What the runtime receives: masked CSV text only. */
export interface SandboxPayload {
  code: string;
  files: Record<string, string>;
  limits?: Partial<SandboxLimits>;
}

export interface SandboxLimits {
  wall_s: number;
  cpu_s: number;
  mem_mb: number;
  file_mb: number;
  procs: number;
  out_kb: number;
}

export type SandboxError =
  | 'timeout'
  | 'killed'
  | 'memory'
  | 'output_too_large'
  | 'code_failed'
  | 'bad_request'
  | 'runtime_unavailable'
  | 'busy'
  | 'bad_output';

export interface SandboxTable {
  name: string;
  columns: string[];
  rows: unknown[][];
  total_rows: number;
}

export interface SandboxChart {
  name: string;
  title: string;
  svg: string;
  columns: string[];
  rows: unknown[][];
}

/** What came back from one run, checked for shape. */
export interface SandboxResult {
  ok: boolean;
  error: SandboxError | null;
  log: string;
  ms: number;
  tables: SandboxTable[];
  charts: SandboxChart[];
  numbers: Record<string, number>;
}

/** A run's receipt: what went in, what ran, what came out (chunk-af3 §3 AF3-X 4). */
export interface AnalyzeReceipt {
  run_id: string;
  runtime: string;
  image: string;
  /** The org the data is from (its id); one org per run. */
  org: string;
  code: string;
  code_sha256: string;
  inputs: Array<{
    name: string;
    rows: number;
    columns: Array<{ key: string; kind: ColumnKind }>;
    sha256: string;
  }>;
  outputs: {
    numbers: Record<string, number>;
    tables: Array<{ name: string; rows: number }>;
    charts: string[];
  };
  error: SandboxError | null;
  ms: number;
  started_at: string;
  /** The sandbox's own compute is Ally's and not priced per run; the model's calls are metered. */
  cost_usd: number;
}
