import { Injectable, Logger } from '@nestjs/common';
import type {
  CopilotAnalyzeDeps,
  CopilotCoreDeps,
} from '../gateway/copilot-deps';
import type { CopilotRunClaims } from '../gateway/copilot-run-token.service';
import { AnalysisChartStore } from './analysis-charts';
import { CopilotUploads } from './uploads';
import { AnalyzeDatasetsService } from './analyze-datasets.service';
import { AnalyzeService, type AnalyzeRun } from './analyze.service';
import type { CrossBotScope } from '../across/cross-bot-scope';
import { pickBots } from '../across/my-bots-tool';
import { openLink } from '../across/open-links';

/** Rows of one table the model is shown; the whole table stays in the answer's card. */
export const TABLE_ROWS_SHOWN = 40;

/** How to write `analyze` code, said with the dataset list (never more than this). */
export const ANALYZE_HOW =
  "Python 3.12 with pandas, numpy and matplotlib; no network, 15 seconds. Each dataset is /work/in/<name>.csv. Give results only through `out`: out.number('name', value), out.table('name', dataframe), out.chart('name', fig, data=dataframe, title='…'). Names are lower_snake_case. People, phones, emails, IDs and free text are tokens (PERSON_…, TEXT_…): count and group them, never guess what they stand for. In the answer, write a number as {{name}} and it is filled in from out.number.";

/** How a table for import_rows is shaped, said with the lists. */
export const IMPORT_HOW =
  "For import_rows: out.table one row per entry, its columns named as the list's details. Dates YYYY-MM-DD; a date and time 'YYYY-MM-DD HH:MM' in the list's own time; numbers and money as numbers; yes/no as true/false; leave a cell empty when the sheet has nothing.";

/** The sandbox and its datasets, one injectable for the gateway. */
@Injectable()
export class CopilotAnalyzer {
  constructor(
    readonly service: AnalyzeService,
    readonly datasets: AnalyzeDatasetsService,
    readonly charts: AnalysisChartStore,
    readonly uploads: CopilotUploads,
  ) {}
}

export function liveAnalyzeDeps(a: CopilotAnalyzer): CopilotAnalyzeDeps {
  return {
    get available() {
      return a.service.available;
    },
    orgOf: (ids) => a.datasets.orgOf(ids),
    datasets: (ids, opts) => a.datasets.read(ids, opts),
    run: (input) => a.service.run(input),
    keepChart: (owner, ref, svg) => a.charts.keep(owner, ref, svg),
    keepTable: (owner, ref, table) => a.charts.keepTable(owner, ref, table),
    table: (owner, ref) => a.charts.table(owner, ref),
    uploads: (chatbotId, userId) => a.uploads.list(chatbotId, userId),
  };
}

/** The answer must fit the gateway's fence (COPILOT_CORE.MAX_RESULT_CHARS) whole. */
export const ANSWER_CHARS = 10_000;

/**
 * What a run gives the graph: its numbers, tables and charts (the first rows; the total said; a
 * chart by its ref, its SVG kept for the panel) and its receipt. A failed run says why in a word
 * and the end of its log, so the Copilot can fix the code once. Rows are cut until it fits.
 */
export function analyzeAnswer(run: AnalyzeRun): Record<string, unknown> {
  const { result, receipt } = run;
  const build = (shown: number) => ({
    ok: result.ok,
    ...(result.error ? { error: result.error } : {}),
    ...(result.ok ? {} : { log: result.log.slice(-1500) }),
    numbers: result.numbers,
    tables: result.tables.map((t) => ({
      name: t.name,
      columns: t.columns,
      rows: t.rows.slice(0, shown),
      total_rows: t.total_rows,
      table_ref: chartRef(receipt.run_id, t.name),
    })),
    charts: result.charts.map((c) => ({
      name: c.name,
      title: c.title,
      columns: c.columns,
      rows: c.rows.slice(0, shown),
      total_rows: c.rows.length,
      chart_ref: chartRef(receipt.run_id, c.name),
    })),
    receipt: {
      run_id: receipt.run_id,
      runtime: receipt.runtime,
      image: receipt.image,
      code_sha256: receipt.code_sha256,
      inputs: receipt.inputs.map((i) => ({
        name: i.name,
        rows: i.rows,
        sha256: i.sha256,
      })),
      outputs: receipt.outputs,
      error: receipt.error,
      ms: receipt.ms,
      started_at: receipt.started_at,
    },
  });
  let shown = TABLE_ROWS_SHOWN;
  let answer = build(shown);
  while (shown > 0 && JSON.stringify(answer).length > ANSWER_CHARS) {
    shown = Math.floor(shown / 2);
    answer = build(shown);
  }
  return answer;
}

export const chartRef = (runId: string, name: string) =>
  `${runId}:${name}`.replace(/[^A-Za-z0-9:_-]/g, '_').slice(0, 120);

/**
 * AF3-X: the `analyze` look. With no code, the datasets the code can read (names, columns, row
 * counts; never a value). With code, one sandbox run over the masked datasets: what the code gave
 * to `out`, and the run's receipt. Tokens stay tokens: no unmasked value reaches the model.
 *
 * AF3-M: `bots` widens it to the scope's bots (`all`, or names): one organisation, the ones this
 * person may read (`CrossBotScopeService`). This bot alone when not said. A name outside the scope
 * is counted, never echoed. Each bot read comes back with an Open link.
 */
