/**
 * LOCAL ONLY (G2, docs/product-hub/notes/G2-PM-AGENT-PORT-NOTES.md): boot ally-be, run the
 * TS PM Agent N times one after another, shadow each run on the LangGraph port in ally-ai, and
 * print the stored comparison of each pair.
 *
 * Refuses to run unless NODE_ENV is local/development/test and PM_AGENT_SHADOW_ENABLED=true.
 * It switches the PM Agent on in the LOCAL settings row for the duration (and, with
 * --queue-cap, raises the queue cap so later runs are not skipped as queue_full), then puts
 * both settings back. Each TS run spends real model money (OpenAI, the TS agent's own models)
 * and each shadow spends Gemini money, capped per run by the TS run's reservation (≤ $5).
 *
 *   PM_AGENT_SHADOW_ENABLED=true PORT=8011 AI_SERVICE_API_URL=http://localhost:3011 \
 *   TS_NODE_TRANSPILE_ONLY=1 NODE_OPTIONS=--max-old-space-size=8192 \
 *   npx ts-node -r tsconfig-paths/register src/database/scripts/pm-agent-shadow-local.ts --runs 3
 *
 * ally-ai must serve /api/v1/product-pm-agent/shadow-runs at AI_SERVICE_API_URL and reach this
 * process at PUBLIC_API_BASE_URL (default http://localhost:$PORT) for its gateway calls.
 */
import { ValidationPipe, VersioningType } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import * as express from 'express';
import { DataSource } from 'typeorm';
import { AppModule } from '../../app.module';
import { AppConfigService } from '../../config/config.service';
import { PmAgentRunService } from '../../pm-agent/service/pm-agent-run.service';
import { PmAgentShadowService } from '../../pm-agent/shadow/pm-agent-shadow.service';

const LOCAL_ENVS = ['local', 'development', 'test'];
const SHADOW_WAIT_MS = 25 * 60 * 1000;
const POLL_MS = 5000;

function arg(name: string, fallback: number): number {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? Number(process.argv[i + 1]) : fallback;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function main(): Promise<void> {
  if (!LOCAL_ENVS.includes(String(process.env.NODE_ENV))) {
    throw new Error(`Refusing to run with NODE_ENV=${process.env.NODE_ENV}`);
  }
  if (process.env.PM_AGENT_SHADOW_ENABLED !== 'true') {
    throw new Error('Set PM_AGENT_SHADOW_ENABLED=true');
  }
  const runs = arg('runs', 1);
  const queueCap = arg('queue-cap', 0);

  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: ['warn', 'error'],
  });
  app.use(express.json({ limit: '1mb' }));
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI });
  app.useGlobalPipes(new ValidationPipe({ transform: true }));
  const config = app.get(AppConfigService);
  await app.listen(config.port);
  console.log(`ally-be up on :${config.port}`);

  const db = app.get(DataSource);
  const runService = app.get(PmAgentRunService);
  const shadow = app.get(PmAgentShadowService);
  const [before] = await db.query(
    'SELECT id, enabled, "queueCap" FROM pm_agent_settings ORDER BY id LIMIT 1',
  );
  await db.query(
    'UPDATE pm_agent_settings SET enabled = true, "queueCap" = GREATEST("queueCap", $2) WHERE id = $1',
    [before.id, queueCap],
  );
  const results: unknown[] = [];
  try {
    for (let i = 0; i < runs; i++) {
      const started = await runService.runScheduled();
      console.log(`TS run ${i + 1}/${runs}:`, started);
      if (!started.started || !started.runId) break;
      const [ts] = await db.query(
        'SELECT status, "spentUsd", "stopReason" FROM pm_agent_runs WHERE id = $1',
        [started.runId],
      );
      console.log('  TS finished:', ts);
      const run = await shadow.nextRun();
      if (!run || run.id !== started.runId) {
        console.log('  no shadow: the TS run ran no lane or revision');
        continue;
      }
      const id =
        (await shadow.start(run)) ??
        (
          await db.query(
            'SELECT id FROM pm_agent_shadow_runs WHERE "tsRunId" = $1',
            [run.id],
          )
        )[0]?.id;
      const deadline = Date.now() + SHADOW_WAIT_MS;
      let row: any;
      while (Date.now() < deadline) {
        [row] = await db.query(
          `SELECT id, status, error, "tsSpentUsd", "shadowSpentUsd", comparison
             FROM pm_agent_shadow_runs WHERE id = $1`,
          [id],
        );
        if (row && row.status !== 'running') break;
        await sleep(POLL_MS);
      }
      console.log('  shadow:', JSON.stringify(row?.comparison?.counts ?? row));
      results.push(row);
    }
  } finally {
    await db.query(
      'UPDATE pm_agent_settings SET enabled = $2, "queueCap" = $3 WHERE id = $1',
      [before.id, before.enabled, before.queueCap],
    );
    console.log('settings restored:', before);
    await app.close();
  }
  console.log(JSON.stringify(results, null, 2));
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
