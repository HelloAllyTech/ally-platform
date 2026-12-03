import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  NotFoundException,
} from '@nestjs/common';
import { RoadmapNotificationKind } from 'src/product-planning/enum/product-planning.enum';
import { RoadmapTransferService } from '../roadmap-transfer.service';

const ME = 7;
const BUILDER = 20;
const TEAMMATE = 30;
const VIEWER = 40;
const OUTSIDER = 50;
const CARD = 'OPP-0206';
const CARD_ID = '00000000-0000-4000-8000-000000000206';
const SESSION = '00000000-0000-4000-8000-0000000000aa';
const DRAFT = 'OPP-0900';
const DRAFT_SESSION = '00000000-0000-4000-8000-0000000000bb';

type Row = Record<string, any>;

/**
 * An in-memory `roadmap_transfers` behind the service's SQL, plus the card's builder and the
 * draft's author, so a request, a decision and the compare-and-set run end to end.
 */
function build(
  opts: {
    lead?: number | null;
    hasSession?: boolean;
    author?: number;
    submitting?: boolean;
    roles?: Record<number, string>;
  } = {},
) {
  const state = {
    lead: opts.lead === undefined ? BUILDER : opts.lead,
    author: opts.author ?? BUILDER,
    transfers: [] as Row[],
    seq: 0,
  };
  const roles: Record<number, string> = {
    [ME]: 'idea',
    [BUILDER]: 'builder',
    [TEAMMATE]: 'idea',
    [VIEWER]: 'viewer',
    [OUTSIDER]: 'none',
    ...opts.roles,
  };
  const returning = (rows: Row[]) => [rows.map((r) => ({ ...r })), rows.length];
  const dataSource = {
    query: jest.fn(async (sql: string, params: any[] = []) => {
      if (sql.includes('INSERT INTO "roadmap_transfers"')) {
        const [
          subject,
          opportunityId,
          sessionId,
          code,
          kind,
          fromUserId,
          toUserId,
          requestedBy,
          recipientId,
          status,
          decidedBy,
        ] = params;
        if (
          status === 'pending' &&
          state.transfers.some(
            (t) =>
              t.subject === subject &&
              t.code === code &&
              t.status === 'pending',
          )
        ) {
          throw Object.assign(new Error('duplicate key'), { code: '23505' });
        }
        state.seq += 1;
        const row = {
          id: `00000000-0000-4000-8000-${String(state.seq).padStart(12, '0')}`,
          subject,
          opportunityId,
          sessionId,
          code,
          kind,
          fromUserId,
          toUserId,
          requestedBy,
          recipientId,
          status,
          createdAt: new Date('2026-12-02T10:00:00Z'),
          decidedAt: status === 'pending' ? null : new Date(),
          decidedBy,
        };
        state.transfers.push(row);
        return [{ ...row }];
      }
      if (sql.includes('SELECT id FROM "roadmap_transfers"')) {
        return state.transfers
          .filter(
            (t) =>
              t.subject === params[0] &&
              t.code === params[1] &&
              t.status === 'pending',
          )
          .map((t) => ({ id: t.id }));
      }
      if (sql.includes('"recipientId" = $1 OR "requestedBy" = $1')) {
        return state.transfers.filter(
          (t) =>
            t.status === 'pending' &&
            (t.recipientId === params[0] || t.requestedBy === params[0]),
        );
      }
      if (sql.includes('FROM "roadmap_transfers" WHERE id = $1')) {
        return state.transfers.filter((t) => t.id === params[0]);
      }
      if (sql.includes(`SET status = 'superseded'`)) {
        const row = state.transfers.find(
          (t) => t.id === params[0] && t.status === 'accepted',
        );
        if (row) row.status = 'superseded';
        return returning(row ? [row] : []);
      }
      if (sql.includes(`SET status = 'pending'`)) {
        const row = state.transfers.find(
          (t) => t.id === params[0] && t.status === 'accepted',
        );
        if (row) Object.assign(row, { status: 'pending', decidedBy: null });
        return returning(row ? [row] : []);
      }
      if (sql.includes('SET status = $2')) {
        const row = state.transfers.find(
          (t) => t.id === params[0] && t.status === 'pending',
        );
        if (row) {
          Object.assign(row, {
            status: params[1],
            decidedBy: params[2],
            decidedAt: new Date(),
          });
        }
        return returning(row ? [row] : []);
      }
      if (sql.includes('SELECT "leadUserId" FROM "builder_sessions"')) {
        return [{ leadUserId: state.lead }];
      }
      if (sql.includes('FROM "users"')) {
        return (params[0] as number[]).map((id) => ({
          id,
          name: `Person ${id}`,
        }));
      }
      if (sql.includes('FROM "roadmap_opportunities"')) {
        return [{ id: CARD_ID, description: 'Faster check-in\n\nWhy' }];
      }
      if (sql.includes(`plan->>'draftText'`)) {
        return [{ id: DRAFT_SESSION, title: 'x', draftText: 'Draft idea' }];
      }
      return [];
    }),
  };
  const deps = {
    dataSource,
    roles: {
      roleOf: jest.fn(async (id: number) => roles[id] ?? 'none'),
    },
    lookup: {
      get: jest.fn(async (code: string) => {
        if (code !== CARD) throw new NotFoundException('Idea not found');
        return {
          id: CARD_ID,
          code: CARD,
          createdBy: 1,
          builderSessionId: opts.hasSession === false ? null : SESSION,
        };
      }),
    },
    review: {
      transferBuilder: jest.fn(
        async (
          _actor: number,
          _code: string,
          from: number | null,
          to: number,
        ) => {
          if (state.lead !== from) return false;
          state.lead = to;
          return true;
        },
      ),
    },
    drafts: {
      readableDraft: jest.fn(async (code: string) => {
        if (code !== DRAFT) throw new NotFoundException('Draft not found');
        return {
          id: DRAFT_SESSION,
          createdBy: state.author,
          plan: {
            code: DRAFT,
            ...(opts.submitting ? { filingAt: '2026-12-02T10:00:00Z' } : {}),
          },
        };
      }),
      transferAuthor: jest.fn(
        async (_session: string, from: number, to: number) => {
          if (state.author !== from) return false;
          state.author = to;
          return true;
        },
      ),
    },
    roleAdmin: {
      team: jest.fn(async () => [
        { id: TEAMMATE, name: 'Person 30', role: 'idea' },
      ]),
    },
    inbox: { deliver: jest.fn(async () => []) },
    broadcast: { emit: jest.fn() },
  };
  const service = new RoadmapTransferService(
    ...(Object.values(deps) as unknown as ConstructorParameters<
      typeof RoadmapTransferService
    >),
  );
  return { service, deps, state };
}

