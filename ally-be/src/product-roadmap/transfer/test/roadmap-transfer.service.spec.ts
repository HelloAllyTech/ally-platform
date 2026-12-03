import {
  BadRequestException,
  ForbiddenException,
  HttpException,
  NotFoundException,
} from '@nestjs/common';
import { RoadmapTransferService } from '../roadmap-transfer.service';

const ME = 7;
const BUILDER = 20;
const TEAMMATE = 30;
const VIEWER = 40;
const OUTSIDER = 50;
const OWNER = 60;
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
    [OWNER]: 'owner',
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

/** A request made before claiming was removed (2026-12-03) and still waiting for an answer. */
const seedPending = (
  state: { transfers: Row[]; seq: number },
  over: Row,
): Row => {
  state.seq += 1;
  const row = {
    id: `00000000-0000-4000-8000-${String(state.seq).padStart(12, '0')}`,
    subject: 'card',
    opportunityId: CARD_ID,
    sessionId: SESSION,
    code: CARD,
    kind: 'handover',
    fromUserId: BUILDER,
    toUserId: TEAMMATE,
    requestedBy: BUILDER,
    recipientId: TEAMMATE,
    status: 'pending',
    createdAt: new Date('2026-12-02T10:00:00Z'),
    decidedAt: null,
    decidedBy: null,
    ...over,
  };
  state.transfers.push(row);
  return row;
};

