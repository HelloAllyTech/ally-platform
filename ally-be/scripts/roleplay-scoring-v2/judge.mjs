#!/usr/bin/env node
/**
 * Roleplay scoring v2 (Roleplay Pilot phase 4): judge Scenario Report runs or learner sessions
 * with the v2 judge and print v1 beside v2. Local/dev tool; needs a current `npm run build`.
 *
 *   node scripts/roleplay-scoring-v2/judge.mjs --reports <id,id,...>
 *   node scripts/roleplay-scoring-v2/judge.mjs --report-pairs   # every scenario with a good and a poor run
 *   node scripts/roleplay-scoring-v2/judge.mjs --sessions <id,id,...>
 *   OUT=results.json to also write the rows.
 *
 * A run is "poor" when its helper prompt is the poor-learner one ("handles this badly").
 */
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const root = path.resolve(
  path.dirname(new URL(import.meta.url).pathname),
  '../..',
);
process.chdir(root);
require('dotenv').config();
const { NestFactory } = require('@nestjs/core');
const { AppModule } = require(path.join(root, 'dist/app.module'));
const { RoleplayScoreJudgeService } = require(
  path.join(root, 'dist/learn/service/roleplay-score-judge.service'),
);
const { DataSource } = require('typeorm');

const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(name);
  return i === -1 ? undefined : (args[i + 1] ?? '');
};

const app = await NestFactory.createApplicationContext(AppModule, {
  logger: ['error', 'warn'],
});
const judge = app.get(RoleplayScoreJudgeService);
const db = app.get(DataSource);

let subjects = [];
if (args.includes('--report-pairs')) {
  const rows = await db.query(`
    SELECT r."id", r."scenarioId",
      CASE WHEN r."config"->>'helperAgentPrompt' ILIKE '%handles this badly%' THEN 'poor' ELSE 'good' END AS "kind"
    FROM "scenario_reports" r
    WHERE r."status" = 'COMPLETED' AND r."deletedAt" IS NULL
      AND r."config"->>'helperAgentPrompt' IS NOT NULL
    ORDER BY r."scenarioId", r."createdAt" DESC`);
  const latest = new Map();
  for (const r of rows) {
    const key = `${r.scenarioId}:${r.kind}`;
    if (!latest.has(key)) latest.set(key, r);
  }
  const scenarios = new Set(
    [...latest.values()]
      .map((r) => r.scenarioId)
      .filter((id) => latest.has(`${id}:good`) && latest.has(`${id}:poor`)),
  );
  subjects = [...latest.values()]
    .filter((r) => scenarios.has(r.scenarioId))
    .map((r) => ({ type: 'report', id: r.id, kind: r.kind }));
} else if (flag('--reports')) {
  subjects = flag('--reports')
    .split(',')
    .map((id) => ({ type: 'report', id }));
} else if (flag('--sessions')) {
  subjects = flag('--sessions')
    .split(',')
    .map((id) => ({ type: 'session', id }));
} else {
  console.error('Pass --report-pairs, --reports <ids> or --sessions <ids>.');
  await app.close();
  process.exit(2);
}

const results = [];
for (const s of subjects) {
  const started = Date.now();
  try {
    const row =
      s.type === 'report'
        ? await judge.judgeReport(s.id)
        : await judge.judgeSession(s.id);
    results.push({
      ...s,
      seconds: Math.round((Date.now() - started) / 1000),
      row,
    });
    const bad = row.verdicts
      .filter((v) => v.category === 'SHOULD_NOT_DO' && v.verdict === 'yes')
      .map((v) => v.names.join(' / '));
    console.log(
      `${s.type} ${s.id.slice(0, 8)} scenario ${row.scenarioId} ${s.kind ?? ''}`.padEnd(
        42,
      ) +
        ` v1=${row.v1Score ?? '-'} v2=${row.score ?? '-'} (${row.percent ?? '-'}%) ${row.status}` +
        (bad.length ? ` | poor practice: ${bad.join('; ')}` : '') +
        (row.error ? ` | ${row.error}` : ''),
    );
  } catch (error) {
    console.log(`${s.type} ${s.id}: ${error.message}`);
    results.push({ ...s, error: error.message });
  }
}

if (args.includes('--report-pairs')) {
  const byScenario = new Map();
  for (const r of results.filter((r) => r.row)) {
    byScenario.set(r.row.scenarioId, {
      ...(byScenario.get(r.row.scenarioId) ?? {}),
      [r.kind]: r.row,
    });
  }
  let v1Separated = 0;
  let v2Separated = 0;
  for (const [, pair] of byScenario) {
    if (!pair.good || !pair.poor) continue;
    if ((pair.good.v1Score ?? 0) > (pair.poor.v1Score ?? 0)) v1Separated += 1;
    if ((pair.good.score ?? 0) > (pair.poor.score ?? 0)) v2Separated += 1;
  }
  console.log(
    `\nGood scored above poor: v1 ${v1Separated}/${byScenario.size}, v2 ${v2Separated}/${byScenario.size}`,
  );
}
if (process.env.OUT)
  writeFileSync(process.env.OUT, JSON.stringify(results, null, 2));
await app.close();
process.exit(0);