const responseOf = async (promise: Promise<unknown>) => {
  const error: any = await promise.catch((e: unknown) => e);
  expect(error).toBeInstanceOf(HttpException);
  return { status: error.getStatus(), body: error.getResponse() };
};

describe('RoadmapTransferService', () => {
  describe('handing over a card', () => {
    it('asks the person it is handed to, and changes nothing yet', async () => {
      const { service, deps, state } = build();
      const view = await service.request(ME, 'card', CARD, {
        kind: 'handover',
        toUserId: TEAMMATE,
      });
      expect(view).toMatchObject({
        subject: 'card',
        code: CARD,
        title: 'Faster check-in',
        kind: 'handover',
        status: 'pending',
        from: { id: BUILDER, name: `Person ${BUILDER}` },
        to: { id: TEAMMATE },
        requestedBy: { id: ME },
        recipient: { id: TEAMMATE },
        decidedAt: null,
      });
      expect(state.lead).toBe(BUILDER);
      expect(deps.review.transferBuilder).not.toHaveBeenCalled();
      expect(deps.inbox.deliver).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: RoadmapNotificationKind.ACTIVITY,
          directRecipientIds: [TEAMMATE],
          onlyDirect: true,
          payload: expect.objectContaining({
            sourceKind: 'transfer_requested',
          }),
        }),
      );
      expect(deps.broadcast.emit).toHaveBeenCalledWith(
        expect.objectContaining({ code: CARD, fields: ['transfer'] }),
      );
    });

    it('makes the recipient the builder when they accept, whatever the builder rules say', async () => {
      const { service, deps, state } = build();
      const asked = await service.request(ME, 'card', CARD, {
        kind: 'handover',
        toUserId: TEAMMATE,
      });
      const done = await service.accept(TEAMMATE, asked.id);
      expect(done.status).toBe('accepted');
      expect(done.decidedAt).not.toBeNull();
      expect(deps.review.transferBuilder).toHaveBeenCalledWith(
        TEAMMATE,
        CARD,
        BUILDER,
        TEAMMATE,
      );
      // An Idea-role person can build it: the transfer skips the Builder-role rule.
      expect(state.lead).toBe(TEAMMATE);
      expect(deps.inbox.deliver).toHaveBeenLastCalledWith(
        expect.objectContaining({
          directRecipientIds: [ME],
          payload: expect.objectContaining({ sourceKind: 'transfer_accepted' }),
        }),
      );
    });

    it('refuses a handover to yourself, to the current builder, or to someone without the Idea role', async () => {
      const { service } = build();
      await expect(
        service.request(ME, 'card', CARD, { kind: 'handover', toUserId: ME }),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        service.request(ME, 'card', CARD, {
          kind: 'handover',
          toUserId: BUILDER,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        service.request(ME, 'card', CARD, {
          kind: 'handover',
          toUserId: VIEWER,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        service.request(ME, 'card', CARD, { kind: 'handover' }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('claiming a card', () => {
    it('applies at once when nobody builds it: there is nobody to ask', async () => {
      const { service, deps, state } = build({ lead: null, hasSession: false });
      const view = await service.request(ME, 'card', CARD, { kind: 'claim' });
      expect(view).toMatchObject({
        kind: 'claim',
        status: 'accepted',
        from: null,
        to: { id: ME },
        recipient: null,
      });
      // Through the same path as an accepted transfer: it attaches a plan session if there is none.
      expect(deps.review.transferBuilder).toHaveBeenCalledWith(
        ME,
        CARD,
        null,
        ME,
      );
      expect(state.lead).toBe(ME);
      expect(deps.inbox.deliver).not.toHaveBeenCalled();
    });

    it('asks the current builder, and the claimer builds it once they accept', async () => {
      const { service, state } = build();
      const asked = await service.request(ME, 'card', CARD, { kind: 'claim' });
      expect(asked).toMatchObject({
        status: 'pending',
        recipient: { id: BUILDER },
        to: { id: ME },
      });
      expect(state.lead).toBe(BUILDER);
      await service.accept(BUILDER, asked.id);
      expect(state.lead).toBe(ME);
    });

    it('refuses a claim by the current builder', async () => {
      const { service } = build({ roles: { [BUILDER]: 'builder' } });
      await expect(
        service.request(BUILDER, 'card', CARD, { kind: 'claim' }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('deciding', () => {
    it('lets only the person asked decline, and only the asker cancel', async () => {
      const { service, state } = build();
      const asked = await service.request(ME, 'card', CARD, { kind: 'claim' });
      await expect(service.decline(ME, asked.id)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      await expect(service.accept(ME, asked.id)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      await expect(service.cancel(BUILDER, asked.id)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      const declined = await service.decline(BUILDER, asked.id);
      expect(declined.status).toBe('declined');
      expect(state.lead).toBe(BUILDER);
      // Terminal: nothing reopens a decided request.
      const late = await responseOf(service.accept(BUILDER, asked.id));
      expect(late.status).toBe(409);
      expect(late.body).toMatchObject({ code: 'transfer_closed' });

      const again = await service.request(ME, 'card', CARD, { kind: 'claim' });
      const cancelled = await service.cancel(ME, again.id);
      expect(cancelled.status).toBe('cancelled');
    });

    it('is superseded when the builder changed before it was accepted', async () => {
      const { service, state } = build();
      const asked = await service.request(ME, 'card', CARD, {
        kind: 'handover',
        toUserId: TEAMMATE,
      });
      state.lead = 99;
      const { status, body } = await responseOf(
        service.accept(TEAMMATE, asked.id),
      );
      expect(status).toBe(409);
      expect(body).toMatchObject({ code: 'transfer_superseded' });
      expect(state.lead).toBe(99);
      expect(state.transfers[0].status).toBe('superseded');
    });

    it('is superseded when the compare-and-set loses a race at apply time', async () => {
      const { service, deps, state } = build();
      const asked = await service.request(ME, 'card', CARD, { kind: 'claim' });
      deps.review.transferBuilder.mockResolvedValueOnce(false);
      const { body } = await responseOf(service.accept(BUILDER, asked.id));
      expect(body).toMatchObject({ code: 'transfer_superseded' });
      expect(state.transfers[0].status).toBe('superseded');
    });

    it('goes back to pending when applying fails for another reason', async () => {
      const { service, deps, state } = build();
      const asked = await service.request(ME, 'card', CARD, { kind: 'claim' });
      deps.review.transferBuilder.mockRejectedValueOnce(new Error('boom'));
      await expect(service.accept(BUILDER, asked.id)).rejects.toThrow('boom');
      expect(state.transfers[0].status).toBe('pending');
    });
  });

  describe('the rules for asking', () => {
    it('allows one pending request per card or draft', async () => {
      const { service } = build();
      await service.request(ME, 'card', CARD, { kind: 'claim' });
      const { status, body } = await responseOf(
        service.request(TEAMMATE, 'card', CARD, { kind: 'claim' }),
      );
      expect(status).toBe(409);
      expect(body).toMatchObject({ code: 'transfer_pending' });
    });

    it('turns a race on the unique index into the same 409', async () => {
      const { service, deps } = build();
      await service.request(ME, 'card', CARD, { kind: 'claim' });
      // The pre-check misses the other request; the index still holds.
      const query = deps.dataSource.query.getMockImplementation()!;
      deps.dataSource.query.mockImplementation(
        async (sql: string, p?: any[]) =>
          sql.includes('SELECT id FROM "roadmap_transfers"')
            ? []
            : query(sql, p),
      );
      const { body } = await responseOf(
        service.request(TEAMMATE, 'card', CARD, { kind: 'claim' }),
      );
      expect(body).toMatchObject({ code: 'transfer_pending' });
    });

    it('needs the Idea role (a Viewer is refused), and a card that exists', async () => {
      const { service } = build();
      await expect(
        service.request(VIEWER, 'card', CARD, { kind: 'claim' }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      await expect(
        service.request(ME, 'card', 'OPP-9999', { kind: 'claim' }),
      ).rejects.toBeInstanceOf(NotFoundException);
      await expect(
        service.request(ME, 'card', CARD, { kind: 'take' }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('drafts', () => {
    it('a claim asks the author, who hands authorship over by accepting', async () => {
      const { service, deps, state } = build({ author: BUILDER });
      const asked = await service.request(ME, 'draft', DRAFT, {
        kind: 'claim',
      });
      expect(asked).toMatchObject({
        subject: 'draft',
        code: DRAFT,
        title: 'Draft idea',
        status: 'pending',
        from: { id: BUILDER },
        recipient: { id: BUILDER },
      });
      expect(state.author).toBe(BUILDER);
      await service.accept(BUILDER, asked.id);
      expect(deps.drafts.transferAuthor).toHaveBeenCalledWith(
        DRAFT_SESSION,
        BUILDER,
        ME,
      );
      expect(state.author).toBe(ME);
    });

    it('a handover asks the person it goes to', async () => {
      const { service, state } = build({ author: ME });
      const asked = await service.request(ME, 'draft', DRAFT, {
        kind: 'handover',
        toUserId: TEAMMATE,
      });
      expect(asked.recipient).toEqual({ id: TEAMMATE, name: 'Person 30' });
      await service.accept(TEAMMATE, asked.id);
      expect(state.author).toBe(TEAMMATE);
    });

    it('takes no request while it is being submitted', async () => {
      const { service } = build({ submitting: true });
      const { status, body } = await responseOf(
        service.request(ME, 'draft', DRAFT, { kind: 'claim' }),
      );
      expect(status).toBe(409);
      expect(body).toMatchObject({ code: 'submit_in_progress' });
    });

    it('is superseded when the draft was submitted before it was accepted', async () => {
      const { service, deps } = build();
      const asked = await service.request(ME, 'draft', DRAFT, {
        kind: 'claim',
      });
      deps.drafts.readableDraft.mockRejectedValueOnce(
        new NotFoundException('Draft not found'),
      );
      const { body } = await responseOf(service.accept(BUILDER, asked.id));
      expect(body).toMatchObject({ code: 'transfer_superseded' });
    });
  });

  it('lists my pending requests: waiting on me, and asked by me', async () => {
    const { service } = build();
    const mine = await service.request(ME, 'card', CARD, { kind: 'claim' });
    const forMe = await service.request(BUILDER, 'draft', DRAFT, {
      kind: 'handover',
      toUserId: ME,
    });
    const { incoming, outgoing } = await service.list(ME);
    expect(incoming.map((t) => t.id)).toEqual([forMe.id]);
    expect(outgoing.map((t) => t.id)).toEqual([mine.id]);
  });

  it('lists the team for the picker, to anyone on the Roadmap', async () => {
    const { service } = build();
    await expect(service.people(ME)).resolves.toEqual({
      people: [{ id: TEAMMATE, name: 'Person 30', role: 'idea' }],
    });
    await expect(service.people(OUTSIDER)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });
});
