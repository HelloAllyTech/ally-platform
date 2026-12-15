import { Injectable } from '@nestjs/common';
import * as http from 'http';
import { AppConfigService } from 'src/config/config.service';
import { ALLY_MCP_ADMIN_TIMEOUT_MS } from '../constants/ally-mcp-admin.constants';

/** The most of an answer read back (bytes); the rest is dropped and the answer marked cut. */
const MAX_RESPONSE_BYTES = 4 * 1024 * 1024;

export interface AllyLoopbackRequest {
  method: string;
  /** With `/api` and any query string, e.g. `/api/v1/users?page=1`. */
  path: string;
  /** A two-minute access token for the key's owner (AuthService.signAllyMcpAccessToken). */
  token: string;
  /** Sent as JSON when present. */
  body?: unknown;
}

export interface AllyLoopbackResponse {
  status: number;
  contentType: string;
  body: Buffer;
  /** Total bytes the server sent, when it said or when we read them all. */
  bytes: number;
  /** More than MAX_RESPONSE_BYTES came back; `body` holds the start. */
  cut: boolean;
}

/**
 * Sends one Ally MCP admin-tool call to this same server over its loopback address, as the key's
 * owner. Going through HTTP rather than calling services directly is the point: every middleware,
 * guard, pipe and tenant scope runs exactly as it does for the admin dashboard, so the tools can
 * never do more than their owner can. Plain `http` to 127.0.0.1, so no outbound proxy is involved.
 */
@Injectable()
export class AllyMcpLoopbackClient {
  /** The most of an answer read back; overridable in tests. */
  maxResponseBytes = MAX_RESPONSE_BYTES;

  constructor(private readonly config: AppConfigService) {}

  request(input: AllyLoopbackRequest): Promise<AllyLoopbackResponse> {
    const payload =
      input.body === undefined
        ? undefined
        : Buffer.from(JSON.stringify(input.body), 'utf8');
    return new Promise((resolve, reject) => {
      const req = http.request(
        {
          host: '127.0.0.1',
          port: Number(this.config.port),
          method: input.method,
          path: input.path,
          headers: {
            authorization: `Bearer ${input.token}`,
            accept: 'application/json, text/plain;q=0.9, */*;q=0.1',
            'user-agent': 'ally-mcp-admin',
            ...(payload
              ? {
                  'content-type': 'application/json',
                  'content-length': String(payload.length),
                }
              : {}),
          },
          timeout: ALLY_MCP_ADMIN_TIMEOUT_MS,
        },
        (res) => {
          const limit = this.maxResponseBytes;
          const chunks: Buffer[] = [];
          let read = 0;
          let cut = false;
          let done = false;
          const finish = () => {
            if (done) return;
            done = true;
            const declared = Number(res.headers['content-length']);
            resolve({
              status: res.statusCode ?? 0,
              contentType: String(res.headers['content-type'] ?? ''),
              body: Buffer.concat(chunks),
              bytes:
                Number.isFinite(declared) && declared > 0 ? declared : read,
              cut,
            });
          };
          res.on('data', (chunk: Buffer) => {
            if (cut) return;
            if (read + chunk.length > limit) {
              chunks.push(chunk.subarray(0, limit - read));
              read = limit;
              cut = true;
              finish();
              res.destroy();
              return;
            }
            chunks.push(chunk);
            read += chunk.length;
          });
          res.on('end', finish);
          res.on('error', (error) => (done ? undefined : reject(error)));
        },
      );
      req.on('timeout', () => {
        req.destroy(
          new Error(
            `Ally didn't answer within ${ALLY_MCP_ADMIN_TIMEOUT_MS / 1000} seconds.`,
          ),
        );
      });
      req.on('error', (error) => reject(error));
      if (payload) req.write(payload);
      req.end();
    });
  }
}
