import { readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';
import { getMetadataArgsStorage } from 'typeorm';
import { QueryRunner } from 'typeorm';
import { CreateHandbookReaderSync1991130000000 } from 'src/database/migrations/1991130000000-CreateHandbookReaderSync';
import { HandbookReaderBookmark } from '../entity/handbook-reader-bookmark.entity';
import { HandbookReaderNote } from '../entity/handbook-reader-note.entity';
import { HandbookReaderProgress } from '../entity/handbook-reader-progress.entity';
import { HandbookReaderState } from '../entity/handbook-reader-state.entity';

/**
 * A signed-in reader's data is personal. The schema has to make "deleting a user erases it" true
 * without any code running: every table's `user_id` is a foreign key to `users` that cascades.
 * (The same is proved against a real Postgres by deleting a user; see the report.)
 */
describe('handbook reader-sync schema', () => {
  const statements: string[] = [];
  const runner = {
    query: async (sql: string) => {
      statements.push(sql.replace(/\s+/g, ' ').trim());
    },
  } as unknown as QueryRunner;

  beforeAll(async () => {
    await new CreateHandbookReaderSync1991130000000().up(runner);
  });

  const TABLES = [
    ['handbook_reader_state', HandbookReaderState],
    ['handbook_reader_progress', HandbookReaderProgress],
    ['handbook_reader_bookmarks', HandbookReaderBookmark],
    ['handbook_reader_notes', HandbookReaderNote],
  ] as const;

  const create = (table: string) =>
    statements.find((s) =>
      s.startsWith(`CREATE TABLE IF NOT EXISTS "${table}"`),
    )!;

  it.each(TABLES)(
    '%s has a user_id that cascades when the user is deleted',
    (table) => {
      const sql = create(table);
      expect(sql).toBeDefined();
      expect(sql).toMatch(/"user_id" integer NOT NULL/);
      expect(sql).toMatch(
        /FOREIGN KEY \("user_id"\) REFERENCES "users"\("id"\) ON DELETE CASCADE/,
      );
    },
  );

  it.each(TABLES)(
    '%s cascades from the book or chapter it belongs to',
    (table) => {
      const sql = create(table);
      if (
        table !== 'handbook_reader_progress' &&
        table !== 'handbook_reader_bookmarks'
      ) {
        expect(sql).toMatch(/REFERENCES "handbooks"\("id"\) ON DELETE CASCADE/);
      }
      if (table !== 'handbook_reader_state') {
        expect(sql).toMatch(
          /REFERENCES "handbook_nodes"\("id"\) ON DELETE CASCADE/,
        );
      }
    },
  );

  it('is idempotent: every statement is guarded', () => {
    for (const s of statements) {
      expect(s).toMatch(/IF NOT EXISTS/);
    }
  });

  it('keeps a note consistent: a highlight has no text, a note has some', () => {
    expect(create('handbook_reader_notes')).toMatch(
      /"kind" = 'highlight' AND "body" IS NULL\) OR \("kind" = 'note' AND "body" IS NOT NULL/,
    );
  });

  it('down() drops all four tables', async () => {
    const down: string[] = [];
    await new CreateHandbookReaderSync1991130000000().down({
      query: async (sql: string) => {
        down.push(sql);
      },
    } as unknown as QueryRunner);
    expect(down.join(' ')).toMatch(/handbook_reader_notes/);
    expect(down.join(' ')).toMatch(/handbook_reader_bookmarks/);
    expect(down.join(' ')).toMatch(/handbook_reader_progress/);
    expect(down.join(' ')).toMatch(/handbook_reader_state/);
  });

  describe('entities match the migration', () => {
    const columnsOf = (target: unknown): string[] =>
      getMetadataArgsStorage()
        .columns.filter((c) => c.target === target)
        .map((c) => String(c.options.name ?? c.propertyName));

    it.each(TABLES)(
      '%s: every entity column is in its CREATE TABLE',
      (table, entity) => {
        const sql = create(table);
        const missing = columnsOf(entity).filter(
          (c) => !sql.includes(`"${c}"`),
        );
        expect(missing).toEqual([]);
      },
    );

    it.each(TABLES)(
      '%s: the entity declares the user_id column',
      (_table, entity) => {
        expect(columnsOf(entity)).toContain('user_id');
      },
    );
  });

  describe('nothing but the reader routes reads these tables', () => {
    const SRC = join(__dirname, '..', '..');
    const walk = (dir: string): string[] =>
      readdirSync(dir).flatMap((name) => {
        const full = join(dir, name);
        if (statSync(full).isDirectory()) return walk(full);
        return full.endsWith('.ts') ? [full] : [];
      });
    const sources = walk(SRC).filter((f) => !/\.spec\.ts$/.test(f));
    const rel = (f: string) => f.slice(SRC.length + 1);

    it('only the reader store, its entities and the migration mention the tables', () => {
      const mentions = sources
        .filter((f) => /handbook_reader_/.test(readFileSync(f, 'utf8')))
        .map(rel)
        .sort();
      expect(mentions).toEqual([
        'database/migrations/1991130000000-CreateHandbookReaderSync.ts',
        'handbook/entity/handbook-reader-bookmark.entity.ts',
        'handbook/entity/handbook-reader-note.entity.ts',
        'handbook/entity/handbook-reader-progress.entity.ts',
        'handbook/entity/handbook-reader-state.entity.ts',
        'handbook/service/handbook-reader-store.service.ts',
      ]);
    });

    it('only the reader service uses the reader store, and only the reader controller uses the service', () => {
      const users = (needle: string) =>
        sources
          .filter((f) => readFileSync(f, 'utf8').includes(needle))
          .map(rel)
          .sort();
      expect(users('HandbookReaderStoreService')).toEqual([
        'handbook/handbook.module.ts',
        'handbook/service/handbook-reader-store.service.ts',
        'handbook/service/handbook-reader.service.ts',
      ]);
      expect(users('HandbookReaderService')).toEqual([
        'handbook/controller/handbook-reader.controller.ts',
        'handbook/handbook.module.ts',
        'handbook/service/handbook-reader.service.ts',
      ]);
    });

    it('the reader entities are used by nothing but the module (no admin query can reach them)', () => {
      for (const name of [
        'HandbookReaderNote',
        'HandbookReaderState',
        'HandbookReaderProgress',
        'HandbookReaderBookmark',
      ]) {
        const users = sources
          .filter((f) =>
            new RegExp(`\\b${name}\\b`).test(readFileSync(f, 'utf8')),
          )
          .map(rel)
          .sort();
        expect(users).toEqual([
          'handbook/entity/' +
            name.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase() +
            '.entity.ts',
          'handbook/handbook.module.ts',
        ]);
      }
    });
  });
});
