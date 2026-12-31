import { lookup as dnsLookup } from 'node:dns/promises';
import * as http from 'node:http';
import * as https from 'node:https';
import { isIP } from 'node:net';
import { STORYPOT_LIMITS } from '../storypot.constants';

/**
 * Rule 11: read public web pages only.
 *
 *  - http and https only, default ports only, no sign-in details in the address;
 *  - the host is resolved first and every address it resolves to must be public;
 *  - the connection is made to the address that was checked, so a host cannot answer
 *    "public" to the check and "private" to the request;
 *  - redirects are followed by hand, and each hop is checked the same way;
 *  - the body is cut off at a fixed size and the request at a fixed time.
 */
export class UnsafeAddressError extends Error {}
export class FetchFailedError extends Error {}

function ipv4Parts(ip: string): number[] {
  return ip.split('.').map((part) => Number(part));
}

function isPublicIpv4(ip: string): boolean {
  const [a, b, c] = ipv4Parts(ip);
  if (a === 0 || a === 10 || a === 127) return false;
  if (a === 100 && b >= 64 && b <= 127) return false; // carrier-grade NAT
  if (a === 169 && b === 254) return false; // link-local, cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && b === 168) return false;
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return false;
  if (a === 198 && (b === 18 || b === 19)) return false;
  if (a === 198 && b === 51 && c === 100) return false;
  if (a === 203 && b === 0 && c === 113) return false;
  if (a >= 224) return false; // multicast, reserved, broadcast
  return true;
}

function isPublicIpv6(ip: string): boolean {
  const lower = ip.toLowerCase().split('%')[0];
  if (lower === '::' || lower === '::1') return false;
  const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return isPublicIpv4(mapped[1]);
  if (lower.startsWith('::ffff:')) return false;
  if (lower.startsWith('64:ff9b:')) return false; // NAT64
  const first = parseInt(lower.split(':')[0] || '0', 16);
  if ((first & 0xfe00) === 0xfc00) return false; // unique local fc00::/7
  if ((first & 0xffc0) === 0xfe80) return false; // link-local fe80::/10
  if ((first & 0xff00) === 0xff00) return false; // multicast
  if (first === 0x2001 && lower.startsWith('2001:db8')) return false;
  if (first === 0) return false;
  return true;
}

export function isPublicAddress(ip: string): boolean {
  const family = isIP(ip);
  if (family === 4) return isPublicIpv4(ip);
  if (family === 6) return isPublicIpv6(ip);
  return false;
}

/** Throws unless the address is one Storypot may read. Returns the parsed address. */
export function assertPublicUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new UnsafeAddressError('That is not a web address.');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new UnsafeAddressError('Only http and https pages can be read.');
  }
  if (url.username || url.password) {
    throw new UnsafeAddressError(
      'An address with a sign-in name or password cannot be read.',
    );
  }
  if (url.port && url.port !== '80' && url.port !== '443') {
    throw new UnsafeAddressError('Only the usual web ports can be read.');
  }
  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    (!host.includes('.') && isIP(host) === 0)
  ) {
    throw new UnsafeAddressError('Only public websites can be read.');
  }
  if (isIP(host) !== 0 && !isPublicAddress(host)) {
    throw new UnsafeAddressError('Only public websites can be read.');
  }
  return url;
}

async function resolvePublic(
  host: string,
): Promise<{ address: string; family: number }> {
  const bare = host.replace(/^\[|\]$/g, '');
  if (isIP(bare) !== 0) {
    if (!isPublicAddress(bare)) {
      throw new UnsafeAddressError('Only public websites can be read.');
    }
    return { address: bare, family: isIP(bare) };
  }
  let answers: { address: string; family: number }[];
  try {
    answers = await dnsLookup(bare, { all: true });
  } catch {
    throw new FetchFailedError('We could not find that website.');
  }
  if (answers.length === 0) {
    throw new FetchFailedError('We could not find that website.');
  }
  // Every answer must be public: one private answer is enough to refuse.
  if (!answers.every((answer) => isPublicAddress(answer.address))) {
    throw new UnsafeAddressError('Only public websites can be read.');
  }
  return answers[0];
}

