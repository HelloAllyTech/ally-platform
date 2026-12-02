import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { LoggerService } from 'src/logger/logger.service';
import { RoadmapNotificationKind } from 'src/product-planning/enum/product-planning.enum';
import { RoadmapInboxService } from 'src/product-planning/service/roadmap-inbox.service';
import { RoadmapRoleService } from 'src/product-planning/service/roadmap-role.service';
import { roleAtLeast } from 'src/product-planning/util/roadmap-role.util';
import { RoadmapDraftService } from '../draft/roadmap-draft.service';
import { RoadmapItemLookupService } from '../item/roadmap-item-lookup.service';
import { RoadmapRoleAdminService } from '../item/roadmap-role-admin.service';
import { RoadmapReviewService } from '../review/roadmap-review.service';
import { RoadmapNotificationService } from '../service/roadmap-notification.service';
import { displayIdeaCode } from '../util/item-release.util';
import {
  returnedRows,
  TRANSFER_COLUMNS,
  transferViews,
} from './roadmap-transfer.read';
import {
  RoadmapPerson,
  TRANSFER_KINDS,
  TRANSFER_SUBJECTS,
  TransferKind,
  TransferRow,
  TransferStatus,
  TransferSubject,
  TransferView,
} from './roadmap-transfer.types';

const UNIQUE_VIOLATION = '23505';

const coded = (
  status: HttpStatus,
  code: string,
  message: string,
  extra: Record<string, unknown> = {},
) => new HttpException({ statusCode: status, code, message, ...extra }, status);

/** What a request is about: a card (its builder) or a draft (its author), and who holds it now. */
interface Subject {
  subject: TransferSubject;
  code: string;
  opportunityId: string | null;
  sessionId: string | null;
  holderId: number | null;
  /** A draft being submitted (or already filed) takes no transfer. */
  submitting: boolean;
}

/** Words for a subject in messages. */
const WORDS: Record<TransferSubject, { holder: string; thing: string }> = {
  card: { holder: 'builder', thing: 'idea' },
  draft: { holder: 'author', thing: 'draft' },
};

/**
 * Hand over or claim a Roadmap card or draft (product decision 2026-12-02). Every card has one
 * builder (`builder_sessions.leadUserId`) and every draft one author (`builder_sessions.createdBy`).
 * Anyone with the Idea role and up may, at any stage, ask to hand either to someone else on the
 * team (Idea role and up), or to take it from its holder. Both are requests the person asked
 * accepts or declines: a hand-over asks the person it goes to, a claim asks the current holder. A
 * claim on a card nobody builds has nobody to ask and applies at once.
 *
 * Accepting sets the builder through `RoadmapReviewService.transferBuilder`, which deliberately
 * skips today's builder rules (plan closed first, Owner-only, Builder role), or the author through
 * `RoadmapDraftService.transferAuthor`. Both compare-and-set on the holder the request was made
 * against: if it changed meanwhile the request is `superseded`.
 */
@Injectable()
export class RoadmapTransferService {
  private readonly logger = LoggerService.getInstance(
    RoadmapTransferService.name,
  );

  constructor(
    private readonly dataSource: DataSource,
    private readonly roles: RoadmapRoleService,
    private readonly lookup: RoadmapItemLookupService,
    private readonly review: RoadmapReviewService,
    private readonly drafts: RoadmapDraftService,
    private readonly roleAdmin: RoadmapRoleAdminService,
    private readonly inbox: RoadmapInboxService,
    private readonly broadcast: RoadmapNotificationService,
  ) {}

  // ── Asking ─────────────────────────────────────────────────────────────────

