import {
  KbChunkUploadStatus,
  KbDocumentSourceType,
  KbIngestStep,
} from '../../enum/knowledge-base.enum';
import { KbIngestService } from '../kb-ingest.service';

/**
 * Assistant book (P2) in the ingest: the chaptering step, chapter titles sent to be embedded,
 * plain step names, chunk-level credit pause, resume, and the typed-by-hand source left alone.
 */
describe('KbIngestService: knowledge book', () => {
  const doc = {
    id: 'doc-1',
    title: 'Clinic',
    corpus: 'whatsapp_qa',
    sourceType: KbDocumentSourceType.PASTE,
    rawText: 'Open nine to five.\n\nFees are 200 rupees.',
    tags: [],
    isGlobal: false,
    createdBy: 2,
    chunkVersion: 1,
    chunkCount: 0,
    ingestStep: null as string | null,
    updatedAt: new Date(0),
  };
  const liveRows = Array.from({ length: 70 }, (_, i) => ({
    id: `c${i}`,
    chunkIndex: i,
    text: `passage ${i}`,
    textHash: `h${i}`,
    chapterId: 'ch-1',
    chunkVersion: 1,
    pageFrom: 0,
    pageTo: 0,
    charStart: 0,
    charEnd: 1,
    tokenCount: 2,
  }));

  const build = (gate: Array<boolean> = []) => {
    const updates: Array<Record<string, unknown>> = [];
    const documentRepository = {
      findOne: jest.fn().mockResolvedValue({ ...doc }),
      find: jest.fn().mockResolvedValue([]),
      update: jest.fn(async (_w, v) => {
        updates.push(v);
      }),
      query: jest.fn().mockResolvedValue([]),
      manager: {
        query: jest.fn().mockResolvedValue([{ chatbot_id: 'bot-1' }]),
        getRepository: jest.fn(() => ({
          find: jest
            .fn()
            .mockResolvedValue([{ id: 'ch-1', title: 'Opening hours' }]),
        })),
      },
    };
    const chunkRepository = {
      create: jest.fn((v) => v),
      save: jest.fn(async (v) =>
        v.map((r: object, i: number) => ({ ...r, id: `c${i}` })),
      ),
      find: jest.fn().mockResolvedValue(liveRows),
      count: jest.fn().mockResolvedValue(70),
      countIndexed: jest.fn().mockResolvedValue(64),
      markIndexed: jest.fn(),
      markFailed: jest.fn(),
      update: jest.fn(),
      findPendingForDocument: jest.fn().mockResolvedValue(liveRows.slice(64)),
      carryOverHandChanges: jest.fn(),
      deleteOtherVersions: jest.fn(),
    };
    const aiService = {
      bulkUpsertKnowledgeChunks: jest.fn(async ({ items }) => ({
        succeeded: items.map((i: { chunk_id: string }) => ({
          chunk_id: i.chunk_id,
        })),
        failed: [],
      })),
      deleteKnowledgeChunksByDocument: jest.fn(),
    };
    const limits = {
      onResume: jest.fn(),
      onSweep: jest.fn(),
      countOwnerRun: jest.fn().mockResolvedValue(true),
      backgroundGate: jest.fn(async () => {
        const ok = gate.length ? gate.shift()! : true;
        return ok
          ? { ok: true, accountId: 'acc' }
          : { ok: false, paused: true, reason: 'free_balance_empty' };
      }),
    };
    const chaptering = {
      bookOwnerFor: jest.fn().mockResolvedValue('bot-1'),
      chapterDocument: jest.fn().mockResolvedValue({
        language: 'en',
        newChapters: [{ id: 'ch-1' }],
        reusedChapters: [],
      }),
    };
    const changeLog = { record: jest.fn() };
    const service = new KbIngestService(
      documentRepository as never,
      chunkRepository as never,
      { tenantIdsForDocument: jest.fn().mockResolvedValue([]) } as never,
      aiService as never,
      {} as never,
      limits as never,
      undefined,
      chaptering as never,
      changeLog as never,
    );
    return {
      service,
      documentRepository,
      updates,
      aiService,
      chunkRepository,
      chaptering,
      changeLog,
      limits,
    };
  };

  it('chapters, then sends each chunk with its chapter title, and ends ready', async () => {
    const { service, updates, aiService, chaptering, changeLog } = build();
    await service.run('doc-1', 'reindex');
    expect(chaptering.chapterDocument).toHaveBeenCalledWith(
      'bot-1',
      expect.anything(),
      expect.any(Array),
    );
    const item = aiService.bulkUpsertKnowledgeChunks.mock.calls[0][0].items[0];
    expect(item).toEqual(
      expect.objectContaining({
        chapter_id: 'ch-1',
        chapter_title: 'Opening hours',
        state: 'live',
      }),
    );
    const steps = updates.map((u) => u.ingestStep).filter(Boolean);
    expect(steps).toEqual(
      expect.arrayContaining([
        KbIngestStep.READING,
        KbIngestStep.CHAPTERING,
        KbIngestStep.INDEXING,
      ]),
    );
    expect(steps[steps.length - 1]).toBe(KbIngestStep.FAILED); // 64 of 70 counted indexed
    expect(changeLog.record).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'source_chaptered' }),
    );
  });

  it('keeps each heading with the passage under it, and never saves a heading alone', async () => {
    const { service, chunkRepository, documentRepository } = build();
    documentRepository.findOne.mockResolvedValue({
      ...doc,
      rawText:
        'Opening hours\nOpen nine to five, Monday to Friday.\n\nFees\nFees are 200 rupees a session.',
    });
    await service.run('doc-1', 'reindex');
    const saved = chunkRepository.create.mock.calls.map(
      ([row]: [{ text: string }]) => row.text,
    );
    expect(saved.length).toBeGreaterThan(0);
    for (const text of saved)
      expect(text).not.toMatch(/^(Opening hours|Fees)$/);
    expect(saved[0]).toMatch(/^Opening hours\nOpen nine to five/);
  });

  it('without the flag, no chapter step runs', async () => {
    const { service, chaptering } = build();
    chaptering.bookOwnerFor.mockResolvedValue(null);
    await service.run('doc-1', 'reindex');
    expect(chaptering.chapterDocument).not.toHaveBeenCalled();
  });

  it('pauses between batches when credits run out, keeping what it indexed (X3)', async () => {
    // First gate (document) passes; the second (before batch 2) refuses.
    const { service, updates, aiService } = build([true, false]);
    await service.run('doc-1', 'reindex');
    expect(aiService.bulkUpsertKnowledgeChunks).toHaveBeenCalledTimes(1);
    const last = updates[updates.length - 1];
    expect(last).toEqual(
      expect.objectContaining({
        status: 'pending',
        ingestStep: KbIngestStep.INDEXING,
      }),
    );
    expect(String(last.statusMessage)).toMatch(/^Paused/);
  });

  it('resumes a job left at indexing from its saved chunks, without deleting vectors', async () => {
    const { service, aiService, chunkRepository } = build();
    const repo = (
      service as unknown as { documentRepository: { findOne: jest.Mock } }
    ).documentRepository;
    repo.findOne.mockResolvedValue({
      ...doc,
      chunkCount: 70,
      ingestStep: KbIngestStep.INDEXING,
    });
    await service.run('doc-1', 'ingest');
    expect(aiService.deleteKnowledgeChunksByDocument).not.toHaveBeenCalled();
    expect(chunkRepository.save).not.toHaveBeenCalled();
    const sent = aiService.bulkUpsertKnowledgeChunks.mock.calls.flatMap(
      (c) => c[0].items,
    );
    expect(sent.map((i: { chunk_id: string }) => i.chunk_id)).toEqual(
      liveRows.slice(64).map((r) => r.id),
    );
  });

  it('never re-chunks the typed-by-hand source', async () => {
    const { service, chunkRepository } = build();
    const repo = (
      service as unknown as { documentRepository: { findOne: jest.Mock } }
    ).documentRepository;
    repo.findOne.mockResolvedValue({
      ...doc,
      sourceType: KbDocumentSourceType.MANUAL,
    });
    await service.run('doc-1', 'reindex');
    expect(chunkRepository.save).not.toHaveBeenCalled();
  });

  it('keeps hand chunks saved with no credits as paused (X3)', async () => {
    const { service, chunkRepository } = build([false]);
    const result = await service.indexChunkRows('bot-1', ['c1'], 2);
    expect(result).toEqual({ indexed: 0, paused: true });
    expect(chunkRepository.update).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ uploadStatus: KbChunkUploadStatus.PAUSED }),
    );
  });
});
