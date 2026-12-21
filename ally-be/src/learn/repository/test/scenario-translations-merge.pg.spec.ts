import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { ScenarioTranslations } from '../../entity/scenario-translation.entity';
import { ScenarioTranslationsRepository } from '../scenario-translations.repository';

/**
 * mergeScenarioTranslations against real Postgres: the ON CONFLICT on the unique
 * (scenarioId, languageId) index and the jsonb merge are what a mocked repository cannot check.
 * Publishing a roleplay with a new language writes that language's opening lines while the
 * background translation of its title and description runs; the translation used to fail on the
 * row the save had just created. Runs when CHATBOT_STORE_TEST_DB names a migrated database (as
 * in CI's Postgres job); rows it writes use a scenario id no real roleplay has, and are deleted.
 */
const URL = process.env.CHATBOT_STORE_TEST_DB;
const describePg = URL ? describe : describe.skip;

const SCENARIO = -424242;

describePg(
  'ScenarioTranslationsRepository.mergeScenarioTranslations, in Postgres',
  () => {
    let ds: DataSource;
    let repo: ScenarioTranslationsRepository;

    const row = async (languageId: number) =>
      (
        await ds.query(
          `SELECT "metadata" FROM "scenario_translations" WHERE "scenarioId" = $1 AND "languageId" = $2`,
          [SCENARIO, languageId],
        )
      )[0]?.metadata;

    beforeAll(async () => {
      ds = new DataSource({
        type: 'postgres',
        url: URL,
        entities: [ScenarioTranslations],
        synchronize: false,
      });
      await ds.initialize();
      repo = new ScenarioTranslationsRepository(ds);
    }, 60_000);

    afterEach(async () => {
      await ds.query(
        `DELETE FROM "scenario_translations" WHERE "scenarioId" = $1`,
        [SCENARIO],
      );
    });

    afterAll(async () => {
      await ds?.destroy();
    });

    it('creates the row when the language has none', async () => {
      await repo.mergeScenarioTranslations([
        {
          scenarioId: SCENARIO,
          languageId: 3,
          metadata: { title: 'T-bn' } as any,
        },
      ]);
      expect(await row(3)).toEqual({ title: 'T-bn' });
    });

    it('merges into a row a save created meanwhile, keeping its opening lines and reminders', async () => {
      // The save's row, written after the translation job had read that there was none.
      await repo.createScenarioTranslations([
        {
          scenarioId: SCENARIO,
          languageId: 3,
          metadata: {
            openingStatements: ['line-bn'],
            reminders: ['r-bn'],
            title: 'old',
          } as any,
        },
      ]);

      await repo.mergeScenarioTranslations([
        {
          scenarioId: SCENARIO,
          languageId: 3,
          metadata: { title: 'T-bn', description: 'D-bn' } as any,
        },
      ]);

      expect(await row(3)).toEqual({
        openingStatements: ['line-bn'],
        reminders: ['r-bn'],
        title: 'T-bn',
        description: 'D-bn',
      });
      const [{ count }] = await ds.query(
        `SELECT count(*)::int AS count FROM "scenario_translations" WHERE "scenarioId" = $1`,
        [SCENARIO],
      );
      expect(count).toBe(1);
    });
  },
);
