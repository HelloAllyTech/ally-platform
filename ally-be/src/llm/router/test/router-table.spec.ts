import { readFileSync } from 'fs';
import { join } from 'path';
import { AI_TASK_REGISTRY } from 'src/llm/constants/ai-task-registry.constants';
import { LlmRuntime } from 'src/llm/constants/llm-model-registry.constants';
import { STRICT_BY_DEFAULT_PACKS } from '../privacy';
import {
  builderMayChoose,
  ROUTER_TABLE,
  routerJob,
} from '../router-table.constants';
import { routerTableForAllyAi } from '../router-table.export';

describe('MESH1 router table', () => {
  it('has one row per job, each an AI task registry row on the same runtime', () => {
    const ids = ROUTER_TABLE.map((job) => job.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const job of ROUTER_TABLE) {
      const row = AI_TASK_REGISTRY.find((entry) => entry.id === job.id);
      expect({ job: job.id, registered: !!row }).toEqual({
        job: job.id,
        registered: true,
      });
      expect(row?.runtime).toBe(
        job.runtime === 'ally-ai' ? LlmRuntime.ALLY_AI : LlmRuntime.ALLY_BE,
      );
    }
  });

  it('gives each ally-ai job a unique usage label, since ally-ai finds a job by it', () => {
    const labels = ROUTER_TABLE.filter((job) => job.runtime === 'ally-ai')
      .map((job) => job.task)
      .filter(Boolean);
    expect(new Set(labels).size).toBe(labels.length);
  });

  it('keeps every default model empty until Stop 2 approves one per job', () => {
    expect(ROUTER_TABLE.filter((job) => job.model !== null)).toEqual([]);
  });

  it('never lets the nightly judge grade crisis calls, and never lets a builder choose crisis or safety models', () => {
    for (const job of ROUTER_TABLE.filter((j) => j.crisis)) {
      expect(job.judgeSample).toBe(0);
      expect(builderMayChoose(job)).toBe(false);
    }
    for (const id of [
      'apply-safety-judge',
      'safety-rule-judge',
      'output-screen',
    ]) {
      expect(builderMayChoose(routerJob(id)!)).toBe(false);
    }
  });

  it('keeps embeddings and voice notes with their vendor in MESH1', () => {
    for (const job of ROUTER_TABLE.filter((j) => j.kind !== 'completion')) {
      expect(job.path).toBe('direct');
    }
  });

  it("ally-ai's copy is current (run `npm run router:table` after changing the table)", () => {
    const copy = JSON.parse(
      readFileSync(
        join(
          __dirname,
          '../../../../../ally-ai/app/core/llm/router_table.json',
        ),
        'utf8',
      ),
    );
    expect(copy).toEqual(routerTableForAllyAi());
  });

  it('uses the same Strict packs as the migration’s trigger', () => {
    const migration = readFileSync(
      join(
        __dirname,
        '../../../database/migrations/1995710000000-AddPrivacyLevelAndModelChoiceToChatbots.ts',
      ),
      'utf8',
    );
    const list = STRICT_BY_DEFAULT_PACKS.map((p) => `'${p}'`).join(', ');
    expect(migration).toContain(`pack IN (${list})`);
  });
});