  async request(
    userId: number,
    subjectKind: TransferSubject,
    code: string,
    body: { kind?: unknown; toUserId?: unknown } | null | undefined,
  ): Promise<TransferView> {
    if (!TRANSFER_SUBJECTS.includes(subjectKind)) {
      throw new NotFoundException('Not found');
    }
    if (!roleAtLeast(await this.roles.roleOf(userId), 'idea')) {
      throw new ForbiddenException(
        'Handing over or claiming needs the Idea role on the Roadmap.',
      );
    }
    const kind = body?.kind as TransferKind;
    if (!TRANSFER_KINDS.includes(kind)) {
      throw new BadRequestException('A transfer is a handover or a claim.');
    }
    const target = await this.subjectOf(subjectKind, code);
    const words = WORDS[subjectKind];
    if (target.submitting) {
      throw coded(
        HttpStatus.CONFLICT,
        'submit_in_progress',
        'This idea is being submitted.',
      );
    }

    let to: number;
    if (kind === 'handover') {
      to = Number(body?.toUserId);
      if (!Number.isInteger(to) || to <= 0) {
        throw new BadRequestException('Choose who to hand it to.');
      }
      if (to === userId) {
        throw new BadRequestException(
          `You can't hand it to yourself. To take it, claim it.`,
        );
      }
      if (to === target.holderId) {
        throw new BadRequestException(
          `They are already this ${words.thing}'s ${words.holder}.`,
        );
      }
      if (!roleAtLeast(await this.roles.roleOf(to), 'idea')) {
        throw new BadRequestException(
          'They need the Idea role on the Roadmap to take it over.',
        );
      }
    } else {
      to = userId;
      if (target.holderId === userId) {
        throw new BadRequestException(
          `You are already this ${words.thing}'s ${words.holder}.`,
        );
      }
    }
    await this.assertNonePending(target);

    const recipient = kind === 'handover' ? to : target.holderId;
    if (recipient === null) {
      // A claim on a card nobody builds: nobody to ask, so it applies now.
      const applied = await this.apply(userId, target, null, to);
      if (!applied) {
        throw coded(
          HttpStatus.CONFLICT,
          'transfer_superseded',
          `Someone was just made this ${words.thing}'s ${words.holder}.`,
        );
      }
      const row = await this.insert(target, kind, null, to, userId, null, {
        status: 'accepted',
        decidedBy: userId,
      });
      this.changed(userId, target.code);
      return this.view(row);
    }

    const row = await this.insert(
      target,
      kind,
      target.holderId,
      to,
      userId,
      recipient,
    );
    const view = await this.view(row);
    await this.tell(recipient, userId, target, 'transfer_requested', () =>
      kind === 'handover'
        ? `${view.requestedBy.name} wants to hand ${this.label(target)} to you as its ${words.holder}. Accept or decline it on the Roadmap.`
        : `${view.requestedBy.name} asked to take over ${this.label(target)} from you as its ${words.holder}. Accept or decline it on the Roadmap.`,
    );
    this.changed(userId, target.code);
    return view;
  }

  // ── Deciding ───────────────────────────────────────────────────────────────

  /** The person asked says yes: it changes hands now, unless the holder changed meanwhile. */
  async accept(userId: number, id: string): Promise<TransferView> {
    const row = await this.get(id);
    if (row.recipientId === null || Number(row.recipientId) !== userId) {
      throw new ForbiddenException(
        'Only the person it asks can accept this request.',
      );
    }
    if (row.status !== 'pending') throw this.closed(row);
    // Decide first, so two accepts at once cannot both apply it.
    const decided = await this.decide(id, 'accepted', userId);
    if (!decided) throw this.closed(await this.get(id));

    const words = WORDS[row.subject];
    const from = row.fromUserId === null ? null : Number(row.fromUserId);
    const to = Number(row.toUserId);
    let target: Subject | null = null;
    try {
      target = await this.subjectOf(row.subject, row.code);
    } catch (error) {
      if (!(error instanceof NotFoundException)) {
        await this.reopen(id);
        throw error;
      }
    }
    if (!target || target.submitting || target.holderId !== from) {
      await this.supersede(id);
      throw coded(
        HttpStatus.CONFLICT,
        'transfer_superseded',
        target && !target.submitting
          ? `This ${words.thing}'s ${words.holder} changed since this was asked, so the request no longer applies.`
          : `This ${words.thing} has moved on (submitted or removed), so the request no longer applies.`,
      );
    }
    if (!roleAtLeast(await this.roles.roleOf(to), 'idea')) {
      await this.supersede(id);
      throw coded(
        HttpStatus.CONFLICT,
        'transfer_superseded',
        'The person it would go to no longer has the Idea role on the Roadmap.',
      );
    }
    let applied: boolean;
    try {
      applied = await this.apply(userId, target, from, to);
    } catch (error) {
      await this.reopen(id);
      throw error;
    }
    if (!applied) {
      await this.supersede(id);
      throw coded(
        HttpStatus.CONFLICT,
        'transfer_superseded',
        `This ${words.thing}'s ${words.holder} changed since this was asked, so the request no longer applies.`,
      );
    }
    const view = await this.view(decided);
    await this.tell(
      Number(row.requestedBy),
      userId,
      target,
      'transfer_accepted',
      () =>
        `${view.recipient?.name ?? 'They'} accepted: ${view.to.name} is now the ${words.holder} of ${this.label(target as Subject)}.`,
    );
    this.changed(userId, row.code);
    return view;
  }

