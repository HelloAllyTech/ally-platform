import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * UX3 Part 2: the new onboarding's place and timings, on the draft (`OnboardingState`). Nullable:
 * drafts set up before it, and the home's working copies, have none.
 */
export class BotDraftOnboarding1992200000000 implements MigrationInterface {
  name = 'BotDraftOnboarding1992200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE bot_drafts ADD COLUMN IF NOT EXISTS onboarding jsonb`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE bot_drafts DROP COLUMN IF EXISTS onboarding`,
    );
  }
}
