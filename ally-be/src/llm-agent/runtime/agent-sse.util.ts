import { HttpException, NotFoundException } from '@nestjs/common';
import type { Response } from 'express';
import { AgentTurnFrame } from './agent-turn.types';

/**
 * The streaming controller wrapper every agent's `messages/stream` route
 * needs: SSE headers that stop proxies buffering, writes that stop quietly
 * once the person has gone, one turn at a time per session (a lock), a
 * heartbeat, and an error frame for a turn that could not start. Extracted
 * from Course Copilot's controller.
 *
 * The lock is passed in rather than imported, so the runtime stays free of
 * Redis: `acquire` returns false when another turn holds it.
 */
export interface AgentSseLock {
  acquire: () => Promise<boolean>;
  release: () => Promise<unknown>;
}

export interface AgentSseOptions {
  res: Response;
  /** The turn's frames. Iteration stops when the person closes the stream. */
  frames: () => AsyncIterable<AgentTurnFrame>;
  lock: AgentSseLock;
  heartbeatMs: number;
  /** The error frame for a turn already running on this session. */
  busy: { code: string; message: string };
  /** Codes for a turn that threw: the session is gone, or anything else. */
  failure: { notFoundCode: string; code: string; message: string };
  /** Where problems are logged. */
  log: { error: (line: string) => void; warn: (line: string) => void };
  /** For log lines: `Course Copilot 9f…`. */
  label: string;
}

export function writeSseHeaders(res: Response): void {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  // Stop proxies (nginx, the ALB) buffering the stream into one late blob.
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();
}

export async function streamAgentTurnOverSse(
  options: AgentSseOptions,
): Promise<void> {
  const { res } = options;
  writeSseHeaders(res);

  let clientGone = false;
  res.on('close', () => {
    if (!res.writableEnded) clientGone = true;
  });
  const safeWrite = (event: string, data: Record<string, any>): void => {
    if (clientGone || res.writableEnded || res.destroyed) return;
    try {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    } catch {
      clientGone = true;
    }
  };

  // One turn at a time per session: two streams would interleave tool loops
  // over the same transcript and the same thing being built.
  if (!(await options.lock.acquire())) {
    safeWrite('error', options.busy);
    res.end();
    return;
  }

  const heartbeat = setInterval(
    () => safeWrite('ping', { at: Date.now() }),
    options.heartbeatMs,
  );

  try {
    try {
      for await (const frame of options.frames()) {
        safeWrite(frame.event, frame.data);
        // Stop / reload / closed tab: end the loop so the generator settles
        // the transcript row and the lock is released now, not at its TTL.
        if (clientGone) break;
      }
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      options.log.error(`${options.label} stream failed: ${detail}`);
      safeWrite('error', {
        code:
          error instanceof NotFoundException
            ? options.failure.notFoundCode
            : options.failure.code,
        message:
          error instanceof HttpException ? detail : options.failure.message,
      });
    }
  } finally {
    clearInterval(heartbeat);
    await options.lock
      .release()
      .catch((error) =>
        options.log.warn(
          `${options.label}: failed to release the turn lock: ${
            error instanceof Error ? error.message : String(error)
          }`,
        ),
      );
    if (!res.writableEnded) res.end();
  }
}
