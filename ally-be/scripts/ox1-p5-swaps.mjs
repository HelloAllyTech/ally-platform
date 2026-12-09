#!/usr/bin/env node
/**
 * OX1 P5 swap evals: runs each message in docs/agents-v2/evals/ox1-copilot/p5-swaps.json through
 * the real matcher (certain, the facts check, then the model check for borderline ones) and
 * records what the model said for the borderline ones. CI replays the recording (no live calls):
 * src/assistant-copilot/evals/ox1-p5-swaps.spec.ts.
 *
 *   npm run build && node scripts/ox1-p5-swaps.mjs [--out path]
 *
 * Boots the app's modules without HTTP, with this checkout's .env. Reads only; writes nothing.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const dir = path.join(root, 'docs/agents-v2/evals/ox1-copilot');
const args = process.argv.slice(2);
const outIndex = args.indexOf('--out');
const out =
  outIndex >= 0 ? args[outIndex + 1] : path.join(dir, 'p5-recorded.json');

process.chdir(path.resolve(here, '..'));
const { NestFactory } = require('@nestjs/core');
const { AppModule } = require('../dist/app.module');
const {
  ChatbotExactAnswersService,
} = require('../dist/chatbot/exact-answers/chatbot-exact-answers.service');
const {
  matchStep,
  parseExactAnswers,
} = require('../dist/chatbot/exact-answers/exact-answer');

const spec = JSON.parse(
  fs.readFileSync(path.join(dir, 'p5-swaps.json'), 'utf8'),
);
const items = parseExactAnswers(spec.items);
const app = await NestFactory.createApplicationContext(AppModule, {
  logger: ['error'],
});
const service = app.get(ChatbotExactAnswersService);
const borderline = {};
for (const message of spec.messages) {
  const step = matchStep(message.text, items);
  if (step.kind !== 'borderline') {
    console.log(`${step.kind.padEnd(10)} ${message.text}`);
    continue;
  }
  const found = await service.match(message.text, items, {
    chatbotId: 'ox1-p5-eval',
  });
  borderline[message.text] = { item: step.item.id, modelSaid: Boolean(found) };
  console.log(
    `borderline ${message.text} → ${step.item.id}: ${found ? 'yes' : 'no'}`,
  );
}
fs.writeFileSync(
  out,
  `${JSON.stringify({ recordedAt: new Date().toISOString(), borderline }, null, 2)}\n`,
);
console.log(
  `Recorded ${Object.keys(borderline).length} model checks to ${path.relative(root, out)}.`,
);
await app.close();
process.exit(0);