  async decline(userId: number, id: string): Promise<TransferView> {
    const row = await this.get(id);
    if (row.recipientId === null || Number(row.recipientId) !== userId) {
      throw new ForbiddenException(
        'Only the person it asks can decline this request.',
      );
    }
    if (row.status !== 'pending') throw this.closed(row);
    const decided = await this.decide(id, 'declined', userId);
    if (!decided) throw this.closed(await this.get(id));
    const view = await this.view(decided);
    const target: Subject = {
      subject: row.subject,
      code: row.code,
      opportunityId: row.opportunityId,
      sessionId: row.sessionId,
      holderId: null,
      submitting: false,
    };
    await this.tell(
      Number(row.requestedBy),
      userId,
      target,
      'transfer_declined',
      () =>
        `${view.recipient?.name ?? 'They'} declined your request about ${this.label(target)}.`,
    );
    this.changed(userId, row.code);
    return view;
  }

  async cancel(userId: number, id: string): Promise<TransferView> {
    const row = await this.get(id);
    if (Number(row.requestedBy) !== userId) {
      throw new ForbiddenException(
        'Only the person who asked can cancel this request.',
      );
    }
    if (row.status !== 'pending') throw this.closed(row);
    const decided = await this.decide(id, 'cancelled', userId);
    if (!decided) throw this.closed(await this.get(id));
    this.changed(userId, row.code);
    return this.view(decided);
  }

  // ── Reading ────────────────────────────────────────────────────────────────

  /** My pending requests: waiting on me (incoming) and asked by me (outgoing). */
  async list(
    userId: number,
  ): Promise<{ incoming: TransferView[]; outgoing: TransferView[] }> {
    if ((await this.roles.roleOf(userId)) === 'none') {
      throw new ForbiddenException('You do not have access to the Roadmap.');
    }
    const rows = returnedRows(
      await this.dataSource.query(
        `SELECT ${TRANSFER_COLUMNS} FROM "roadmap_transfers"
          WHERE status = 'pending' AND ("recipientId" = $1 OR "requestedBy" = $1)
          ORDER BY "createdAt" DESC
          LIMIT 200`,
        [userId],
      ),
    );
    const views = await transferViews(this.dataSource, rows);
    return {
      incoming: views.filter((v) => v.recipient?.id === userId),
      outgoing: views.filter((v) => v.requestedBy.id === userId),
    };
  }

  /** Everyone a card or draft can be handed to (Idea role and up), for the picker. */
  async people(userId: number): Promise<{ people: RoadmapPerson[] }> {
    if ((await this.roles.roleOf(userId)) === 'none') {
      throw new ForbiddenException('You do not have access to the Roadmap.');
    }
    return { people: await this.roleAdmin.team() };
  }

  // ── Internals ──────────────────────────────────────────────────────────────

  private async subjectOf(
    subject: TransferSubject,
    code: string,
  ): Promise<Subject> {
    if (subject === 'card') {
      const ref = await this.lookup.get(code);
      let holderId: number | null = null;
      if (ref.builderSessionId) {
        const rows: { leadUserId: number | null }[] =
          await this.dataSource.query(
            `SELECT "leadUserId" FROM "builder_sessions"
              WHERE id = $1 AND "deletedAt" IS NULL`,
            [ref.builderSessionId],
          );
        const lead = rows?.[0]?.leadUserId;
        holderId = lead === null || lead === undefined ? null : Number(lead);
      }
      return {
        subject,
        code: ref.code,
        opportunityId: ref.id,
        sessionId: ref.builderSessionId,
        holderId,
        submitting: false,
      };
    }
    const draft = await this.drafts.readableDraft(code);
    return {
      subject,
      code: String(draft.plan.code),
      opportunityId: null,
      sessionId: draft.id,
      holderId: Number(draft.createdBy),
      submitting: !!(draft.plan.filingAt || draft.plan.opportunityId),
    };
  }

  private apply(
    actorUserId: number,
    target: Subject,
    from: number | null,
    to: number,
  ): Promise<boolean> {
    if (target.subject === 'card') {
      return this.review.transferBuilder(actorUserId, target.code, from, to);
    }
    if (from === null || !target.sessionId) return Promise.resolve(false);
    return this.drafts.transferAuthor(target.sessionId, from, to);
  }

  private async assertNonePending(target: Subject): Promise<void> {
    const rows: { id: string }[] = await this.dataSource.query(
      `SELECT id FROM "roadmap_transfers"
        WHERE subject = $1 AND code = $2 AND status = 'pending'
        LIMIT 1`,
      [target.subject, target.code],
    );
    if (rows?.length) throw this.pendingConflict(target.subject);
  }

  private pendingConflict(subject: TransferSubject): HttpException {
    return coded(
      HttpStatus.CONFLICT,
      'transfer_pending',
      `This ${WORDS[subject].thing} already has a hand-over or claim waiting for an answer. It can be asked again once that one is accepted, declined or cancelled.`,
    );
  }

