import { getMetadataArgsStorage } from 'typeorm';
import { ModelCallCostFractionalMicros1996520500000 } from 'src/database/migrations/1996520500000-ModelCallCostFractionalMicros';
import { ModelCall } from 'src/llm/entity/model-call.entity';
import { costMicrosText, ModelCallService } from '../model-call.service';

/**
 * FX21 TA-29 guard: an embedding of a short search costs a fraction of a micro-dollar. The call
 * log stored whole micros, so 29 `embedding_search` rows had tokens and $0.
 */
describe('FX21 TA-29: the call log keeps fractions of a micro', () => {
  const service = new ModelCallService({} as never);

  it('a short embedding search is priced above $0', () => {
    const row = service.toRow({
      job: 'embedding_search',
      kind: 'embedding',
      route: 'direct',
      ok: true,
      modelServed: 'text-embedding-3-small',
      inputTokens: 8,
      outputTokens: 0,
    });
    expect(row.costSource).toBe('price_table');
    // 8 tokens × $0.02 per million = $0.00000016 = 0.16 micros (was rounded to 0).
    expect(row.costMicros).toBe('0.16');
    expect(Number(row.costMicros)).toBeGreaterThan(0);
  });

  it('larger costs are priced as before, kept to a thousandth of a micro', () => {
    expect(costMicrosText(0.000123)).toBe('123');
    expect(costMicrosText(0.0012345678)).toBe('1234.568');
    expect(costMicrosText(1.5)).toBe('1500000');
    expect(costMicrosText(0)).toBe('0');
    expect(costMicrosText(-0)).toBe('0');
    const routed = service.toRow({
      job: 'whatsapp-agent-step',
      route: 'openrouter',
      ok: true,
      costUsd: 0.000123,
    });
    expect(routed).toMatchObject({
      costMicros: '123',
      costSource: 'openrouter',
    });
  });

  it('the column is numeric(20,3), as usage_events.costMicros', () => {
    const column = getMetadataArgsStorage().columns.find(
      (c) => c.target === ModelCall && c.propertyName === 'costMicros',
    );
    expect(column?.options).toMatchObject({
      name: 'cost_micros',
      type: 'numeric',
      precision: 20,
      scale: 3,
    });
  });

  it('the migration widens the column and takes back fractions the ledger kept; down rounds', async () => {
    const sql: string[] = [];
    const runner = { query: async (q: string) => void sql.push(q) } as never;
    const migration = new ModelCallCostFractionalMicros1996520500000();
    await migration.up(runner);
    expect(sql[0]).toMatch(
      /ALTER TABLE "model_calls" ALTER COLUMN "cost_micros" TYPE numeric\(20,3\)/,
    );
    expect(sql[1]).toMatch(/UPDATE "model_calls"/);
    expect(sql[1]).toMatch(/"cost_micros" = 0 AND e\."costMicros" > 0/);
    sql.length = 0;
    await migration.down(runner);
    expect(sql[0]).toMatch(/TYPE bigint USING round\("cost_micros"\)::bigint/);
  });
});
