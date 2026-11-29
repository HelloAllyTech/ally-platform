import { ConflictException } from '@nestjs/common';
import { KbBookService } from '../kb-book.service';
import { REGROUP_COPY } from '../kb-book-regroup.service';

/**
 * The P9 reorganise lock on every write of the book service: the book's own routes had it through
 * the controller guard, and P8's copilot (its tools, a confirmed card, an Undo from the History)
 * reaches the book service directly, so the service checks it too.
 */
describe('KbBookService writes while a reorganise is in flight', () => {
  const build = (locked: boolean) => {
    const dataSource = {
      query: jest.fn(async () => [{ knowledge_book: true, created_by: 1 }]),
      transaction: jest.fn(),
    };
    const regroup = {
      assertUnlocked: jest.fn(async () => {
        if (locked) {
          throw new ConflictException({
            errorCode: 'book_regrouping',
            message: REGROUP_COPY.locked,
          });
        }
      }),
    };
    const changeLog = { operation: jest.fn(async () => []) };
    const service = new KbBookService(
      dataSource as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      changeLog as never,
      undefined,
      regroup as never,
    );
    return { service, dataSource, regroup };
  };

  const writes: Array<[string, (s: KbBookService) => Promise<unknown>]> = [
    ['addChunk', (s) => s.addChunk('bot', 5, { text: 'Parking is free.' })],
    ['editChunk', (s) => s.editChunk('bot', 5, 'c1', { text: 'New words' })],
    ['deleteChunk', (s) => s.deleteChunk('bot', 5, 'c1')],
    ['moveChunk', (s) => s.moveChunk('bot', 5, 'c1', 'ch-1')],
    ['undoOperation', (s) => s.undoOperation('bot', 5, 'op-1')],
    ['resync', (s) => s.resync('bot', 5, 'doc-1')],
    ['archive', (s) => s.archive('bot', 5, 'doc-1')],
    ['remove', (s) => s.remove('bot', 5, 'doc-1')],
  ];

  it.each(writes)(
    '%s refuses with the plain reason and touches nothing',
    async (_name, write) => {
      const t = build(true);
      await expect(write(t.service)).rejects.toMatchObject({
        response: {
          errorCode: 'book_regrouping',
          message: REGROUP_COPY.locked,
        },
      });
      expect(t.regroup.assertUnlocked).toHaveBeenCalledWith('bot');
      expect(t.dataSource.transaction).not.toHaveBeenCalled();
    },
  );

  it('asks the lock only after the book itself is on', async () => {
    const t = build(true);
    t.dataSource.query.mockResolvedValueOnce([
      { knowledge_book: false, created_by: 1 },
    ]);
    await expect(
      t.service.addChunk('bot', 5, { text: 'x' }),
    ).rejects.toMatchObject({ status: 404 });
    expect(t.regroup.assertUnlocked).not.toHaveBeenCalled();
  });

  it('is open when nothing is being reorganised, or without the regroup service', async () => {
    await expect(build(false).service.assertUnlocked('bot')).resolves.toBe(
      undefined,
    );
    const bare = new KbBookService(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
    await expect(bare.assertUnlocked('bot')).resolves.toBe(undefined);
  });
});