describe('RoadmapTransferService', () => {
  describe('handing over a card', () => {
    it('changes hands at once when its builder hands it over, asking nobody', async () => {
      const { service, deps, state } = build();
      const view = await service.request(BUILDER, 'card', CARD, {
        kind: 'handover',
        toUserId: TEAMMATE,
      });
      expect(view).toMatchObject({
        subject: 'card',
        code: CARD,
        title: 'Faster check-in',
        kind: 'handover',
        status: 'accepted',
        from: { id: BUILDER, name: `Person ${BUILDER}` },
        to: { id: TEAMMATE },
        requestedBy: { id: BUILDER },
        recipient: null,
      });
      expect(deps.review.transferBuilder).toHaveBeenCalledWith(
        BUILDER,
        CARD,
        BUILDER,
        TEAMMATE,
      );
      // An Idea-role person can build it: the transfer skips the Builder-role rule.
      expect(state.lead).toBe(TEAMMATE);
      expect(deps.inbox.deliver).toHaveBeenCalledWith(
        expect.objectContaining({
          directRecipientIds: [TEAMMATE],
          onlyDirect: true,
          payload: expect.objectContaining({ sourceKind: 'transfer_accepted' }),
        }),
      );
      expect(deps.broadcast.emit).toHaveBeenCalledWith(
        expect.objectContaining({ code: CARD, fields: ['transfer'] }),
      );
    });

    it('refuses anyone but its builder: no one can take it or hand it for them', async () => {
      const { service, deps, state } = build();
      await expect(
        service.request(ME, 'card', CARD, {
          kind: 'handover',
          toUserId: TEAMMATE,
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      // Even an Owner cannot move a card that has a builder.
      await expect(
        service.request(OWNER, 'card', CARD, {
          kind: 'handover',
          toUserId: OWNER,
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(deps.review.transferBuilder).not.toHaveBeenCalled();
      expect(state.lead).toBe(BUILDER);
      expect(state.transfers).toHaveLength(0);
    });

    it('has no claim: it is refused, even by someone who could hand it over', async () => {
      const { service, state } = build();
      await expect(
        service.request(ME, 'card', CARD, { kind: 'claim' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        service.request(BUILDER, 'card', CARD, { kind: 'claim' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        service.request(ME, 'card', CARD, { kind: 'take' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(state.lead).toBe(BUILDER);
    });

    it('refuses a handover to the builder themselves or to someone without the Idea role', async () => {
      const { service } = build();
      await expect(
        service.request(BUILDER, 'card', CARD, {
          kind: 'handover',
          toUserId: BUILDER,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        service.request(BUILDER, 'card', CARD, {
          kind: 'handover',
          toUserId: VIEWER,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        service.request(BUILDER, 'card', CARD, { kind: 'handover' }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('lets an Owner, and only an Owner, give a card nobody builds its first builder', async () => {
      const { service, deps, state } = build({ lead: null, hasSession: false });
      await expect(
        service.request(ME, 'card', CARD, {
          kind: 'handover',
          toUserId: TEAMMATE,
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      const view = await service.request(OWNER, 'card', CARD, {
        kind: 'handover',
        toUserId: TEAMMATE,
      });
      expect(view).toMatchObject({ status: 'accepted', from: null });
      expect(deps.review.transferBuilder).toHaveBeenCalledWith(
        OWNER,
        CARD,
        null,
        TEAMMATE,
      );
      expect(state.lead).toBe(TEAMMATE);
    });

    it('reports a lost race on the builder as a 409 and writes no record', async () => {
      const { service, deps, state } = build();
      deps.review.transferBuilder.mockResolvedValueOnce(false);
      const { status, body } = await responseOf(
        service.request(BUILDER, 'card', CARD, {
          kind: 'handover',
          toUserId: TEAMMATE,
        }),
      );
      expect(status).toBe(409);
      expect(body).toMatchObject({ code: 'transfer_superseded' });
      expect(state.transfers).toHaveLength(0);
    });
  });

  describe('older requests still waiting', () => {
    it('lets only the person asked accept or decline, and only the asker cancel', async () => {
      const { service, state } = build();
      const old = seedPending(state, {});
      await expect(service.decline(ME, old.id)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      await expect(service.accept(ME, old.id)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      await expect(service.cancel(TEAMMATE, old.id)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
      const declined = await service.decline(TEAMMATE, old.id);
      expect(declined.status).toBe('declined');
      expect(state.lead).toBe(BUILDER);
      const late = await responseOf(service.accept(TEAMMATE, old.id));
      expect(late.status).toBe(409);
      expect(late.body).toMatchObject({ code: 'transfer_closed' });

      const again = seedPending(state, {});
      const cancelled = await service.cancel(BUILDER, again.id);
      expect(cancelled.status).toBe('cancelled');
    });

    it('still changes hands when the person asked accepts', async () => {
      const { service, state } = build();
      const old = seedPending(state, {});
      const done = await service.accept(TEAMMATE, old.id);
      expect(done.status).toBe('accepted');
      expect(state.lead).toBe(TEAMMATE);
    });

    it('is superseded when the builder changed before it was accepted', async () => {
      const { service, state } = build();
      const old = seedPending(state, {});
      state.lead = 99;
      const { status, body } = await responseOf(
        service.accept(TEAMMATE, old.id),
      );
      expect(status).toBe(409);
      expect(body).toMatchObject({ code: 'transfer_superseded' });
      expect(state.lead).toBe(99);
      expect(state.transfers[0].status).toBe('superseded');
    });

    it('goes back to pending when applying fails for another reason', async () => {
      const { service, deps, state } = build();
      const old = seedPending(state, {});
      deps.review.transferBuilder.mockRejectedValueOnce(new Error('boom'));
      await expect(service.accept(TEAMMATE, old.id)).rejects.toThrow('boom');
      expect(state.transfers[0].status).toBe('pending');
    });

    it('blocks a new handover until the waiting one is closed', async () => {
      const { service, state } = build();
      seedPending(state, {});
      const { status, body } = await responseOf(
        service.request(BUILDER, 'card', CARD, {
          kind: 'handover',
          toUserId: OWNER,
        }),
      );
      expect(status).toBe(409);
      expect(body).toMatchObject({ code: 'transfer_pending' });
    });
  });

  describe('the rules for asking', () => {
    it('needs the Idea role (a Viewer is refused), and a card that exists', async () => {
      const { service } = build();
      await expect(
        service.request(VIEWER, 'card', CARD, {
          kind: 'handover',
          toUserId: TEAMMATE,
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      await expect(
        service.request(BUILDER, 'card', 'OPP-9999', {
          kind: 'handover',
          toUserId: TEAMMATE,
        }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('drafts', () => {
    it('lets its author hand it over at once, and nobody else', async () => {
      const { service, deps, state } = build({ author: ME });
      await expect(
        service.request(TEAMMATE, 'draft', DRAFT, {
          kind: 'handover',
          toUserId: TEAMMATE,
        }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      await expect(
        service.request(TEAMMATE, 'draft', DRAFT, { kind: 'claim' }),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(state.author).toBe(ME);

      const view = await service.request(ME, 'draft', DRAFT, {
        kind: 'handover',
        toUserId: TEAMMATE,
      });
      expect(view).toMatchObject({
        subject: 'draft',
        code: DRAFT,
        title: 'Draft idea',
        status: 'accepted',
        from: { id: ME },
        to: { id: TEAMMATE },
        recipient: null,
      });
      expect(deps.drafts.transferAuthor).toHaveBeenCalledWith(
        DRAFT_SESSION,
        ME,
        TEAMMATE,
      );
      expect(state.author).toBe(TEAMMATE);
    });

    it('takes no request while it is being submitted', async () => {
      const { service } = build({ submitting: true, author: ME });
      const { status, body } = await responseOf(
        service.request(ME, 'draft', DRAFT, {
          kind: 'handover',
          toUserId: TEAMMATE,
        }),
      );
      expect(status).toBe(409);
      expect(body).toMatchObject({ code: 'submit_in_progress' });
    });
  });

  it('lists my pending requests: waiting on me, and asked by me', async () => {
    const { service, state } = build();
    const mine = seedPending(state, { requestedBy: ME, recipientId: BUILDER });
    const forMe = seedPending(state, {
      subject: 'draft',
      code: DRAFT,
      sessionId: DRAFT_SESSION,
      opportunityId: null,
      recipientId: ME,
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