  private async insert(
    target: Subject,
    kind: TransferKind,
    from: number | null,
    to: number,
    requestedBy: number,
    recipient: number | null,
    decided?: { status: TransferStatus; decidedBy: number },
  ): Promise<TransferRow> {
    try {
      const [row] = returnedRows(
        await this.dataSource.query(
          `INSERT INTO "roadmap_transfers"
             (subject, "opportunityId", "sessionId", code, kind, "fromUserId", "toUserId",
              "requestedBy", "recipientId", status, "decidedAt", "decidedBy")
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::varchar,
                   CASE WHEN $10::varchar = 'pending' THEN NULL ELSE now() END, $11)
           RETURNING ${TRANSFER_COLUMNS}`,
          [
            target.subject,
            target.opportunityId,
            target.sessionId,
            target.code,
            kind,
            from,
            to,
            requestedBy,
            recipient,
            decided?.status ?? 'pending',
            decided?.decidedBy ?? null,
          ],
        ),
      );
      if (!row) throw new Error('INSERT returned no row');
      return row;
    } catch (error) {
      // Two requests at once: the partial unique index keeps one pending per subject.
      if ((error as { code?: string })?.code === UNIQUE_VIOLATION) {
        throw this.pendingConflict(target.subject);
      }
      throw error;
    }
  }

  private async get(id: string): Promise<TransferRow> {
    if (!/^[0-9a-f-]{36}$/i.test(id ?? '')) {
      throw new NotFoundException('Request not found');
    }
    const [row] = returnedRows(
      await this.dataSource.query(
        `SELECT ${TRANSFER_COLUMNS} FROM "roadmap_transfers" WHERE id = $1`,
        [id],
      ),
    );
    if (!row) throw new NotFoundException('Request not found');
    return row;
  }

  /** Close a pending request; null when it was no longer pending (someone else decided). */
  private async decide(
    id: string,
    status: Exclude<TransferStatus, 'pending'>,
    userId: number | null,
  ): Promise<TransferRow | null> {
    const [row] = returnedRows(
      await this.dataSource.query(
        `UPDATE "roadmap_transfers"
            SET status = $2, "decidedAt" = now(), "decidedBy" = $3
          WHERE id = $1 AND status = 'pending'
          RETURNING ${TRANSFER_COLUMNS}`,
        [id, status, userId],
      ),
    );
    return row ?? null;
  }

  /** An accepted request whose holder changed before it applied. */
  private async supersede(id: string): Promise<void> {
    await this.dataSource.query(
      `UPDATE "roadmap_transfers" SET status = 'superseded', "decidedAt" = now()
        WHERE id = $1 AND status = 'accepted'`,
      [id],
    );
  }

  /** An accept that failed for another reason: back to pending, so it can be tried again. */
  private async reopen(id: string): Promise<void> {
    await this.dataSource.query(
      `UPDATE "roadmap_transfers"
          SET status = 'pending', "decidedAt" = NULL, "decidedBy" = NULL
        WHERE id = $1 AND status = 'accepted'`,
      [id],
    );
  }

  private closed(row: TransferRow): HttpException {
    return coded(
      HttpStatus.CONFLICT,
      'transfer_closed',
      `This request was already ${row.status}.`,
      { status: row.status },
    );
  }

  private async view(row: TransferRow): Promise<TransferView> {
    const [view] = await transferViews(this.dataSource, [row]);
    return view;
  }

  private label(target: Subject): string {
    const code = displayIdeaCode(target.code);
    return target.subject === 'card' ? code : `the draft ${code}`;
  }

  /** Open queues and pages refresh (the board's `roadmap:item-changed`). */
  private changed(actorId: number, code: string): void {
    this.broadcast.emit({
      kind: 'ITEM_CHANGED',
      actorId,
      code,
      fields: ['transfer'],
    });
  }

  /**
   * One person's inbox notice, as an ACTIVITY notice with its own `sourceKind` (no new kind, so
   * no CHECK or enum change). Never fails the request.
   */
  private async tell(
    recipientId: number,
    actorUserId: number,
    target: Subject,
    sourceKind:
      | 'transfer_requested'
      | 'transfer_accepted'
      | 'transfer_declined',
    message: () => string,
  ): Promise<void> {
    if (!recipientId || recipientId === actorUserId) return;
    try {
      await this.inbox.deliver({
        kind: RoadmapNotificationKind.ACTIVITY,
        itemId: target.subject === 'card' ? target.opportunityId : null,
        sessionId: target.sessionId,
        actorUserId,
        directRecipientIds: [recipientId],
        onlyDirect: true,
        payload: {
          source: 'roadmap',
          sourceKind,
          subject: target.subject,
          code: target.code,
          byUserId: actorUserId,
          message: message(),
        },
      });
    } catch (error) {
      this.logger.warn(
        `[ROADMAP] Transfer notice for ${target.code} not sent: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }
}