export interface SafeFetchResult {
  /** The address the content finally came from, after redirects. */
  url: string;
  status: number;
  contentType: string;
  body: Buffer;
  /** True when the body was longer than the limit and was cut. */
  truncated: boolean;
}

function requestOnce(
  url: URL,
  pinned: { address: string; family: number },
  maxBytes: number,
  timeoutMs: number,
): Promise<{
  status: number;
  location: string | null;
  contentType: string;
  body: Buffer;
  truncated: boolean;
}> {
  return new Promise((resolve, reject) => {
    const lib = url.protocol === 'https:' ? https : http;
    const req = lib.request(
      {
        protocol: url.protocol,
        hostname: url.hostname.replace(/^\[|\]$/g, ''),
        port: url.port || (url.protocol === 'https:' ? 443 : 80),
        path: `${url.pathname}${url.search}`,
        method: 'GET',
        headers: {
          'User-Agent':
            'AllyStorypotBot/1.0 (reads a website its owner asked us to read)',
          Accept: 'text/html,text/plain;q=0.9,*/*;q=0.1',
          'Accept-Encoding': 'identity',
        },
        // Connect to the address that was checked, whatever DNS says a moment later.
        // Node asks for either one address or a list (`all`), depending on its version.
        lookup: (_host, options, callback) => {
          const wantsList =
            typeof options === 'object' &&
            options !== null &&
            options.all === true;
          if (wantsList) {
            (
              callback as unknown as (
                e: Error | null,
                list: (typeof pinned)[],
              ) => void
            )(null, [pinned]);
          } else {
            (
              callback as unknown as (
                e: Error | null,
                a: string,
                f: number,
              ) => void
            )(null, pinned.address, pinned.family);
          }
        },
        timeout: timeoutMs,
      },
      (res) => {
        const chunks: Buffer[] = [];
        let size = 0;
        let truncated = false;
        res.on('data', (chunk: Buffer) => {
          if (truncated) return;
          size += chunk.length;
          if (size > maxBytes) {
            chunks.push(chunk.subarray(0, chunk.length - (size - maxBytes)));
            truncated = true;
            req.destroy();
            finish();
            return;
          }
          chunks.push(chunk);
        });
        const finish = () =>
          resolve({
            status: res.statusCode ?? 0,
            location: (res.headers.location as string | undefined) ?? null,
            contentType: String(res.headers['content-type'] ?? ''),
            body: Buffer.concat(chunks),
            truncated,
          });
        res.on('end', finish);
        res.on('error', () =>
          truncated
            ? undefined
            : reject(new FetchFailedError('The website stopped answering.')),
        );
      },
    );
    req.on('timeout', () => {
      req.destroy();
      reject(new FetchFailedError('The website took too long to answer.'));
    });
    req.on('error', () =>
      reject(new FetchFailedError('We could not reach that website.')),
    );
    req.end();
  });
}

export async function safeFetch(
  raw: string,
  options: {
    maxBytes?: number;
    timeoutMs?: number;
    maxRedirects?: number;
  } = {},
): Promise<SafeFetchResult> {
  const maxBytes = options.maxBytes ?? STORYPOT_LIMITS.websitePageBytes;
  const timeoutMs = options.timeoutMs ?? STORYPOT_LIMITS.websiteTimeoutMs;
  const maxRedirects = options.maxRedirects ?? STORYPOT_LIMITS.websiteRedirects;

  let current = assertPublicUrl(raw);
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const pinned = await resolvePublic(current.hostname);
    const res = await requestOnce(current, pinned, maxBytes, timeoutMs);
    if (res.status >= 300 && res.status < 400 && res.location) {
      let next: URL;
      try {
        next = new URL(res.location, current);
      } catch {
        throw new FetchFailedError(
          'The website sent us somewhere we cannot read.',
        );
      }
      // Each hop is checked again: a public page may not send us to a private one.
      current = assertPublicUrl(next.toString());
      continue;
    }
    return {
      url: current.toString(),
      status: res.status,
      contentType: res.contentType,
      body: res.body,
      truncated: res.truncated,
    };
  }
  throw new FetchFailedError('The website sent us in circles.');
}
