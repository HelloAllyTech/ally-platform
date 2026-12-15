import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * One person, one account per organisation (docs/multi-org-login.md).
 *
 * `users.email`, `username` and `phone` were unique across all of Ally, so an
 * email could only ever belong to one organisation. They become unique within
 * an organisation (`tenant_id`): the same email may hold an account in several
 * organisations, and sign-in asks which one when there is more than one.
 *
 * Index builds on `users` are small (one row per account); no CONCURRENTLY,
 * which cannot run inside the migration's transaction.
 */
export class UsersUniquePerOrganisation1995750000000 implements MigrationInterface {
  name = 'UsersUniquePerOrganisation1995750000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Drop whichever single-column unique constraint each column has, by
    // definition rather than by generated name.
    for (const column of ['email', 'username', 'phone']) {
      await queryRunner.query(`
        DO $$
        DECLARE c record;
        BEGIN
          FOR c IN
            SELECT con.conname
            FROM pg_constraint con
            JOIN pg_attribute att
              ON att.attrelid = con.conrelid AND att.attnum = con.conkey[1]
            WHERE con.conrelid = 'users'::regclass
              AND con.contype = 'u'
              AND array_length(con.conkey, 1) = 1
              AND att.attname = '${column}'
          LOOP
            EXECUTE format('ALTER TABLE "users" DROP CONSTRAINT %I', c.conname);
          END LOOP;
        END $$;
      `);
    }
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_users_tenant_email" ON "users" ("tenant_id", "email")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_users_tenant_username" ON "users" ("tenant_id", "username")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_users_tenant_phone" ON "users" ("tenant_id", "phone") WHERE "phone" IS NOT NULL`,
    );
    // Sign-in looks accounts up by email alone, then picks the organisation.
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_users_email" ON "users" ("email")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Going back is only possible while no email, username or phone is shared
    // between organisations; fail loudly rather than drop accounts.
    const [shared] = await queryRunner.query(`
      SELECT
        (SELECT count(*) FROM (SELECT email FROM users GROUP BY email HAVING count(*) > 1) e) AS emails,
        (SELECT count(*) FROM (SELECT username FROM users GROUP BY username HAVING count(*) > 1) u) AS usernames,
        (SELECT count(*) FROM (SELECT phone FROM users WHERE phone IS NOT NULL GROUP BY phone HAVING count(*) > 1) p) AS phones
    `);
    if (
      Number(shared.emails) + Number(shared.usernames) + Number(shared.phones) >
      0
    ) {
      throw new Error(
        'Cannot revert UsersUniquePerOrganisation: some emails, usernames or phones now belong to accounts in more than one organisation.',
      );
    }
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_users_email"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "UQ_users_tenant_phone"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "UQ_users_tenant_username"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "UQ_users_tenant_email"`);
    await queryRunner.query(
      `ALTER TABLE "users" ADD CONSTRAINT "UQ_97672ac88f789774dd47f7c8be3" UNIQUE ("email")`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ADD CONSTRAINT "UQ_fe0bb3f6520ee0469504521e710" UNIQUE ("username")`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ADD CONSTRAINT "UQ_a000cca60bcf04454e727699490" UNIQUE ("phone")`,
    );
  }
}
