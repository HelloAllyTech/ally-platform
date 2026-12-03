import { DataSource } from 'typeorm';
import { BillingAuditService } from '../service/billing-audit.service';
import { PlanService } from '../service/plan.service';

/** The note on every seat this script adds (decided at FX2 Stop 3). */
export const FX2_DEPLOY_NOTE = 'FX2 deploy';

export interface SeatDeployLine {
  chatbotId: string;
  assistant: string;
  creator: string;
  /** Seats that can be used (active or renewing soon), before and after. */
  seatsBefore: number;
  seatsAfter: number;
  /** Seats freed: their holder is no longer on the assistant (FX2 R2). */
  released: string[];
  /** Included seats the plan gives that the assistant didn't have yet. */
  includedAdded: number;
  /** Extra seats added, one per person on the assistant left without one. */
  extraAdded: number;
  /** Who gets a seat they didn't hold. */
  seated: string[];
  /** People holding a lapsed seat: left as they are (renew it in Ally admin). */
  lapsed: string[];
}

type SeatRow = {
  id: string;
  kind: string;
  status: string;
  email: string | null;
};

/**
 * FX2 D1 at deploy (Stop 3, answer 1). With credits on, seats now decide who may chat signed in,
 * so before switching on, every live or paused assistant on a plan that needs seats gets:
 *   1. the seats of people no longer on it freed (R2);
 *   2. its included seats, if it was published before they were given;
 *   3. an extra seat, noted "FX2 deploy", for each person on it still without one, so nobody who
 *      could chat yesterday is turned away today.
 * Lapsed seats are listed, not changed. Idempotent: a second run adds nothing.
 */
export async function seatsFx2Deploy(
  dataSource: DataSource,
  {
    dryRun,
    actorUserId = null,
  }: { dryRun: boolean; actorUserId?: number | null },
): Promise<SeatDeployLine[]> {
  const audit = new BillingAuditService(dataSource);
  const alerts = { fire: async () => false } as never;
  const plans = new PlanService(dataSource, audit, alerts);
  const bots: Array<{
    id: string;
    name: string;
    createdBy: number;
    creatorEmail: string | null;
  }> = await dataSource.query(
    `SELECT c.id, c.name, c.created_by AS "createdBy", u.email AS "creatorEmail"
       FROM chatbots c JOIN users u ON u.id = c.created_by
      WHERE c.status IN ('live', 'paused') AND c.archived_at IS NULL
      ORDER BY c.name, c.id`,
  );
  const out: SeatDeployLine[] = [];
  for (const bot of bots) {
    const { plan } = await plans.planOf(bot.createdBy);
    if (!plan.seatsRequired) continue;
    const seats: SeatRow[] = await dataSource.query(
      `SELECT id, kind, status, lower("assigneeEmail") AS email FROM seats
        WHERE "chatbotId" = $1 AND status <> 'cancelled'`,
      [bot.id],
    );
    const usable = (s: SeatRow) =>
      s.status === 'active' || s.status === 'expiring';
    const people = (await plans.peopleInOrder(bot.id)).map((p) => p.email);
    const onIt = new Set(people);
    const released = seats.filter((s) => s.email && !onIt.has(s.email));
    const kept = seats.filter((s) => !(s.email && !onIt.has(s.email)));
    const lapsed = kept
      .filter((s) => s.email && s.status === 'lapsed')
      .map((s) => s.email as string);
    const holding = new Set(kept.filter((s) => s.email).map((s) => s.email));
    const without = people.filter((email) => !holding.has(email));
    const includedAdded = Math.max(
      0,
      plan.includedSeats - seats.filter((s) => s.kind === 'included').length,
    );
    const freeSeats =
      kept.filter((s) => !s.email && usable(s)).length +
      released.filter(usable).length +
      includedAdded;
    const extraAdded = Math.max(0, without.length - freeSeats);
    const seatsBefore = seats.filter(usable).length;
    const line: SeatDeployLine = {
      chatbotId: bot.id,
      assistant: bot.name,
      creator: bot.creatorEmail ?? `user ${bot.createdBy}`,
      seatsBefore,
      seatsAfter: seatsBefore + includedAdded + extraAdded,
      released: released.map((s) => s.email as string),
      includedAdded,
      extraAdded,
      seated: without,
      lapsed,
    };
    if (
      !line.released.length &&
      !includedAdded &&
      !extraAdded &&
      !without.length &&
      !lapsed.length
    ) {
      continue;
    }
    out.push(line);
    if (dryRun) continue;

    await plans.releaseSeatsOfRemoved(bot.id, actorUserId);
    await plans.ensureIncludedSeats(bot.id, undefined, actorUserId);
    const typeKey = await seatTypeKeyFor(dataSource, plan.includedSeatTypeId);
    for (const email of without) {
      if (await plans.seatOrFreeSeat(bot.id, email, actorUserId)) continue;
      const [seat] = await plans.addSeats(
        bot.id,
        { seatTypeKey: typeKey, count: 1, note: FX2_DEPLOY_NOTE },
        actorUserId,
      );
      await plans.assignSeat(bot.id, seat.id, email, actorUserId);
    }
  }
  return out;
}

/** The plan's included seat type, or the cheapest active one. */
async function seatTypeKeyFor(
  dataSource: DataSource,
  typeId: string | null | undefined,
): Promise<string> {
  const [row] = await dataSource.query(
    typeId
      ? `SELECT key FROM seat_types WHERE id = $1`
      : `SELECT key FROM seat_types WHERE active = true ORDER BY rank ASC LIMIT 1`,
    typeId ? [typeId] : [],
  );
  return (row?.key as string) ?? 'basic';
}
