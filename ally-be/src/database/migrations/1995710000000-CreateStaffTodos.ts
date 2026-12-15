import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * To-do: the admin console's shared internal task list (`staff_todos`) and the
 * sub-tasks under each task (`staff_todo_subtasks`).
 *
 * Platform-wide, not tenant-scoped: it is the Ally team's own list, shared by
 * every admin holding the `staff_todo` toggle.
 *
 * - `owner_id` is the one person a task belongs to. `ON DELETE SET NULL`, so
 *   removing a user never deletes their tasks.
 * - `done_at` is stamped by the service when a task moves to `done` and cleared
 *   when it moves back; the check constraint keeps the two in step.
 * - `tags` is a lowercased text array (GIN-indexed) rather than a tags table:
 *   tags are free text, filtered on, and never renamed across tasks.
 * - Sub-tasks go with their task (`ON DELETE CASCADE`).
 * - No link column: a task's URL is its own address in the admin console
 *   (`/todo/<id>`), built from `id`.
 * - No toggle backfill: the key ships off and is granted person by person.
 */
export class CreateStaffTodos1995710000000 implements MigrationInterface {
  name = 'CreateStaffTodos1995710000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "staff_todos" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "title" character varying(300) NOT NULL,
        "status" character varying(20) NOT NULL DEFAULT 'todo',
        "owner_id" integer,
        "due_on" date,
        "done_at" TIMESTAMP WITH TIME ZONE,
        "tags" text[] NOT NULL DEFAULT '{}',
        "notes" text,
        "created_by" integer,
        "updated_by" integer,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_staff_todos" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_staff_todos_status"
          CHECK ("status" IN ('todo', 'in_progress', 'blocked', 'done')),
        CONSTRAINT "CHK_staff_todos_done_at"
          CHECK (("status" = 'done') = ("done_at" IS NOT NULL)),
        CONSTRAINT "FK_staff_todos_owner" FOREIGN KEY ("owner_id")
          REFERENCES "users"("id") ON DELETE SET NULL,
        CONSTRAINT "FK_staff_todos_created_by" FOREIGN KEY ("created_by")
          REFERENCES "users"("id") ON DELETE SET NULL
      )
    `);
    // The open list: not done, soonest due first.
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_staff_todos_status_due" ON "staff_todos" ("status", "due_on")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_staff_todos_owner" ON "staff_todos" ("owner_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_staff_todos_tags" ON "staff_todos" USING GIN ("tags")`,
    );

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "staff_todo_subtasks" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "todo_id" uuid NOT NULL,
        "title" character varying(300) NOT NULL,
        "done" boolean NOT NULL DEFAULT false,
        "position" integer NOT NULL DEFAULT 0,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_staff_todo_subtasks" PRIMARY KEY ("id"),
        CONSTRAINT "FK_staff_todo_subtasks_todo" FOREIGN KEY ("todo_id")
          REFERENCES "staff_todos"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "idx_staff_todo_subtasks_todo_position" ON "staff_todo_subtasks" ("todo_id", "position")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "staff_todo_subtasks"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "staff_todos"`);
  }
}
