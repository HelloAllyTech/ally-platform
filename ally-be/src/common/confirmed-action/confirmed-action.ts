import {
  applyDecorators,
  BadRequestException,
  CanActivate,
  ConflictException,
  ExecutionContext,
  Injectable,
  SetMetadata,
  UseGuards,
} from '@nestjs/common';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { createHmac, randomBytes, timingSafeEqual } from 'crypto';

/**
 * FX17 A: one confirmation pattern for every admin write that reaches more than one bot.
 *
 * A bulk write is never one click. The caller first runs a read (a plan, a dry run, a finished
 * rehearsal) that says what will change and how many; the write then carries that number as
 * `confirm` and the plan's `confirmToken`. The server recounts, and refuses when the count moved,
 * the token is for another action or scope, or the token is older than its life. Nothing gets its
 * target list from an empty field: "every bot" is for reads only.
 *
 * - `@ConfirmedAction('name')` on the route: the guard refuses a write without `confirm`
 *   (`confirm_required`). A route whose body or query says `dryRun` (true by default) is a read,
 *   and passes.
 * - The service issues the token with its plan (`confirmPlan`) and checks it with `assertConfirmed`.
 *
 * The guard test (`confirmed-action.routes.spec.ts`) lists every route that writes to more than
 * one bot and fails if one isn't behind this decorator.
 */

export const CONFIRMED_ACTION_KEY = 'fx17:confirmedAction';

export interface ConfirmedActionMeta {
  name: string;
  /** The field that makes the call a dry run; true unless it's exactly `false`. */
  dryRunField?: string;
}

/** The two fields a confirmed write carries. */
export class ConfirmFields {
  @ApiPropertyOptional({
    description:
      'How many bots the plan said this changes; the server recounts and refuses a mismatch',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  confirm?: number;

  @ApiPropertyOptional({ description: 'The token the plan step returned' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  confirmToken?: string;
}

/** What a plan or dry run returns, for the write that follows. */
export interface ConfirmPlan {
  count: number;
  token: string;
}

/** A token lives this long: a plan from yesterday isn't a confirmation of today's state. */
const TOKEN_LIFE_MS = 30 * 60 * 1000;

let fallbackSecret: Buffer | null = null;
const secret = (): Buffer | string => {
  const s = process.env.JWT_ACCESS_SECRET;
  if (s) return `confirmed-action:${s}`;
  fallbackSecret ??= randomBytes(32);
  return fallbackSecret;
};

const sign = (payload: string): string =>
  createHmac('sha256', secret()).update(payload).digest('base64url');

const payloadOf = (name: string, scope: string, count: number, exp: number) =>
  `${name}|${scope}|${count}|${exp}`;

/** A plan's confirmation: the count the write must repeat, and the token tying it to this plan. */
export function confirmPlan(
  name: string,
  scope: string,
  count: number,
  now = Date.now(),
): ConfirmPlan {
  const exp = now + TOKEN_LIFE_MS;
  return {
    count,
    token: `${exp}.${sign(payloadOf(name, scope, count, exp))}`,
  };
}

/**
 * Refuse a bulk write unless `confirm` equals the count the server sees now, and (when `scope` is
 * given) the token is this action's, for this scope and count, and still alive.
 */
export function assertConfirmed(
  name: string,
  actual: number,
  given: ConfirmFields | undefined,
  scope?: string,
  now = Date.now(),
): void {
  if (given?.confirm === undefined || given.confirm === null) {
    throw new BadRequestException({
      errorCode: 'confirm_required',
      message: 'Confirm how many bots this changes first.',
    });
  }
  if (given.confirm !== actual) {
    throw new ConflictException({
      errorCode: 'confirm_mismatch',
      message: `This now changes ${actual}, not ${given.confirm}. Look at the plan again.`,
      details: { expected: actual },
    });
  }
  if (scope === undefined) return;
  const [expRaw, mac] = String(given.confirmToken ?? '').split('.');
  const exp = Number(expRaw);
  const good =
    Number.isFinite(exp) &&
    !!mac &&
    safeEqual(mac, sign(payloadOf(name, scope, actual, exp)));
  if (!good) {
    throw new ConflictException({
      errorCode: 'confirm_token',
      message: 'This confirmation is for another plan. Look at the plan again.',
    });
  }
  if (exp < now) {
    throw new ConflictException({
      errorCode: 'confirm_expired',
      message: 'This plan is too old. Look at it again.',
    });
  }
}

/**
 * The dry-run pattern in one place: a dry run answers with its plan (count and token); a real run
 * does the dry run again, checks the caller repeated that count and token, and only then writes.
 */
export async function runConfirmed<R extends object>(input: {
  name: string;
  scope?: string;
  dryRun: boolean;
  confirm: ConfirmFields | undefined;
  /** The read: what the write would do. */
  plan: () => Promise<R>;
  /** How many the write reaches, from the plan. */
  countOf: (plan: R) => number;
  write: () => Promise<R>;
}): Promise<R & { confirm?: ConfirmPlan }> {
  const scope = input.scope ?? input.name;
  const plan = await input.plan();
  const count = input.countOf(plan);
  if (input.dryRun) {
    return { ...plan, confirm: confirmPlan(input.name, scope, count) };
  }
  assertConfirmed(input.name, count, input.confirm, scope);
  return input.write();
}

const safeEqual = (a: string, b: string): boolean => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

/** True when the request is a dry run by its own field (true unless exactly `false`). */
export const isDryRun = (
  req: { body?: unknown; query?: unknown },
  field: string,
): boolean => {
  const read = (o: unknown) =>
    o && typeof o === 'object'
      ? (o as Record<string, unknown>)[field]
      : undefined;
  const value = read(req.body) ?? read(req.query);
  return !(value === false || value === 'false');
};

@Injectable()
export class ConfirmedActionGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const meta = Reflect.getMetadata(
      CONFIRMED_ACTION_KEY,
      context.getHandler(),
    ) as ConfirmedActionMeta | undefined;
    if (!meta) return true;
    const req = context.switchToHttp().getRequest<{
      body?: Record<string, unknown>;
      query?: Record<string, unknown>;
    }>();
    if (meta.dryRunField && isDryRun(req, meta.dryRunField)) return true;
    const confirm = req.body?.confirm;
    if (typeof confirm !== 'number' || !Number.isInteger(confirm)) {
      throw new BadRequestException({
        errorCode: 'confirm_required',
        message: 'Confirm how many bots this changes first.',
      });
    }
    return true;
  }
}

/** Marks a route as a bulk write: it needs `confirm` (and the service checks count and token). */
export const ConfirmedAction = (
  name: string,
  options: Omit<ConfirmedActionMeta, 'name'> = {},
) =>
  applyDecorators(
    SetMetadata(CONFIRMED_ACTION_KEY, { name, ...options }),
    UseGuards(ConfirmedActionGuard),
  );
