import { DataSource } from 'typeorm';
import {
  closeTestDataSource,
  describePg,
  openTestDataSource,
} from '../../../whatsapp/shared-store/test/shared-store.pg';
import { placeholderOrders } from '../structure-placeholder-orders.util';

/**
 * Moving a component to another section (OPP-0697) on real Postgres: the unique
 * (trackSectionId, order) index is checked per statement, so the placeholder orders written
 * before the real ones must not clash while a moved item still sits in its old section.
 */
describePg(
  'Structure save placeholders with an item moved across sections (Postgres)',
  () => {
    let dataSource: DataSource;
    const trackId = '6d1f8d1e-0000-4000-8000-0000000697a0';
    const sectionA = '6d1f8d1e-0000-4000-8000-0000000697a1';
    const sectionB = '6d1f8d1e-0000-4000-8000-0000000697a2';
    const x = '6d1f8d1e-0000-4000-8000-0000000697b1';
    const y = '6d1f8d1e-0000-4000-8000-0000000697b2';
    const z = '6d1f8d1e-0000-4000-8000-0000000697b3';

    const cleanup = async () => {
      await dataSource.query(`DELETE FROM track_items WHERE "trackId" = $1`, [
        trackId,
      ]);
      await dataSource.query(
        `DELETE FROM track_sections WHERE "trackId" = $1`,
        [trackId],
      );
    };

    // Section A holds x, y; section B holds z.
    const seed = async () => {
      await cleanup();
      for (const [id, order] of [
        [sectionA, 1],
        [sectionB, 2],
      ] as const) {
        await dataSource.query(
          `INSERT INTO track_sections (id, "trackId", title, "order") VALUES ($1, $2, 'Section', $3)`,
          [id, trackId, order],
        );
      }
      for (const [id, sectionId, order] of [
        [x, sectionA, 1],
        [y, sectionA, 2],
        [z, sectionB, 1],
      ] as const) {
        await dataSource.query(
          `INSERT INTO track_items (id, "trackId", "trackSectionId", type, "order", title)
         VALUES ($1, $2, $3, 'QUIZ', $4, 'Item')`,
          [id, trackId, sectionId, order],
        );
      }
    };

    // The trainer moved y to the top of section B.
    const incoming = [
      { id: sectionA, items: [{ id: x }] },
      { id: sectionB, items: [{ id: y }, { id: z }] },
    ];

    const setOrder = (id: string, order: number) =>
      dataSource.query(`UPDATE track_items SET "order" = $2 WHERE id = $1`, [
        id,
        order,
      ]);

    beforeAll(async () => {
      dataSource = await openTestDataSource();
    });

    afterAll(async () => {
      await cleanup();
      await closeTestDataSource(dataSource);
    });

    it('numbering placeholders per section clashes (the old behaviour)', async () => {
      await seed();
      await setOrder(x, -1);
      // y is still in section A, where x already holds -1.
      await expect(setOrder(y, -1)).rejects.toThrow(/duplicate key/);
    });

    it('course-wide placeholders let the item move and land in order', async () => {
      await seed();
      const { items } = placeholderOrders(incoming);
      for (const item of items) await setOrder(item.id, item.order);

      for (const section of incoming) {
        for (const [index, item] of section.items.entries()) {
          await dataSource.query(
            `UPDATE track_items SET "trackSectionId" = $2, "order" = $3 WHERE id = $1`,
            [item.id, section.id, index + 1],
          );
        }
      }

      const rows: Array<{ id: string; trackSectionId: string; order: number }> =
        await dataSource.query(
          `SELECT id, "trackSectionId", "order" FROM track_items WHERE "trackId" = $1 ORDER BY "trackSectionId", "order"`,
          [trackId],
        );
      expect(rows).toEqual([
        { id: x, trackSectionId: sectionA, order: 1 },
        { id: y, trackSectionId: sectionB, order: 1 },
        { id: z, trackSectionId: sectionB, order: 2 },
      ]);
    });
  },
);
