import { Injectable, Optional } from '@nestjs/common';
import { randomUUID } from 'crypto';
import {
  ANALYZE_IMAGE,
  AnalyzeRuntime,
  DockerAnalyzeRuntime,
  failed,
} from './analyze-runtime';
import type {
  AnalyzeReceipt,
  Dataset,
  SandboxPayload,
  SandboxResult,
} from './analyze.types';
import { IncusAnalyzeRuntime, incusConfigFromEnv } from './incus-runtime';
import { Masker, sha256 } from './masking';

/** The longest code the Copilot may send in one run. */
export const MAX_CODE_CHARS = 8000;
/** The most rows one run may take in, across its files. */
export const MAX_INPUT_ROWS = 50_000;
const FILE_NAME = /^[a-z][a-z0-9_]{0,40}$/;

export interface AnalyzeRun {
  result: SandboxResult;
  receipt: AnalyzeReceipt;
  /** Stays in Ally: what each token stands for, for the builder's own org. */
  masker: Masker;
}

/** Which runtime this backend uses: `ANALYZE_RUNTIME` = docker | incus | off. */
export function runtimeFromEnv(env = process.env): AnalyzeRuntime | null {
  const pick =
    env.ANALYZE_RUNTIME ?? (env.NODE_ENV === 'production' ? 'off' : 'docker');
  if (pick === 'docker')
    return new DockerAnalyzeRuntime(env.ANALYZE_IMAGE || ANALYZE_IMAGE);
  if (pick === 'incus') {
    // Stop 1 (23 Dec 2026): an Incus container on our servers (SANDBOX.md).
    const cfg = incusConfigFromEnv(env);
    return cfg ? new IncusAnalyzeRuntime(cfg) : null;
  }
  return null;
}

export function maskSecretFromEnv(env = process.env): string {
  return (
    env.ANALYZE_MASK_SECRET ||
    env.PHI_DATA_ENCRYPTION_KEY ||
    env.JWT_ACCESS_SECRET ||
    ''
  );
}

/**
 * AF3-X: one analysis. Ally's code has read one org's rows already; here they are masked, sent with
 * the Copilot's code to the sandbox, and what comes back is checked. Never more than one org per
 * run: the masker is the org's, and every dataset must be read for that org by the caller.
 */
@Injectable()
export class AnalyzeService {
  private readonly runtime: AnalyzeRuntime | null;
  private readonly secret: string;

  constructor(
    @Optional() runtime?: AnalyzeRuntime | null,
    @Optional() secret?: string,
  ) {
    this.runtime = runtime === undefined ? runtimeFromEnv() : runtime;
    this.secret = secret ?? maskSecretFromEnv();
  }

  get available(): boolean {
    return this.runtime !== null && Boolean(this.secret);
  }

  /** The masked payload exactly as the sandbox would get it (also what the masking test reads). */
  payloadOf(
    orgId: string,
    code: string,
    datasets: Dataset[],
  ): { payload: SandboxPayload; masker: Masker } {
    const masker = new Masker(this.secret, orgId);
    const files: Record<string, string> = {};
    for (const ds of datasets) files[`${ds.name}.csv`] = masker.csv(ds);
    return { payload: { code, files }, masker };
  }

  async run(input: {
    orgId: string;
    code: string;
    datasets: Dataset[];
    runId?: string;
  }): Promise<AnalyzeRun> {
    const runId = input.runId ?? randomUUID();
    const started = new Date();
    const { payload, masker } = this.payloadOf(
      input.orgId,
      input.code,
      input.datasets,
    );
    let result: SandboxResult;
    const rows = input.datasets.reduce((n, d) => n + d.rows.length, 0);
    if (!this.runtime || !this.secret) result = failed('runtime_unavailable');
    else if (!input.code.trim() || input.code.length > MAX_CODE_CHARS)
      result = failed('bad_request', 'The code is empty or too long.');
    else if (input.datasets.some((d) => !FILE_NAME.test(d.name)))
      result = failed('bad_request', 'A file name is not lower_snake_case.');
    else if (rows > MAX_INPUT_ROWS)
      result = failed('bad_request', 'Too many rows for one run.');
    else result = await this.runtime.run(payload, { runId });

    const receipt: AnalyzeReceipt = {
      run_id: runId,
      runtime: this.runtime?.name ?? 'off',
      image: this.runtime?.image ?? '',
      org: input.orgId,
      code: input.code,
      code_sha256: sha256(input.code),
      inputs: input.datasets.map((d) => ({
        name: d.name,
        rows: d.rows.length,
        columns: d.columns.map((c) => ({ key: c.key, kind: c.kind })),
        sha256: sha256(payload.files[`${d.name}.csv`] ?? ''),
      })),
      outputs: {
        numbers: result.numbers,
        tables: result.tables.map((t) => ({
          name: t.name,
          rows: t.total_rows,
        })),
        charts: result.charts.map((c) => c.name),
      },
      error: result.error,
      ms: result.ms,
      started_at: started.toISOString(),
      cost_usd: 0,
    };
    return { result, receipt, masker };
  }
}
