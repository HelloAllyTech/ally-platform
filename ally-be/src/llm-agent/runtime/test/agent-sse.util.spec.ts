import { NotFoundException } from '@nestjs/common';
import { EventEmitter } from 'events';
import { streamAgentTurnOverSse } from '../agent-sse.util';

function fakeResponse() {
  const res = new EventEmitter() as any;
  res.headers = {};
  res.written = [] as string[];
  res.writableEnded = false;
  res.destroyed = false;
  res.setHeader = (k: string, v: string) => (res.headers[k] = v);
  res.flushHeaders = jest.fn();
  res.write = (chunk: string) => res.written.push(chunk);
  res.end = () => (res.writableEnded = true);
  return res;
}

const base = (res: any, overrides: Record<string, any> = {}) => ({
  res,
  heartbeatMs: 60_000,
  busy: { code: 'busy', message: 'Busy' },
  failure: { notFoundCode: 'gone', code: 'failed', message: 'Failed' },
  log: { error: jest.fn(), warn: jest.fn() },
  label: 'Test',
  lock: { acquire: async () => true, release: jest.fn(async () => true) },
  frames: async function* () {
    yield { event: 'token', data: { delta: 'hi' } };
    yield { event: 'done', data: {} };
  },
  ...overrides,
});

describe('streamAgentTurnOverSse', () => {
  it('writes each frame, releases the lock and ends', async () => {
    const res = fakeResponse();
    const options = base(res);
    await streamAgentTurnOverSse(options as never);
    expect(res.headers['X-Accel-Buffering']).toBe('no');
    expect(res.written).toEqual([
      'event: token\ndata: {"delta":"hi"}\n\n',
      'event: done\ndata: {}\n\n',
    ]);
    expect(options.lock.release).toHaveBeenCalled();
    expect(res.writableEnded).toBe(true);
  });

  it('refuses a second turn while one holds the lock', async () => {
    const res = fakeResponse();
    const frames = jest.fn();
    await streamAgentTurnOverSse(
      base(res, {
        lock: { acquire: async () => false, release: jest.fn() },
        frames,
      }) as never,
    );
    expect(frames).not.toHaveBeenCalled();
    expect(res.written[0]).toContain('"code":"busy"');
  });

  it('tags a missing session and hides other errors behind the plain message', async () => {
    const res = fakeResponse();
    await streamAgentTurnOverSse(
      base(res, {
        frames: async function* () {
          throw new NotFoundException('nope');
        },
      }) as never,
    );
    expect(res.written[0]).toContain('"code":"gone"');

    const other = fakeResponse();
    await streamAgentTurnOverSse(
      base(other, {
        frames: async function* () {
          throw new Error('secret detail');
        },
      }) as never,
    );
    expect(other.written[0]).toContain('"message":"Failed"');
    expect(other.written[0]).not.toContain('secret');
  });

  it('stops reading frames once the person has gone', async () => {
    const res = fakeResponse();
    let pulled = 0;
    await streamAgentTurnOverSse(
      base(res, {
        frames: async function* () {
          pulled += 1;
          yield { event: 'token', data: {} };
          res.emit('close');
          pulled += 1;
          yield { event: 'token', data: {} };
          pulled += 1;
          yield { event: 'token', data: {} };
        },
      }) as never,
    );
    expect(pulled).toBe(2);
  });
});
