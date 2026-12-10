import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Bot pages: the default visitor limits went up (30 → 60 messages an hour, 300 → 500 a day, and
 * 500 → 2,000 a day for the whole bot), because people were being told to wait. A page saves its
 * limits on its first save, so most pages store the old defaults. Each limit still exactly at its
 * old default moves to the new one; a limit an owner changed is left alone.
 *
 * Data only, on `chatbot_pages.settings.limits`. `down` moves values exactly at the new defaults
 * back to the old ones (an owner who chose the new number by hand is moved back too).
 */
const RAISES: [key: string, from: number, to: number][] = [
  ['messagesPerVisitorPerHour', 30, 60],
  ['messagesPerVisitorPerDay', 300, 500],
  ['dailyCapPerBot', 500, 2000],
];

export class RaiseBotPageDefaultLimits1994935000000 implements MigrationInterface {
  name = 'RaiseBotPageDefaultLimits1994935000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    for (const [key, from, to] of RAISES) {
      await this.move(queryRunner, key, from, to);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const [key, from, to] of RAISES) {
      await this.move(queryRunner, key, to, from);
    }
  }

  private async move(
    queryRunner: QueryRunner,
    key: string,
    from: number,
    to: number,
  ): Promise<void> {
    await queryRunner.query(
      `UPDATE "chatbot_pages"
          SET "settings" = jsonb_set("settings", ARRAY['limits', $1::text], to_jsonb($3::int))
        WHERE jsonb_typeof("settings"->'limits') = 'object'
          AND ("settings"->'limits'->>$1) ~ '^[0-9]+$'
          AND ("settings"->'limits'->>$1)::int = $2`,
      [key, from, to],
    );
  }
}
