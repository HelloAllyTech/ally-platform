import 'reflect-metadata';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { StrategyDocumentVersion } from '../entity/strategy-document-version.entity';
import { StrategyEdit } from '../entity/strategy-edit.entity';
import { StrategyElement } from '../entity/strategy-element.entity';
import { StrategySection } from '../entity/strategy-section.entity';
import { StrategyElementStatus } from '../enum/strategy-agent.enum';
import { StrategyDocumentService } from '../service/strategy-document.service';
import { StrategyEditService } from '../service/strategy-edit.service';
import { StrategyModelService } from '../service/strategy-model.service';

/**
 * 12-30, against real Postgres: the owner takes a statement out of the strategy and puts it back.
 * Rows it writes are deleted afterwards. Runs only when `PRODUCT_HUB_TEST_DB` names a database
 * migrated to the latest migration.
 */
const URL = process.env.PRODUCT_HUB_TEST_DB;
const describePg = URL ? describe : describe.skip;

describePg('removing a strategy statement, in Postgres (12-30)', () => {
  let ds: DataSource;
  let edits: StrategyEditService;
  let model: StrategyModelService;
  let element: StrategyElement;
  const versions: number[] = [];

  beforeAll(async () => {
    ds = new DataSource({
      type: 'postgres',
      url: URL,
      entities: [
        StrategyDocumentVersion,
        StrategyEdit,
        StrategyElement,
        StrategySection,
      ],
    });
    await ds.initialize();
    model = new StrategyModelService(
      ds.getRepository(StrategySection),
      ds.getRepository(StrategyElement),
    );
    edits = new StrategyEditService(
      ds.getRepository(StrategyEdit),
      model,
      new StrategyDocumentService(ds.getRepository(StrategyDocumentVersion), {
        emit: () => undefined,
      } as never),
      { get: async () => ({ recheckDays: 30 }) } as never,
    );
    const [sectionKey] = await model.activeSectionKeys();
    element = await ds.getRepository(StrategyElement).save({
      sectionKey,
      statement: 'A made-up statement to take out.',
      status: StrategyElementStatus.DECIDED,
      confidence: '0.90',
      sources: { answerIds: [], editIds: [], evidenceIds: [] },
      position: 0,
    });
  }, 60_000);

  afterAll(async () => {
    await ds.getRepository(StrategyEdit).delete({ elementId: element.id });
    await ds.getRepository(StrategyElement).delete({ id: element.id });
    for (const version of versions)
      await ds.getRepository(StrategyDocumentVersion).delete({ version });
    await ds.destroy();
  });

  const inDocument = async () =>
    (await model.snapshot()).sections
      .flatMap((s) => s.elements)
      .some((e) => e.id === element.id);

  it('leaves the document at once, is kept, and comes back as it was', async () => {
    const out = await edits.remove(element.id, 1);
    versions.push(out.version);
    expect(await inDocument()).toBe(false);
    expect(await edits.removed()).toContainEqual(
      expect.objectContaining({
        id: element.id,
        statement: element.statement,
        status: 'decided',
      }),
    );
    // The agent reads what the owner took out, so it doesn't write it again.
    expect((await edits.recentEdits(1))[0]).toMatchObject({
      kind: 'remove',
      body: element.statement,
    });
    await expect(edits.remove(element.id, 1)).rejects.toBeInstanceOf(
      NotFoundException,
    );

    const back = await edits.restore(element.id, 1);
    versions.push(back.version);
    expect(back.version).toBeGreaterThan(out.version);
    expect(await inDocument()).toBe(true);
    expect((await edits.removed()).some((x) => x.id === element.id)).toBe(
      false,
    );
    await expect(edits.restore(element.id, 1)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });
});