export async function analyzeTool(
  deps: CopilotCoreDeps,
  claims: CopilotRunClaims,
  args: Record<string, any>,
  callId?: string,
): Promise<Record<string, unknown>> {
  const member = await deps.access.assertMember(
    claims.chatbotId,
    claims.userId,
  );
  if (!deps.analyze?.available)
    return { ok: false, refused: 'analyze_off', code: 'off' };
  const scope: CrossBotScope = deps.across
    ? await deps.across.scope(claims.userId, claims.chatbotId)
    : {
        org: null,
        bots: [
          {
            id: claims.chatbotId,
            name: '',
            home: true,
            usage:
              member.chatbot.createdBy != null &&
              Number(member.chatbot.createdBy) === Number(claims.userId),
            status: '',
          },
        ],
      };
  const picked = pickBots(scope, args.bots, true);
  if (!picked.bots.length)
    return {
      ok: false,
      refused: 'not_found',
      code: 'refused',
      not_found: picked.notFound,
    };
  const bots = picked.bots.map((b) => b.id);
  const org = await deps.analyze.orgOf(bots);
  if (!org) return { ok: false, refused: 'org_unknown', code: 'refused' };
  const names = Array.isArray(args.datasets)
    ? args.datasets.map(String).slice(0, 12)
    : undefined;
  const read = await deps.analyze.datasets(bots, {
    // Spend is the creator's to see (get_usage's rule), bot by bot.
    usageBots: picked.bots.filter((b) => b.usage).map((b) => b.id),
    names,
  });
  // Step 5: this person's spreadsheets for this bot, masked like the rest.
  const sheets = (
    (await deps.analyze.uploads?.(claims.chatbotId, claims.userId)) ?? []
  ).filter((d) => !names?.length || names.includes(d.name));
  const datasets = [...read, ...sheets];
  // AF3-M: the bots read, by the name the datasets' `bot` column uses, each with its Open link.
  const opens = deps.across
    ? {
        bots: picked.bots.map((b) => ({ bot: b.name, open: openLink(b.id) })),
        ...(picked.notFound ? { not_found: picked.notFound } : {}),
      }
    : {};
  const code = typeof args.code === 'string' ? args.code : '';
  if (!code.trim()) {
    // Step 5: a table for import_rows names its columns as a list's details.
    const lists = deps.lists
      ? await deps.lists.all(claims.chatbotId, claims.userId).catch(() => [])
      : [];
    return {
      ok: true,
      datasets: AnalyzeDatasetsService.infoOf(datasets),
      how: ANALYZE_HOW,
      ...opens,
      ...(lists.length
        ? {
            lists: lists.map((l) => ({
              name: l.name,
              details: l.fields
                .filter((f) => !f.archived_at)
                .map(
                  (f) =>
                    `${f.label} (${f.type}${f.required ? ', required' : ''})`,
                ),
            })),
            import_how: IMPORT_HOW,
          }
        : {}),
    };
  }
  const run = await deps.analyze.run({
    orgId: org,
    code,
    datasets,
    runId: callId,
  });
  const owner = claims.chatbotId;
  for (const c of run.result.charts)
    await deps.analyze.keepChart?.(
      owner,
      chartRef(run.receipt.run_id, c.name),
      c.svg,
    );
  // An output table may become an import card: its rows are kept with their real values (the
  // tokens put back by the org's own map), in Ally only, for this bot's thread only.
  for (const t of run.result.tables)
    await deps.analyze.keepTable?.(
      owner,
      chartRef(run.receipt.run_id, t.name),
      {
        columns: t.columns,
        rows: t.rows.map((r) =>
          r.map((cell) =>
            typeof cell === 'string' ? run.masker.unmaskText(cell) : cell,
          ),
        ),
      },
    );
  await keepReceipt(
    deps,
    claims,
    run,
    picked.bots.map((b) => b.name),
  );
  return { ...analyzeAnswer(run), ...opens };
}

/**
 * AF3-M: the run's receipt, kept with this bot's thread for the action log: what ran (the code,
 * which holds only tokens), over what (each dataset's rows and hash), what it gave, who asked.
 * A receipt that cannot be kept is logged; the answer still goes.
 */
async function keepReceipt(
  deps: CopilotCoreDeps,
  claims: CopilotRunClaims,
  run: AnalyzeRun,
  bots: string[],
) {
  if (!deps.sessions?.keepAnalysisReceipt) return;
  const r = run.receipt;
  try {
    const session = await deps.sessions.ensure(claims.chatbotId, claims.userId);
    await deps.sessions.keepAnalysisReceipt(session.id, {
      run_id: r.run_id,
      at: r.started_at,
      user_id: claims.userId,
      bots: bots.filter(Boolean),
      runtime: r.runtime,
      image: r.image,
      code: r.code.slice(0, 8_000),
      code_sha256: r.code_sha256,
      inputs: r.inputs.map((i) => ({
        name: i.name,
        rows: i.rows,
        sha256: i.sha256,
      })),
      outputs: r.outputs,
      ok: run.result.ok,
      error: r.error,
      ms: r.ms,
    });
  } catch (error) {
    new Logger('CopilotAnalyze').warn(
      `[COPILOT_ANALYZE] receipt not kept: ${String(error).slice(0, 160)}`,
    );
  }
}
