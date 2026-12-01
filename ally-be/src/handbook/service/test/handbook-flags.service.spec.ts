import { HttpException } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { HandbookFlagsService } from '../handbook-flags.service';

const flagRow = (over: Record<string, unknown> = {}) => ({
  id: 'f1',
  node_id: 'n1',
  title: 'How models learn',
  revision: 3,
  kind: 'wrong',
  text: null,
  status: 'new',
  created_at: new Date('2026-11-30T10:00:00Z'),
  ...over,
});

describe('HandbookFlagsService', () => {
  const update = jest.fn();
  const query = jest.fn();
  let svc: HandbookFlagsService;

  const bookExists = () =>
    query.mockImplementationOnce(async () => [{ id: 'book-1' }]);
  const code = async (p: Promise<unknown>) => {
    try {
      await p;
      return 200;
    } catch (e) {
      return (e as HttpException).getStatus();
    }
  };

  beforeEach(() => {
    jest.resetAllMocks();
    svc = new HandbookFlagsService({
      query,
      getRepository: () => ({ update }),
    } as unknown as DataSource);
  });

  it('shapes a flag as the contract says, text may be null', async () => {
    bookExists();
    query.mockResolvedValueOnce([
      flagRow(),
      flagRow({ id: 'f2', text: 'Typo in para 2', kind: 'other' }),
    ]);
    const { flags } = await svc.list('ai');
    expect(flags[0]).toEqual({
      id: 'f1',
      nodeId: 'n1',
      chapterTitle: 'How models learn',
      revision: 3,
      kind: 'wrong',
      text: null,
      status: 'new',
      at: '2026-11-30T10:00:00.000Z',
    });
    expect(flags[1].text).toBe('Typo in para 2');
  });

  it('passes a valid status through as a bound parameter, newest first', async () => {
    bookExists();
    query.mockResolvedValueOnce([]);
    await svc.list('ai', 'seen');
    const [sql, params] = query.mock.calls[1] as [string, unknown[]];
    expect(sql).toMatch(/ORDER BY f\.created_at DESC/);
    expect(params).toEqual(['book-1', 'seen']);
  });

  it('no status means every flag', async () => {
    bookExists();
    query.mockResolvedValueOnce([]);
    await svc.list('ai');
    expect((query.mock.calls[1] as [string, unknown[]])[1]).toEqual([
      'book-1',
      null,
    ]);
  });

  it('rejects an unknown status with 400 and an unknown book with 404', async () => {
    bookExists();
    expect(await code(svc.list('ai', 'bogus'))).toBe(400);
    query.mockResolvedValueOnce([]);
    expect(await code(svc.list('nope'))).toBe(404);
  });

  it('patches a flag in this book and returns the new view', async () => {
    bookExists();
    update.mockResolvedValue({ affected: 1 });
    query.mockResolvedValueOnce([flagRow({ status: 'resolved' })]);
    const flag = await svc.setStatus('ai', 'f1', 'resolved');
    expect(update).toHaveBeenCalledWith(
      { id: 'f1', handbookId: 'book-1' },
      { status: 'resolved' },
    );
    expect(flag.status).toBe('resolved');
  });

  it('a flag from another book (or none) is a 404', async () => {
    bookExists();
    update.mockResolvedValue({ affected: 0 });
    expect(await code(svc.setStatus('ai', 'f9', 'seen'))).toBe(404);
  });
});
