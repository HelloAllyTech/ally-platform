import 'reflect-metadata';
import * as fs from 'fs';
import * as path from 'path';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';

/**
 * CR4 (decided 4 Dec): credits are the only limit. A walk over every controller on disk proves the
 * plan, seat, publish-limit and spend-cap routes are gone (an unknown route answers 404), and that
 * no code path checks a seat, a plan or a publish limit any more.
 */
const SRC = path.resolve(__dirname, '../..');
const VERBS = [
  'GET',
  'POST',
  'PUT',
  'DELETE',
  'PATCH',
  'ALL',
  'OPTIONS',
  'HEAD',
];

function files(dir: string, suffix: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory())
      return ['test', 'node_modules', 'migrations'].includes(entry.name)
        ? []
        : files(full, suffix);
    return entry.name.endsWith(suffix) && !entry.name.endsWith('.spec.ts')
      ? [full]
      : [];
  });
}

const norm = (p: string) =>
  p
    .split('/')
    .filter(Boolean)
    .map((seg) => (seg.startsWith(':') ? ':x' : seg))
    .join('/');

function routes(): string[] {
  const out: string[] = [];
  for (const file of files(SRC, '.controller.ts')) {
    const mod = require(file) as Record<string, unknown>;
    for (const exported of Object.values(mod)) {
      if (typeof exported !== 'function') continue;
      const base = Reflect.getMetadata(PATH_METADATA, exported) as
        | string
        | undefined;
      if (base === undefined) continue;
      const proto = (exported as { prototype: object }).prototype;
      for (const handler of Object.getOwnPropertyNames(proto)) {
        const fn = (proto as Record<string, unknown>)[handler];
        if (handler === 'constructor' || typeof fn !== 'function') continue;
        const sub = Reflect.getMetadata(PATH_METADATA, fn) as
          | string
          | undefined;
        if (sub === undefined) continue;
        const verb = Reflect.getMetadata(METHOD_METADATA, fn) as number;
        out.push(`${VERBS[verb] ?? verb} ${norm([base, sub].join('/'))}`);
      }
    }
  }
  return out;
}

/** Every route CR4 removed (CHUNK-CR4-NOTES.md, "Removed"). */
const REMOVED = [
  'GET v1/admin/billing/plans',
  'POST v1/admin/billing/plans',
  'PUT v1/admin/billing/plans/:x',
  'POST v1/admin/billing/seat-types',
  'PUT v1/admin/billing/seat-types/:x',
  'POST v1/admin/billing/assistants/:x/seats',
  'POST v1/admin/billing/seats/:x/renew',
  'POST v1/admin/billing/seats/:x/cancel',
  'PUT v1/admin/billing/seats/:x/type',
  'GET v1/admin/billing/users/:x/plan',
  'PUT v1/admin/billing/users/:x/plan',
  'GET v1/admin/billing/users/:x/spend',
  'PUT v1/admin/billing/users/:x/spend/cap',
  'GET v1/admin/billing/costs/plans',
  'GET v1/me/plan',
  'GET v1/chatbots/:x/seats',
  'GET v1/chatbots/:x/publish-use',
  'PUT v1/chatbots/:x/seats/:x/assignee',
  'GET v1/me/credits/chatbots/:x/user-limits',
  'PUT v1/me/credits/chatbots/:x/user-limits',
];

describe('CR4: no seat, plan or publish-limit route or check anywhere', () => {
  const all = new Set(routes());

  it('walks the controllers (sanity: the credits routes are found)', () => {
    expect(all.has('GET v1/me/credits')).toBe(true);
    expect(all.has('PUT v1/me/credits/chatbots/:x/sharing')).toBe(true);
    expect(all.size).toBeGreaterThan(300);
  });

  it.each(REMOVED)('%s is gone (404)', (route) => {
    expect(all.has(route)).toBe(false);
  });

  it('no route anywhere names seats, plans, publish use or the spend cap', () => {
    const left = [...all].filter((r) =>
      /\/(seats?|seat-types|plans?|publish-use|spend)(\/|$)/.test(
        r.replace(/^[A-Z]+ /, '/'),
      ),
    );
    // Unrelated "plan" routes (the roadmap's plan sessions, release plans, Strategy Agent plans)
    // are not billing; only billing and assistant routes are checked here.
    expect(
      left.filter((r) => /v1\/(admin\/billing|me\/|chatbots)/.test(r)),
    ).toEqual([]);
  });

  it('no code checks a seat, a plan or a publish limit', () => {
    const offenders: string[] = [];
    for (const file of files(SRC, '.ts')) {
      const text = fs.readFileSync(file, 'utf8');
      for (const needle of [
        'seatOrFreeSeat',
        'plans.assertCanPublish',
        'plans?.assertCanPublish',
        'PLAN_PUBLISH_LIMIT',
        'ensureIncludedSeats',
        'legacyCheckTurn',
        'isOverCap',
        'countOwnerRun',
        'seatVerdict',
      ]) {
        if (text.includes(needle))
          offenders.push(`${path.relative(SRC, file)}: ${needle}`);
      }
    }
    // (The checkup's own `checkup.assertCanPublish` is the go-live checkup gate, not a plan limit.)
    expect(offenders).toEqual([]);
  });
});
