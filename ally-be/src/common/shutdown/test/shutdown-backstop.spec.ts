import { EventEmitter } from 'events';
import {
  DEFAULT_SHUTDOWN_TIMEOUT_MS,
  installShutdownBackstop,
  resolveShutdownTimeoutMs,
} from '../shutdown-backstop';

/** FX21 TA-21: ally-be must be gone within 10 s of SIGTERM, whatever its hooks do. */
describe('shutdown backstop (TA-21)', () => {
  function fakeProcess() {
    const emitter = new EventEmitter();
    const exit = jest.fn();
    return {
      proc: {
        once: emitter.once.bind(emitter),
        removeListener: emitter.removeListener.bind(emitter),
        exit,
      },
      emitter,
      exit,
    };
  }

  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('exits with code 1 when shutdown is still running 10 s after SIGTERM', () => {
    const { proc, emitter, exit } = fakeProcess();
    const log = jest.fn();
    installShutdownBackstop({ proc, log });

    emitter.emit('SIGTERM');
    jest.advanceTimersByTime(DEFAULT_SHUTDOWN_TIMEOUT_MS - 1);
    expect(exit).not.toHaveBeenCalled();

    jest.advanceTimersByTime(1);
    expect(exit).toHaveBeenCalledWith(1);
    expect(log).toHaveBeenCalledWith(expect.stringContaining('SIGTERM'));
  });

  it('does nothing until a signal arrives', () => {
    const { proc, exit } = fakeProcess();
    installShutdownBackstop({ proc, log: jest.fn() });
    jest.advanceTimersByTime(DEFAULT_SHUTDOWN_TIMEOUT_MS * 5);
    expect(exit).not.toHaveBeenCalled();
  });

  it('also arms on SIGINT, and honours a custom deadline', () => {
    const { proc, emitter, exit } = fakeProcess();
    installShutdownBackstop({ proc, log: jest.fn(), timeoutMs: 3_000 });
    emitter.emit('SIGINT');
    jest.advanceTimersByTime(3_000);
    expect(exit).toHaveBeenCalledWith(1);
  });

  it('removes all its listeners on the first signal, so the re-sent signal can end the process', () => {
    // Nest ends the process by sending the signal to itself after removing its
    // own listener; a listener left attached would swallow it.
    const { proc, emitter } = fakeProcess();
    installShutdownBackstop({ proc, log: jest.fn() });
    expect(emitter.listenerCount('SIGTERM')).toBe(1);
    expect(emitter.listenerCount('SIGINT')).toBe(1);

    emitter.emit('SIGTERM');

    expect(emitter.listenerCount('SIGTERM')).toBe(0);
    expect(emitter.listenerCount('SIGINT')).toBe(0);
  });

  it('unrefs its timer so it never keeps a finished process alive', () => {
    const { proc, emitter } = fakeProcess();
    const unref = jest.fn();
    installShutdownBackstop({
      proc,
      log: jest.fn(),
      setTimer: () => ({ unref }),
    });
    emitter.emit('SIGTERM');
    expect(unref).toHaveBeenCalled();
  });

  it.each([
    [undefined, DEFAULT_SHUTDOWN_TIMEOUT_MS],
    ['', DEFAULT_SHUTDOWN_TIMEOUT_MS],
    ['abc', DEFAULT_SHUTDOWN_TIMEOUT_MS],
    ['0', DEFAULT_SHUTDOWN_TIMEOUT_MS],
    ['-5', DEFAULT_SHUTDOWN_TIMEOUT_MS],
    ['2500', 2500],
  ])('reads SHUTDOWN_TIMEOUT_MS=%p as %p ms', (raw, expected) => {
    expect(resolveShutdownTimeoutMs(raw)).toBe(expected);
  });

  it('defaults to 10 seconds', () => {
    expect(DEFAULT_SHUTDOWN_TIMEOUT_MS).toBe(10_000);
  });
});
