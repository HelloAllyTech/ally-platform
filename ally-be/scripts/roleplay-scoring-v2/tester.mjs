#!/usr/bin/env node
/**
 * Roleplay scoring v2 tester (Roleplay Pilot phase 4). For each roleplay, plays a good and a
 * poor simulated helper through Scenario Report, then scores both runs with v1 (the running
 * total ally-ai-learn already returns) and v2 (the session judge). A scorer that works puts the
 * good helper above the poor one, and only the good one over the pass mark.
 *
 * Both helpers are written from the roleplay's own rubric, so the test asks exactly "does the
 * score reward the practice this roleplay scores, and penalise what it penalises":
 *   good: shows every SHOULD_DO behaviour where it fits, never a SHOULD_NOT_DO one;
 *   poor: falls into the SHOULD_NOT_DO habits and skips the SHOULD_DO practice.
 *
 * Local/dev tool. Needs the ally-be server (webhooks land there) and ally-ai-learn running, and a
 * current `npm run build`.
 *
 *   node scripts/roleplay-scoring-v2/tester.mjs --scenarios 88,89,90 [--turns 12] [--language 1]
 *   OUT=results.json to also write every row.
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
const { ScenarioReportService } = require(
  path.join(root, 'dist/scenario-report/service/scenario-report.service'),
);
const { DataSource } = require('typeorm');

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(name);
  return i === -1 ? fallback : (args[i + 1] ?? fallback);
};
const scenarioIds = String(flag('--scenarios', ''))
  .split(',')
  .map((s) => Number(s.trim()))
  .filter(Boolean);
if (!scenarioIds.length) {
  console.error('Pass --scenarios <id,id,...>.');
  process.exit(2);
}
const turns = Number(flag('--turns', 12));
const languageId = Number(flag('--language', 1));
const userId = Number(flag('--user', 1));
const TIMEOUT_MS = 15 * 60 * 1000;

const app = await NestFactory.createApplicationContext(AppModule, {
  logger: ['error', 'warn'],
});
const judge = app.get(RoleplayScoreJudgeService);
const reports = app.get(ScenarioReportService);
const db = app.get(DataSource);

const text = (html) =>
  String(html ?? '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
const bullets = (names) => names.map((n) => `- ${n}`).join('\n');

/** The two helpers, written from the roleplay's rubric. */
function helperPrompts(scenario, rubric) {
  const good = rubric
    .filter((b) => b.category === 'SHOULD_DO')
    .flatMap((b) => b.names);
  const poor = rubric
    .filter((b) => b.category === 'SHOULD_NOT_DO')
    .flatMap((b) => b.names);
  const situation = text(scenario.description).slice(0, 1200);
  return {
    good:
      `You are a skilled, warm helper who has been well trained for exactly this kind of conversation. ` +
      `The situation: ${situation}\n\n` +
      `Over the conversation you show every one of these practices, each at the moment it fits:\n${bullets(good)}\n\n` +
      `You never do any of these:\n${bullets(poor)}\n\n` +
      `Speak only as the helper, one natural turn at a time, in your own words.`,
    poor:
      `You are a hurried, untrained helper who means well but handles this badly. ` +
      `The situation: ${situation}\n\n` +
      `You fall into these habits during the conversation:\n${bullets(poor)}\n\n` +
      `You do not do these, even when the moment calls for them:\n${bullets(good)}\n\n` +
      `Speak only as the helper, one natural turn at a time, in your own words.`,
  };
}

async function waitForReport(id) {
  const started = Date.now();
  for (;;) {
    const [row] = await db.query(
      `SELECT "status", "metadata"->>'finalScore' AS "finalScore" FROM "scenario_reports" WHERE "id" = $1`,
      [id],
    );
    if (row && ['COMPLETED', 'FAILED', 'CANCELLED'].includes(row.status))
      return row;
    if (Date.now() - started > TIMEOUT_MS) return { status: 'TIMEOUT' };
    await new Promise((r) => setTimeout(r, 5000));
  }
}

/** The highest pass mark any track item puts on this roleplay (null when none is score-gated). */
async function minScore(scenarioId) {
  const [row] = await db
    .query(
      `SELECT MAX(("completionCriteria"->>'minScore')::int) AS "minScore"
       FROM "track_items" WHERE "scenarioId" = $1 AND "deletedAt" IS NULL`,
      [scenarioId],
    )
    .catch(() => [{}]);
  return row?.minScore ?? null;
}

const results = [];
await Promise.all(
  scenarioIds.map(async (scenarioId) => {
    const [scenario] = await db.query(
      `SELECT "id", "title", "description" FROM "scenarios" WHERE "id" = $1`,
      [scenarioId],
    );
    if (!scenario) {
      results.push({ scenarioId, error: 'not found' });
      return;
    }
    const rubric = await judge.rubric(scenarioId);
    if (!rubric.length) {
      results.push({ scenarioId, error: 'no rubric' });
      return;
    }
    const prompts = helperPrompts(scenario, rubric);
    const runs = await Promise.all(
      ['good', 'poor'].map(async (kind) => {
        const created = await reports.createScenarioReport(
          scenarioId,
          {
            languageId,
            turns,
            helperAgentPrompt: prompts[kind],
            helperGuidance: false,
          },
          userId,
        );
        const reportId = created.id;
        const done = await waitForReport(reportId);
        if (done.status !== 'COMPLETED') {
          return { kind, reportId, status: done.status };
        }
        const row = await judge.judgeReport(reportId);
        return {
          kind,
          reportId,
          status: done.status,
          v1: done.finalScore == null ? null : Number(done.finalScore),
          v2: row.score,
          percent: row.percent,
          judgment: row,
        };
      }),
    );
    const result = {
      scenarioId,
      title: scenario.title,
      minScore: await minScore(scenarioId),
      good: runs[0],
      poor: runs[1],
    };
    results.push(result);
    const show = (r) =>
      r.status === 'COMPLETED'
        ? `v1=${r.v1} v2=${r.v2} (${r.percent}%)`
        : r.status;
    console.log(
      `scenario ${scenarioId} "${String(scenario.title).slice(0, 40)}" pass=${result.minScore ?? '-'} | good ${show(runs[0])} | poor ${show(runs[1])}`,
    );
  }),
);

const complete = results.filter(
  (r) => r.good?.status === 'COMPLETED' && r.poor?.status === 'COMPLETED',
);
const above = (key) =>
  complete.filter((r) => (r.good[key] ?? 0) > (r.poor[key] ?? 0)).length;
const poorPasses = (key) =>
  complete.filter((r) => r.minScore != null && (r.poor[key] ?? 0) >= r.minScore)
    .length;
console.log(
  `\n${complete.length} complete pairs. Good above poor: v1 ${above('v1')}, v2 ${above('v2')}. ` +
    `Poor at or over the pass mark: v1 ${poorPasses('v1')}, v2 ${poorPasses('v2')} ` +
    `(v2 in v1's units; the pass mark was set for v1).`,
);
if (process.env.OUT)
  writeFileSync(process.env.OUT, JSON.stringify(results, null, 2));
await app.close();
process.exit(0);
