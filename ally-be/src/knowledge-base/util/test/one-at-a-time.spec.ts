import { OneAtATime } from '../one-at-a-time';

const later = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('OneAtATime', () => {
  it('never overlaps two jobs for the same key, and keeps their order', async () => {
    const queue = new OneAtATime();
    const log: string[] = [];
    const job = (name: string, ms: number) => async () => {
      log.push(`${name} start`);
      await later(ms);
      log.push(`${name} end`);
      return name;
    };
    const [a, b] = await Promise.all([
      queue.run('doc-1', job('first', 30)),
      queue.run('doc-1', job('second', 1)),
    ]);
    expect([a, b]).toEqual(['first', 'second']);
    expect(log).toEqual([
      'first start',
      'first end',
      'second start',
      'second end',
    ]);
  });

  it('lets different keys run side by side', async () => {
    const queue = new OneAtATime();
    const log: string[] = [];
    await Promise.all([
      queue.run('doc-1', async () => {
        log.push('one start');
        await later(30);
        log.push('one end');
      }),
      queue.run('doc-2', async () => {
        log.push('two start');
        await later(1);
        log.push('two end');
      }),
    ]);
    expect(log.indexOf('two end')).toBeLessThan(log.indexOf('one end'));
  });

  it('a failed job does not block the next one', async () => {
    const queue = new OneAtATime();
    const failed = queue.run('doc-1', async () => {
      throw new Error('boom');
    });
    const next = queue.run('doc-1', async () => 'ran');
    await expect(failed).rejects.toThrow('boom');
    await expect(next).resolves.toBe('ran');
  });
});
