import { DataSource } from 'typeorm';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
} from 'src/whatsapp/shared-store/test/shared-store.pg';
import { BUILDER_MODEL_ALLOWLIST } from '../openrouter-model';

/**
 * MESH3-FX C (M3-8): a model on the builders' list with no price shows no cost and records its
 * usage unpriced. Every allowlisted model must have a price in the billing catalogue (the one
 * source of prices) on a database migrated to head.
 */
describePg('every allowlisted model has a price (Postgres)', () => {
  let dataSource: DataSource;
  beforeAll(async () => {
    dataSource = await openTestDataSource();
  });
  afterAll(() => closeTestDataSource(dataSource));

  it('finds a price row for each model builders may choose', async () => {
    const unpriced: string[] = [];
    for (const id of BUILDER_MODEL_ALLOWLIST) {
      const [vendor, model] = id.split('/');
      const provider = vendor === 'google' ? 'gemini' : vendor;
      const rows: unknown[] = await dataSource.query(
        `SELECT 1 FROM billing_models m JOIN billing_model_prices p ON p."modelId" = m.id
          WHERE m.provider = $1 AND m.model = $2 AND p."inputPer1MMicros" IS NOT NULL LIMIT 1`,
        [provider, model],
      );
      if (!rows.length) unpriced.push(id);
    }
    expect(unpriced).toEqual([]);
  });
});
