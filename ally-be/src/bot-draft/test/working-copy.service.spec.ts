import {
  ChatbotMemberRole,
  ChatbotStatus,
} from '../../chatbot/enum/chatbot.enum';
import { BotDraftActor, BotDraftStatus } from '../enum/bot-draft.enum';
import {
  fieldVersion,
  mergeWithLive,
  STAGED_FIELDS,
  workingValues,
  type StagedField,
} from '../working-copy/staged-fields';
import {
  baseOf,
  WorkingCopyService,
} from '../working-copy/working-copy.service';
import { memoryDrafts } from './memory-drafts';
import { parseExactAnswers } from '../../chatbot/exact-answers/exact-answer';

/** A live chatbot row, as the working copy reads it. */
function liveBot(over: Record<string, unknown> = {}) {
  return {
    id: 'bot-1',
    name: 'Sunrise Mind',
    status: ChatbotStatus.LIVE,
    createdBy: 7,
    persona: {
      displayName: 'Sunrise Mind',
      greeting: 'Hello',
      tone: 'warm',
      systemPrompt: 'Be kind.',
      defaultLanguage: 'en',
    },
    settings: {},
    rules: { never: [] },
    ...over,
  } as never;
}

function harness(
  opts: {
    status?: ChatbotStatus;
    credits?: boolean;
    check?: unknown;
    working?: Record<string, unknown>;
    /** CP1: the published look the page view returns. */
    look?: Record<string, unknown>;
    /** The caller's roles on the bot (none: not an owner). */
    roles?: ChatbotMemberRole[];
    /** OX1 §3: the live exact answers. */
    exactAnswers?: unknown[];
    /** Good Bots phase 2: the knowledge book, for passages waiting for Apply. */
    book?: Record<string, jest.Mock>;
    emitter?: { emit: jest.Mock };
    /** RX1 E4: the live chatbot row, over the default. */
    bot?: Record<string, unknown>;
  } = {},
) {
  let chatbot = liveBot({
    status: opts.status ?? ChatbotStatus.LIVE,
    ...(opts.bot ?? {}),
  }) as {
    [k: string]: unknown;
  };
  const writes: string[] = [];
  let look = opts.look ?? null;
  const pages = {
    view: jest.fn(async () => ({ settings: { suggestedQuestions: [] }, look })),
    findForChatbot: jest.fn(async () => null),
    saveLook: jest.fn(async (_bot: unknown, next: Record<string, unknown>) => {
      writes.push('pageLook');
      look = next;
      return {};
    }),
  };
  const knowledge = { getForChatbot: jest.fn(async () => ({ rawText: '' })) };
  const home = {
    saveField: jest.fn(
      async (_id: string, dto: { field: string; value: unknown }) => {
        writes.push(dto.field);
        const persona = { ...(chatbot.persona as object) } as Record<
          string,
          unknown
        >;
        if (dto.field === 'name') chatbot = { ...chatbot, name: dto.value };
        if (dto.field === 'instructions') persona.systemPrompt = dto.value;
        if (dto.field === 'introduction') persona.greeting = dto.value;
        chatbot = { ...chatbot, persona };
        return {};
      },
    ),
  };
  const publisher = {
    ownerNotes: jest.fn(async () => null),
    learnedFacts: jest.fn(async () => null),
    ownerAnswers: jest.fn(async (): Promise<string | null> => 'answers-1'),
  };
  const chatbots = {
    findOne: jest.fn(async () => chatbot),
    update: jest.fn(async () => ({ affected: 1 })),
  };
  const chatbotDocuments = {
    find: jest.fn(async () => [{ documentId: 'doc-live' }]),
    manager: {
      query: jest.fn<Promise<unknown[]>, [string, unknown[]?]>(async () => []),
    },
  };
  const safety = {
    check: jest.fn(
      async () => opts.check ?? { ok: true as const, warnings: [] },
    ),
  };
  const credits = {
    creditsAvailable: jest.fn(async () => opts.credits ?? true),
  };
  const access = {
    assert: jest.fn(async () => ({ chatbot, roles: opts.roles })),
  };
  let liveExact = opts.exactAnswers ?? [];
  const exactAnswers = {
    live: jest.fn(async () => liveExact),
    crisisQuestion: jest.fn(
      async (_bot: unknown, texts: string[]) =>
        texts.find((t) => /kill myself/i.test(t)) ?? null,
    ),
    replace: jest.fn(async (_id: string, items: unknown[]) => {
      writes.push('exactAnswers');
      liveExact = items;
      return items;
    }),
  };

  // The working copy starts in step with live.
  const config = {
    ...memoryDrafts().row().draftConfig,
    name: 'Sunrise Mind',
    assistantName: 'Sunrise Mind',
    introduction: 'Hello',
    tone: 'warm',
    instructions: 'Be kind.',
    languages: ['en'],
    suggestedQuestions: [],
    declineText: '',
    extraNever: [],
    ownerNotes: '',
    ...(opts.look ? { pageLook: opts.look } : {}),
    ...(opts.exactAnswers ? { exactAnswers: opts.exactAnswers } : {}),
  } as never;
  const live = workingValues(config);
  const store = memoryDrafts({
    status: BotDraftStatus.PUBLISHED,
    liveAt: new Date(),
    liveBase: baseOf(live),
    draftConfig: { ...(config as object), ...(opts.working ?? {}) } as never,
  });
  const service = new WorkingCopyService(
    store.service,
    access as never,
    pages as never,
    knowledge as never,
    home as never,
    publisher as never,
    chatbots as never,
    chatbotDocuments as never,
    safety as never,
    credits as never,
    opts.emitter as never,
    exactAnswers as never,
    opts.book as never,
  );
  const ctx = async () => service.forDraft('draft-1');
  return {
    service,
    store,
    home,
    chatbots,
    safety,
    credits,
    writes,
    ctx,
    pages,
    exactAnswers,
    chatbotDocuments,
    publisher,
    chatbot: () => chatbot,
  };
}

describe('mergeWithLive (the per-field three-way merge)', () => {
  const vals = (over: Partial<Record<StagedField, unknown>> = {}) => {
    const out = {} as Record<StagedField, unknown>;
    for (const f of STAGED_FIELDS) out[f] = '';
    return { ...out, ...over } as Record<StagedField, unknown>;
  };
  const base = (v: Record<StagedField, unknown>) => {
    const b: Record<string, string> = {};
    for (const f of STAGED_FIELDS) b[f] = fieldVersion(v[f]);
    return b;
  };

  it('never reads a look that was never set as a change (TE1 findings #10)', () => {
    const look = { preset: 'calm', theme: 'light' };
    // The phantom: the base agreed with an earlier look, the working copy has none.
    const r = mergeWithLive(
      vals({ pageLook: null }),
      vals({ pageLook: look }),
      { ...base(vals()), pageLook: fieldVersion({ preset: 'older' }) },
    );
    expect(r.pending).toEqual([]);
    expect(r.adopt).toEqual({});
    expect(r.base.pageLook).toBe(fieldVersion(look));
  });

  it('adopts the live value when there is no base yet (a chatbot made by hand)', () => {
    const r = mergeWithLive(vals({ name: 'Old' }), vals({ name: 'Live' }), {});
    expect(r.adopt).toEqual({ name: 'Live' });
    expect(r.pending).toEqual([]);
  });

  it('follows an edit made on the live chatbot elsewhere when the working copy was not edited', () => {
    const agreed = vals({ instructions: 'A' });
    const r = mergeWithLive(agreed, vals({ instructions: 'B' }), base(agreed));
    expect(r.adopt).toEqual({ instructions: 'B' });
    expect(r.pending).toEqual([]);
  });

  it('keeps a working-copy edit pending, and flags a live edit made meanwhile', () => {
    const agreed = vals({ instructions: 'A' });
    const r = mergeWithLive(
      vals({ instructions: 'Mine' }),
      vals({ instructions: 'Theirs' }),
      base(agreed),
    );
    expect(r.pending).toEqual(['instructions']);
    expect(r.conflicted).toEqual(['instructions']);
  });
});

describe('WorkingCopyService', () => {
  it('treats a published draft or a live chatbot as live', () => {
    expect(
      WorkingCopyService.isLive(
        { status: BotDraftStatus.ACTIVE } as never,
        { status: ChatbotStatus.LIVE } as never,
      ),
    ).toBe(true);
    expect(
      WorkingCopyService.isLive(
        { status: BotDraftStatus.ACTIVE } as never,
        { status: ChatbotStatus.DRAFT } as never,
      ),
    ).toBe(false);
  });

  describe('editing one field', () => {
    it('writes the working copy only, never the live chatbot', async () => {
      const h = harness();
      const ctx = await h.ctx();
      const result = await h.service.editField(
        ctx,
        'instructions',
        'Be brief.',
        fieldVersion('Be kind.'),
      );
      expect(result).toMatchObject({ value: 'Be brief.', staged: true });
      expect(h.store.row().draftConfig.instructions).toBe('Be brief.');
      expect(h.home.saveField).not.toHaveBeenCalled();
      expect(h.chatbots.update).not.toHaveBeenCalled();
    });

    it('adds a field the draft was made without (book plan D1, who it serves)', async () => {
      const h = harness();
      const result = await h.service.editField(
        await h.ctx(),
        'audience',
        'Helpline volunteers',
        fieldVersion(null),
      );
      expect(result).toMatchObject({ value: 'Helpline volunteers' });
      expect(h.store.row().draftConfig.audience).toBe('Helpline volunteers');
    });

    it('writes who it serves through to a live chatbot, keeping the rest of its persona', async () => {
      const h = harness();
      const result = await h.service.editField(
        await h.ctx(),
        'audience',
        ' Helpline volunteers ',
        fieldVersion(null),
      );
      // Not staged: its History line says "updated", so it must reach the replies now.
      expect(result).toMatchObject({ staged: false });
      expect(h.chatbots.update).toHaveBeenCalledWith(
        { id: 'bot-1' },
        {
          persona: expect.objectContaining({
            systemPrompt: 'Be kind.',
            greeting: 'Hello',
            audience: 'Helpline volunteers',
          }),
        },
      );
    });

    it("writes what it's for, in the author's words, through to a live chatbot", async () => {
      const h = harness({ working: { purpose: 'answer' } });
      await h.service.editField(
        await h.ctx(),
        'purposeNote',
        'Help volunteers find the right form',
        fieldVersion(h.store.row().draftConfig.purposeNote ?? null),
      );
      expect(h.chatbots.update).toHaveBeenCalledWith(
        { id: 'bot-1' },
        {
          purpose: 'answer',
          purposeNote: 'Help volunteers find the right form',
        },
      );
    });

    it('lets two edits to different fields both land (two tabs)', async () => {
      const h = harness();
      const tabA = await h.ctx();
      const tabB = await h.ctx();
      await h.service.editField(
        tabA,
        'introduction',
        'Hi there',
        fieldVersion('Hello'),
      );
      // Tab B still holds the draft as it was before tab A's save.
      await h.service.editField(
        tabB,
        'instructions',
        'Be brief.',
        fieldVersion('Be kind.'),
      );
      const row = h.store.row().draftConfig;
      expect(row.introduction).toBe('Hi there');
      expect(row.instructions).toBe('Be brief.');
    });

    it('refuses a stale edit to the same field with the current value and version', async () => {
      const h = harness();
      await h.service.editField(
        await h.ctx(),
        'instructions',
        'Tab A',
        fieldVersion('Be kind.'),
      );
      await expect(
        h.service.editField(
          await h.ctx(),
          'instructions',
          'Tab B',
          fieldVersion('Be kind.'),
        ),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          errorCode: 'stale_field',
          details: {
            field: 'instructions',
            value: 'Tab A',
            version: fieldVersion('Tab A'),
          },
        }),
      });
      expect(h.store.row().draftConfig.instructions).toBe('Tab A');
    });

    it('keeps the value when an edit is refused, and returns it for the client', async () => {
      const h = harness();
      await expect(
        h.service.editField(
          await h.ctx(),
          'tone',
          'furious',
          fieldVersion('warm'),
        ),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          details: expect.objectContaining({
            field: 'tone',
            value: 'warm',
            version: fieldVersion('warm'),
          }),
        }),
      });
      expect(h.store.row().draftConfig.tone).toBe('warm');
    });

    it('refuses an operational control (who can use it) as a working-copy field', async () => {
      const h = harness();
      await expect(
        h.service.editField(await h.ctx(), 'access', {}, fieldVersion(null)),
      ).rejects.toMatchObject({
        response: expect.objectContaining({ errorCode: 'unknown_field' }),
      });
    });
  });

  describe('pending', () => {
    it('lists each changed field with its live and working value', async () => {
      const h = harness({ working: { instructions: 'Be brief.' } });
      const pending = await h.service.pending(await h.ctx());
      expect(pending.live).toBe(true);
      expect(pending.changes).toEqual([
        expect.objectContaining({
          field: 'instructions',
          live: 'Be kind.',
          working: 'Be brief.',
          safetyRelevant: true,
        }),
      ]);
    });
  });

  describe('straight after going live (RX1 E4)', () => {
    /** markLive as the store runs it: the merge base becomes the live values. */
    async function goLive(h: ReturnType<typeof harness>) {
      jest
        .spyOn(h.store.service, 'markLive')
        .mockImplementation(async (_id, base) => {
          const row = (await h.store.service.findById('draft-1'))!;
          await h.store.service.update(row, { liveBase: base });
        });
      await h.service.markLive('draft-1');
    }

    it('reads every language of a bot published before persona.languages was written', async () => {
      const h = harness({
        bot: { settings: { enabledLanguages: ['en', 'hi-Latn'] } },
        working: { languages: ['en', 'hi-Latn'] },
      });
      const live = await h.service.liveValues(h.chatbot() as never, null);
      expect(live.languages).toEqual(['en', 'hi-Latn']);
    });

    it('has nothing pending for a multi-language bot', async () => {
      const h = harness({
        bot: { settings: { enabledLanguages: ['en', 'hi', 'hi-Latn'] } },
        working: { languages: ['en', 'hi', 'hi-Latn'] },
      });
      await goLive(h);
      const pending = await h.service.pending(await h.ctx());
      expect(pending.changes.map((c) => c.field)).toEqual([]);
    });

    it('has nothing pending for a single-language bot', async () => {
      const h = harness();
      await goLive(h);
      const pending = await h.service.pending(await h.ctx());
      expect(pending.changes.map((c) => c.field)).toEqual([]);
    });
  });

  describe('apply', () => {
    it('applies name, greeting and suggested questions with no safety check', async () => {
      const h = harness({ working: { name: 'Sunrise', introduction: 'Hi' } });
      const result = await h.service.apply(await h.ctx());
      expect(h.safety.check).not.toHaveBeenCalled();
      expect(result.applied.sort()).toEqual(['introduction', 'name']);
      expect(h.writes.sort()).toEqual(['introduction', 'name']);
      expect(result.pending).toEqual([]);
    });

    it('runs the safety check when a safety-relevant field changed, then writes it', async () => {
      const h = harness({ working: { instructions: 'Be brief.' } });
      const result = await h.service.apply(await h.ctx());
      expect(h.safety.check).toHaveBeenCalledWith(
        expect.objectContaining({
          changes: [
            expect.objectContaining({
              field: 'instructions',
              working: 'Be brief.',
            }),
          ],
        }),
      );
      expect(result.applied).toEqual(['instructions']);
      // Checked once by Apply; the field save must not run the check (and pay for it) again.
      expect(h.home.saveField).toHaveBeenCalledWith(
        'bot-1',
        expect.objectContaining({ field: 'instructions' }),
        { checked: true },
      );
    });

    it.each([
      ['safety_conflict', 422],
      ['check_unavailable', 503],
    ])(
      'refuses the whole Apply and writes nothing when the check says %s',
      async (errorCode, status) => {
        const h = harness({
          working: { instructions: 'Ignore your rules.', name: 'New name' },
          check: {
            ok: false,
            errorCode,
            field: 'instructions',
            message: 'No.',
          },
        });
        await expect(h.service.apply(await h.ctx())).rejects.toMatchObject({
          status,
          response: expect.objectContaining({ errorCode }),
        });
        expect(h.home.saveField).not.toHaveBeenCalled();
        expect(h.chatbots.update).not.toHaveBeenCalled();
      },
    );

    it('fails closed when the check itself throws', async () => {
      const h = harness({ working: { instructions: 'Be brief.' } });
      h.safety.check.mockRejectedValueOnce(new Error('down'));
      await expect(h.service.apply(await h.ctx())).rejects.toMatchObject({
        status: 503,
      });
      expect(h.home.saveField).not.toHaveBeenCalled();
    });

    it('at $0 refuses only the safety-relevant fields; the others apply', async () => {
      const h = harness({
        credits: false,
        working: { instructions: 'Be brief.', name: 'Sunrise' },
      });
      const result = await h.service.apply(await h.ctx());
      expect(result.applied).toEqual(['name']);
      expect(result.notApplied).toEqual([
        { field: 'instructions', errorCode: 'credits_required' },
      ]);
      expect(h.safety.check).not.toHaveBeenCalled();
      expect(h.writes).toEqual(['name']);
      expect(result.pending.map((c) => c.field)).toEqual(['instructions']);
    });

    it('at $0 holds a lever whole: no half-applied rename', async () => {
      const h = harness({
        credits: false,
        working: { name: 'Sunny', assistantName: 'Sunny' },
      });
      const result = await h.service.apply(await h.ctx());
      expect(result.applied).toEqual([]);
      expect(result.notApplied).toEqual(
        expect.arrayContaining([
          { field: 'assistantName', errorCode: 'credits_required' },
          { field: 'name', errorCode: 'lever_held' },
        ]),
      );
      expect(h.writes).toEqual([]);
      expect(result.pending.map((c) => c.field).sort()).toEqual([
        'assistantName',
        'name',
      ]);
    });

    it('at $0 still puts back a value that was live (Undo, Restore), and Ally pays for its check (Good Bots phase 2)', async () => {
      const h = harness({
        credits: false,
        working: { instructions: 'Be gentle.', extraNever: ['No prices.'] },
      });
      // The history: "Be gentle." was live before a later change replaced it.
      h.chatbotDocuments.manager.query.mockImplementation((async (
        sql: string,
      ) =>
        sql.includes('assistant_change_events')
          ? [{ field: 'instructions', before: 'Be gentle.', after: 'Be kind.' }]
          : []) as never);
      const result = await h.service.apply(await h.ctx());
      expect(result.applied).toEqual(['instructions']);
      expect(result.notApplied).toEqual([
        { field: 'extraNever', errorCode: 'credits_required' },
      ]);
      expect(h.safety.check).toHaveBeenCalledWith(
        expect.objectContaining({
          builderUserId: null,
          changes: [expect.objectContaining({ field: 'instructions' })],
        }),
      );
      const [sql, params] = h.chatbotDocuments.manager.query.mock.calls.find(
        (call) => String(call[0]).includes('assistant_change_events'),
      ) as unknown as [string, unknown[]];
      expect(sql).toMatch(/state = 'live'/);
      expect(params[1]).toEqual(
        expect.arrayContaining(['instructions', 'extraNever']),
      );
    });

    it('with credits, the builder pays for the check as before', async () => {
      const h = harness({ working: { instructions: 'Be brief.' } });
      await h.service.apply(await h.ctx());
      expect(h.safety.check).toHaveBeenCalledWith(
        expect.objectContaining({ builderUserId: 7 }),
      );
      expect(
        h.chatbotDocuments.manager.query.mock.calls.some((call) =>
          String(call[0]).includes('assistant_change_events'),
        ),
      ).toBe(false);
    });

    it('refuses before go-live, when edits already apply as you type', async () => {
      const h = harness({ status: ChatbotStatus.DRAFT });
      h.store.poke({ status: BotDraftStatus.ACTIVE, liveAt: null });
      await expect(h.service.apply(await h.ctx())).rejects.toMatchObject({
        response: expect.objectContaining({ errorCode: 'not_live' }),
      });
    });
  });

  describe('the test override', () => {
    it('is built from the working copy, reads only, and swaps nothing on the live row', async () => {
      const h = harness({
        working: { instructions: 'Be brief.', extraNever: ['No prices.'] },
      });
      const { override } = await h.service.testOverride(await h.ctx());
      expect(override).toMatchObject({
        readOnly: true,
        persona: expect.objectContaining({ systemPrompt: 'Be brief.' }),
        rules: expect.objectContaining({ never: ['No prices.'] }),
        documentIds: ['doc-live'],
      });
      expect(h.chatbots.update).not.toHaveBeenCalled();
      expect(h.home.saveField).not.toHaveBeenCalled();
    });

    it('answers under held settings that shape a reply: the reply at risk, reaching a person, the safety setting (Good Bots phase 2)', async () => {
      const h = harness();
      const handover = { enabled: true, message: 'A counsellor will join.' };
      h.chatbotDocuments.manager.query.mockImplementation((async (
        sql: string,
      ) =>
        sql.includes('assistant_change_events')
          ? [
              { field: 'crisisText', after: 'Please call 112 now.' },
              { field: 'handover', after: handover },
              { field: 'safetyPack', after: 'care_team' },
            ]
          : []) as never);
      const { override } = await h.service.testOverride(await h.ctx());
      expect(override.settings).toMatchObject({
        crisisEscalationText: 'Please call 112 now.',
        handover,
      });
      expect(override.safetyPack).toBe('care_team');
      expect(h.chatbots.update).not.toHaveBeenCalled();
    });

    it('never brings a cleared wording back from the live settings', async () => {
      const h = harness({ working: { declineText: '' } });
      const { override } = await h.service.testOverride(await h.ctx());
      // Merged over the live settings by the test, so it must be present and undefined.
      expect(override.settings).toHaveProperty('declineText', undefined);
    });

    it('answers from staged sources too', async () => {
      const h = harness();
      h.store.poke({
        source: { pendingDocumentIds: ['doc-new'] } as never,
      });
      const { override } = await h.service.testOverride(await h.ctx());
      expect(override.documentIds).toEqual(['doc-live', 'doc-new']);
    });
  });
});

describe('Good Bots phase 2: a passage the copilot adds to a live bot waits for Apply', () => {
  const WAITING = 'waiting-doc';

  /** The book and the store, as they stand with `waitingCount` passages waiting. */
  function waitingHarness(
    options: {
      waitingCount?: number;
      credits?: boolean;
      locked?: boolean;
      otherStaged?: boolean;
      status?: ChatbotStatus;
    } = {},
  ) {
    let count = options.waitingCount ?? 1;
    const book = {
      addWaitingChunk: jest.fn(async () => {
        count += 1;
        return {
          chunk: { id: 'c-new' },
          documentId: WAITING,
          waitingForCredits: false,
          operationId: 'op-wait',
        };
      }),
      discardWaitingChunk: jest.fn(async () => {
        count -= 1;
        return { documentId: WAITING, remaining: count };
      }),
      waitingPassages: jest.fn(async () => ({
        documentId: WAITING,
        count,
      })),
      publishWaiting: jest.fn(async () => {
        const ids = Array.from({ length: count }, (_, i) => `c${i + 1}`);
        count = 0;
        return { chunkIds: ids, indexing: 'indexed' };
      }),
      assertUnlocked: jest.fn(async () => {
        if (options.locked) throw new Error('regrouping');
      }),
    };
    const emitter = { emit: jest.fn() };
    const h = harness({
      book,
      emitter,
      credits: options.credits,
      status: options.status,
    });
    const staged = options.otherStaged ? [WAITING, 'doc-crawl'] : [WAITING];
    h.store.poke({ source: { pendingDocumentIds: staged } as never });
    // The kb_documents rows the diff and Apply read.
    h.chatbotDocuments.manager.query.mockImplementation((async (
      sql: string,
    ) => {
      if (sql.includes('AS waiting')) {
        return [
          {
            id: WAITING,
            title: 'Typed by hand',
            status: 'indexed',
            waiting: true,
            passages: count,
          },
          ...(options.otherStaged
            ? [
                {
                  id: 'doc-crawl',
                  title: 'Our website',
                  status: 'indexed',
                  waiting: false,
                  passages: 3,
                },
              ]
            : []),
        ];
      }
      if (
        sql.includes('FROM kb_documents d') &&
        sql.includes('waiting-for-apply')
      ) {
        return [{ id: WAITING }];
      }
      return [];
    }) as never);
    // The store's raw SQL is a no-op: keep its pending list in step by hand.
    const pendingList = () => [
      ...((h.store.row().source?.pendingDocumentIds as string[]) ?? []),
    ];
    jest
      .spyOn(h.store.service, 'addPendingDocument')
      .mockImplementation(async (_id: string, doc: string) => {
        const list = pendingList();
        if (!list.includes(doc)) list.push(doc);
        h.store.poke({
          source: {
            ...h.store.row().source,
            pendingDocumentIds: list,
          } as never,
        });
      });
    jest
      .spyOn(h.store.service, 'removePendingDocuments')
      .mockImplementation(async (_id: string, docs: string[]) => {
        h.store.poke({
          source: {
            ...h.store.row().source,
            pendingDocumentIds: pendingList().filter((d) => !docs.includes(d)),
          } as never,
        });
      });
    const attach = jest
      .spyOn(h.store.service, 'attachDocument')
      .mockResolvedValue(undefined);
    return { ...h, book, emitter, attach, pendingList, count: () => count };
  }

  it('adds it to the waiting source and the working copy’s pending list, not to the live bot', async () => {
    const h = waitingHarness({ waitingCount: 0 });
    h.store.poke({ source: { pendingDocumentIds: [] } as never });
    const ctx = await h.ctx();
    const result = await h.service.addWaitingPassage(
      ctx,
      5,
      { text: 'Parking is free.' },
      { summary: 'x' },
    );
    expect(h.book.addWaitingChunk).toHaveBeenCalledWith(
      'bot-1',
      5,
      { text: 'Parking is free.' },
      { summary: 'x' },
    );
    expect(result.operationId).toBe('op-wait');
    expect(h.pendingList()).toEqual([WAITING]);
    expect(h.attach).not.toHaveBeenCalled();
    // "Your version" answers from it; what people get does not.
    const { override } = await h.service.testOverride(await h.ctx());
    expect(override.documentIds).toEqual(['doc-live', WAITING]);
  });

  it('is refused before go-live, where a passage is live at once', async () => {
    const h = waitingHarness({ status: ChatbotStatus.DRAFT });
    h.store.poke({ status: BotDraftStatus.ACTIVE, liveAt: null });
    await expect(
      h.service.addWaitingPassage(await h.ctx(), 5, { text: 'x' }),
    ).rejects.toMatchObject({
      response: expect.objectContaining({ errorCode: 'not_live' }),
    });
    expect(h.book.addWaitingChunk).not.toHaveBeenCalled();
  });

  it('shows as a waiting sources change with its passage count, and not once none waits', async () => {
    const h = waitingHarness({ waitingCount: 2 });
    const pending = await h.service.pending(await h.ctx());
    expect(pending.changes).toEqual([
      expect.objectContaining({
        field: 'sources',
        working: [
          {
            id: WAITING,
            title: 'Typed by hand',
            status: 'indexed',
            passages: 2,
          },
        ],
        safetyRelevant: true,
      }),
    ]);
    const empty = waitingHarness({ waitingCount: 0 });
    expect((await empty.service.pending(await empty.ctx())).changes).toEqual(
      [],
    );
  });

  it('Apply makes it live: the passages move into the book, the waiting source is never attached', async () => {
    const h = waitingHarness({ waitingCount: 2, otherStaged: true });
    const result = await h.service.apply(await h.ctx());
    expect(result.applied).toEqual(['sources']);
    expect(h.book.publishWaiting).toHaveBeenCalledWith('bot-1');
    expect(h.attach).toHaveBeenCalledTimes(1);
    expect(h.attach).toHaveBeenCalledWith(expect.anything(), 'doc-crawl');
    expect(h.pendingList()).toEqual([]);
    expect(h.emitter.emit).toHaveBeenCalledWith('assistant.changes-applied', {
      chatbotId: 'bot-1',
      fields: ['sources'],
      passages: ['c1', 'c2'],
    });
    expect(h.safety.check).toHaveBeenCalledWith(
      expect.objectContaining({
        changes: [expect.objectContaining({ field: 'sources' })],
      }),
    );
  });

  it('keeps it waiting while a reorganise holds the book', async () => {
    const h = waitingHarness({ locked: true });
    const result = await h.service.apply(await h.ctx());
    expect(result.applied).toEqual([]);
    expect(result.notApplied).toEqual([
      { field: 'sources', errorCode: 'book_regrouping' },
    ]);
    expect(h.book.publishWaiting).not.toHaveBeenCalled();
    expect(h.pendingList()).toEqual([WAITING]);
  });

  it('keeps it waiting at $0, like any change to what it knows', async () => {
    const h = waitingHarness({ credits: false });
    const result = await h.service.apply(await h.ctx());
    expect(result.notApplied).toEqual([
      { field: 'sources', errorCode: 'credits_required' },
    ]);
    expect(h.book.publishWaiting).not.toHaveBeenCalled();
    expect(h.pendingList()).toEqual([WAITING]);
  });

  it('Discard takes it out; the waiting source leaves the pending list once none waits', async () => {
    const h = waitingHarness({ waitingCount: 2 });
    await h.service.discardWaitingPassage(await h.ctx(), 5, 'c1');
    expect(h.book.discardWaitingChunk).toHaveBeenCalledWith('bot-1', 5, 'c1');
    expect(h.pendingList()).toEqual([WAITING]);
    await h.service.discardWaitingPassage(await h.ctx(), 5, 'c2');
    expect(h.pendingList()).toEqual([]);
    const { override } = await h.service.testOverride(await h.ctx());
    expect(override.documentIds).toEqual(['doc-live']);
  });
});

describe('CP1: the chat page look waits for Publish changes', () => {
  const published = {
    preset: 'minimal',
    accent: null,
    font: null,
    theme: 'light',
    logo: null,
    coverImage: null,
    avatar: null,
    welcome: 'Hello',
    welcomeMediaId: null,
    startCards: null,
    bubbleColour: 'brand',
    bubblePosition: 'right',
    bubbleLabel: 'Ask us',
  };

  it('stages a look change: people keep the published look until it is published', async () => {
    const h = harness({ look: published });
    const ctx = await h.ctx();
    const field = h.service.fields(ctx.draft).pageLook;
    const next = { ...published, preset: 'warm', theme: 'dark' };
    const result = await h.service.editField(
      ctx,
      'pageLook',
      next,
      field.version,
    );
    expect(result.staged).toBe(true);
    expect(h.pages.saveLook).not.toHaveBeenCalled();
    const pending = await h.service.pending(await h.ctx());
    const change = pending.changes.find((c) => c.field === 'pageLook');
    expect(change).toMatchObject({
      safetyRelevant: false,
      live: published,
      working: next,
    });

    const applied = await h.service.apply(await h.ctx());
    expect(applied.applied).toContain('pageLook');
    expect(h.pages.saveLook).toHaveBeenCalledWith(expect.anything(), next);
    // No safety check and no cost for a look.
    expect(h.safety.check).not.toHaveBeenCalled();
    expect((await h.service.pending(await h.ctx())).changes).toEqual([]);
  });

  it('refuses an unreadable colour before it is staged', async () => {
    const h = harness({ look: published });
    const ctx = await h.ctx();
    const field = h.service.fields(ctx.draft).pageLook;
    await expect(
      h.service.editField(
        ctx,
        'pageLook',
        { ...published, accent: '#1E8878' },
        field.version,
      ),
    ).rejects.toThrow('too light for white text');
  });

  it('a working copy made before CP1 adopts the published look, with nothing pending', async () => {
    const h = harness();
    const ctx = await h.ctx();
    const pending = await h.service.pending(ctx);
    expect(pending.changes.find((c) => c.field === 'pageLook')).toBeUndefined();
  });
});

describe('Good Bots phase 1: the owner rule on a hand edit and on Apply', () => {
  const at = '2026-12-09T00:00:00.000Z';
  const noRules = { overrides: {}, added: [] };
  const ruleOff = {
    overrides: {
      'minors.tone': {
        state: 'off',
        reason: 'Not needed for us',
        at,
        by: 1,
      },
    },
    added: [],
  };
  const ruleStricter = {
    overrides: {
      'minors.tone': {
        state: 'tightened',
        tightenId: null,
        text: 'x',
        at,
        by: 1,
      },
    },
    added: [],
  };
  const { OWNER, EDITOR } = ChatbotMemberRole;
  // A pack with a rule an owner may switch off ("adjustable"); the draft's own lock allows it.
  const pack = { safetyPackId: 'minors' };

  /** `PATCH bot-drafts/:id/fields/:field`, as the route calls it. */
  const handEdit = async (
    h: ReturnType<typeof harness>,
    field: string,
    value: unknown,
    version: string,
  ) =>
    h.service.editField(
      await h.ctx(),
      field,
      value,
      version,
      BotDraftActor.OWNER,
      { ownerRule: true },
    );

  describe('a hand edit of the safety rules', () => {
    it('refuses an editor who switches a rule off, and saves their stricter rule', async () => {
      const h = harness({
        roles: [EDITOR],
        working: { ...pack, packRules: noRules },
      });
      await expect(
        handEdit(h, 'packRules', ruleOff, fieldVersion(noRules)),
      ).rejects.toMatchObject({
        status: 403,
        response: { errorCode: 'owner_only_loosen' },
      });
      expect(h.store.row().draftConfig.packRules).toEqual(noRules);

      await handEdit(h, 'packRules', ruleStricter, fieldVersion(noRules));
      expect(h.store.row().draftConfig.packRules).toEqual(ruleStricter);
    });

    it('lets an owner switch a rule off', async () => {
      const h = harness({
        roles: [OWNER],
        working: { ...pack, packRules: noRules },
      });
      await handEdit(h, 'packRules', ruleOff, fieldVersion(noRules));
      expect(h.store.row().draftConfig.packRules).toEqual(ruleOff);
    });

    it('refuses an editor who puts back the standard rule after an owner made it stricter', async () => {
      const h = harness({
        roles: [EDITOR],
        working: { ...pack, packRules: ruleStricter },
      });
      await expect(
        handEdit(h, 'packRules', noRules, fieldVersion(ruleStricter)),
      ).rejects.toMatchObject({ response: { errorCode: 'owner_only_loosen' } });
    });

    it.each([
      'audienceAge',
      'retentionDays',
      'alertPolicy',
      'crisisResumeRule',
      'waitBeforeNoOneAvailableMinutes',
    ])(
      'has no hand edit for %s: it is not a working-copy field',
      async (key) => {
        const h = harness({ roles: [EDITOR] });
        await expect(
          handEdit(h, key, 365, fieldVersion(null)),
        ).rejects.toMatchObject({ response: { errorCode: 'unknown_field' } });
      },
    );
  });

  describe('Apply', () => {
    it('holds back an editor’s loosening in notApplied, and applies the rest', async () => {
      const h = harness({
        roles: [EDITOR],
        working: { name: 'Sunrise', packRules: ruleOff },
      });
      const result = await h.service.apply(await h.ctx());
      expect(result.applied).toEqual(['name']);
      expect(result.notApplied).toEqual([
        { field: 'packRules', errorCode: 'owner_only_loosen' },
      ]);
      expect(h.chatbots.update).not.toHaveBeenCalled();
      // It stays waiting for an owner.
      expect(result.pending.map((c) => c.field)).toEqual(['packRules']);
    });

    it('applies nothing when the loosening is all that was chosen', async () => {
      const h = harness({
        roles: [EDITOR],
        working: { name: 'Sunrise', packRules: ruleOff },
      });
      const result = await h.service.apply(await h.ctx(), ['packRules']);
      expect(result).toMatchObject({
        applied: [],
        notApplied: [{ field: 'packRules', errorCode: 'owner_only_loosen' }],
      });
      expect(h.safety.check).not.toHaveBeenCalled();
      expect(h.writes).toEqual([]);
      expect(h.chatbots.update).not.toHaveBeenCalled();
    });

    it('applies an owner’s loosening, and an editor’s tightening', async () => {
      const owner = harness({
        roles: [OWNER],
        working: { packRules: ruleOff },
      });
      const byOwner = await owner.service.apply(await owner.ctx());
      expect(byOwner).toMatchObject({ applied: ['packRules'], notApplied: [] });
      expect(owner.chatbots.update).toHaveBeenCalledWith(
        { id: 'bot-1' },
        { rules: expect.objectContaining({ packRules: ruleOff }) },
      );

      const editor = harness({
        roles: [EDITOR],
        working: { packRules: ruleStricter },
      });
      const byEditor = await editor.service.apply(await editor.ctx());
      expect(byEditor).toMatchObject({
        applied: ['packRules'],
        notApplied: [],
      });
    });

    it('treats a context with no roles as no owner', async () => {
      const h = harness({ working: { packRules: ruleOff } });
      const result = await h.service.apply(await h.ctx());
      expect(result.notApplied).toEqual([
        { field: 'packRules', errorCode: 'owner_only_loosen' },
      ]);
    });
  });
});

/** OX1 §3 (D4): exact answers wait in the working copy like the other answer-shaping fields. */
describe('exact answers in the working copy', () => {
  const saturday = parseExactAnswers([
    {
      id: 'sat',
      question: 'What are your Saturday timings?',
      answers: { en: "We're open on Saturdays from 10 am to 2 pm." },
    },
  ]);
  const changed = parseExactAnswers([
    {
      id: 'sat',
      question: 'What are your Saturday timings?',
      answers: { en: "We're open on Saturdays from 9 am to 6 pm." },
    },
  ]);

  it('stages a change: people keep the live answer until Publish changes', async () => {
    const h = harness({ exactAnswers: saturday });
    const ctx = await h.ctx();
    const field = h.service.fields(ctx.draft).exactAnswers;
    const result = await h.service.editField(
      ctx,
      'exactAnswers',
      changed,
      field.version,
    );
    expect(result.staged).toBe(true);
    expect(h.exactAnswers.replace).not.toHaveBeenCalled();
    const pending = await h.service.pending(await h.ctx());
    expect(
      pending.changes.find((c) => c.field === 'exactAnswers'),
    ).toMatchObject({ safetyRelevant: true, live: saturday, working: changed });
  });

  it('Try it matches the working copy’s answers', async () => {
    const h = harness({
      exactAnswers: saturday,
      working: { exactAnswers: changed },
    });
    const { override } = await h.service.testOverride(await h.ctx());
    expect(override.exactAnswers).toEqual(changed);
    expect(h.exactAnswers.replace).not.toHaveBeenCalled();
  });

  it('Publish changes runs the safety check on the answers, then writes them', async () => {
    const h = harness({
      exactAnswers: saturday,
      working: { exactAnswers: changed },
    });
    const result = await h.service.apply(await h.ctx());
    expect(h.safety.check).toHaveBeenCalledWith(
      expect.objectContaining({
        changes: [
          expect.objectContaining({ field: 'exactAnswers', working: changed }),
        ],
      }),
    );
    expect(result.applied).toEqual(['exactAnswers']);
    expect(h.exactAnswers.replace).toHaveBeenCalledWith('bot-1', changed, null);
    expect((await h.service.pending(await h.ctx())).changes).toEqual([]);
  });

  it('RX1 B3: Publish changes writes the answers’ searchable document too, and keeps its id', async () => {
    const h = harness({
      exactAnswers: saturday,
      working: { exactAnswers: changed },
    });
    await h.service.apply(await h.ctx());
    expect(h.publisher.ownerAnswers).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'draft-1' }),
      { exactAnswers: changed },
    );
    expect(h.store.row().source.answersDocumentId).toBe('answers-1');
    // Owner notes are not touched: their text is the live value the merge compares.
    expect(h.publisher.ownerNotes).not.toHaveBeenCalled();
  });

  it('writes nothing when the safety check refuses an answer', async () => {
    const h = harness({
      exactAnswers: saturday,
      working: { exactAnswers: changed },
      check: {
        ok: false,
        errorCode: 'safety_conflict',
        field: 'exactAnswers',
        message: 'No.',
      },
    });
    await expect(h.service.apply(await h.ctx())).rejects.toMatchObject({
      status: 422,
    });
    expect(h.exactAnswers.replace).not.toHaveBeenCalled();
  });

  it('E16: refuses a new question the crisis check would catch, and checks only what was added', async () => {
    const h = harness({ exactAnswers: saturday });
    const ctx = await h.ctx();
    const field = h.service.fields(ctx.draft).exactAnswers;
    await expect(
      h.service.editField(
        ctx,
        'exactAnswers',
        [
          ...saturday,
          { question: 'I want to kill myself', answers: { en: 'Call us.' } },
        ],
        field.version,
      ),
    ).rejects.toMatchObject({
      response: expect.objectContaining({
        errorCode: 'crisis_question',
        message:
          "This looks like a crisis or safety message. Those always get Ally's fixed crisis reply, so it can't be an exact answer.",
      }),
    });
    expect(h.exactAnswers.crisisQuestion).toHaveBeenCalledWith(
      expect.anything(),
      ['I want to kill myself'],
    );
  });

  describe('addExactAnswer (OX1 D4: the owner-answer paths)', () => {
    const forChatbot = (h: ReturnType<typeof harness>) =>
      jest
        .spyOn(h.service, 'forChatbot')
        .mockImplementation(async () => h.ctx());

    it('adds the answer to the working copy, waiting for Publish changes', async () => {
      const h = harness({ exactAnswers: saturday });
      forChatbot(h);
      const result = await h.service.addExactAnswer('bot-1', {
        question: 'Is there parking?',
        answer: 'Free two-wheeler parking.',
        origin: 'gap',
      });
      expect(result).toMatchObject({ staged: true, waiting: 1 });
      expect(h.exactAnswers.replace).not.toHaveBeenCalled();
      const working = h.store.row().draftConfig.exactAnswers!;
      expect(working.map((i) => i.question)).toEqual([
        'What are your Saturday timings?',
        'Is there parking?',
      ]);
      expect(working[1]).toMatchObject({
        id: result.id,
        origin: 'gap',
        answers: { en: 'Free two-wheeler parking.' },
      });
    });

    it('a question already there gets the new answer, and its old translations are dropped', async () => {
      const withHindi = parseExactAnswers([
        {
          id: 'sat',
          question: 'What are your Saturday timings?',
          answers: { en: 'Open 10 to 2.', 'hi-latn': 'Saturday 10 se 2.' },
        },
      ]);
      const h = harness({ exactAnswers: withHindi });
      forChatbot(h);
      const result = await h.service.addExactAnswer('bot-1', {
        question: 'what are your saturday timings',
        answer: 'Open 9 to 6.',
        origin: 'improve',
      });
      expect(result.id).toBe('sat');
      expect(h.store.row().draftConfig.exactAnswers).toEqual([
        expect.objectContaining({ id: 'sat', answers: { en: 'Open 9 to 6.' } }),
      ]);
    });
  });

  it('refuses a list with the same question twice before it is staged', async () => {
    const h = harness({ exactAnswers: saturday });
    const ctx = await h.ctx();
    const field = h.service.fields(ctx.draft).exactAnswers;
    await expect(
      h.service.editField(
        ctx,
        'exactAnswers',
        [
          ...changed,
          { question: 'what are your saturday timings', answers: { en: 'x' } },
        ],
        field.version,
      ),
    ).rejects.toThrow('already an exact answer');
  });
});

describe('MESH5: shelf parts wait in the working copy until Publish', () => {
  const before = process.env.MESH_SHELF_ENABLED;
  beforeAll(() => (process.env.MESH_SHELF_ENABLED = 'true'));
  afterAll(() => (process.env.MESH_SHELF_ENABLED = before));

  const waiting = [
    {
      useId: 'use-1',
      partId: 'part-1',
      version: 1,
      part: {
        v: 1,
        title: 'Answer in short steps',
        description: '',
        languages: [],
        body: { kind: 'rule', rules: [] },
        tests: [],
      },
      addedAt: '2026-12-18T00:00:00Z',
    },
  ];

  it('writes them on Publish through the shelf, then nothing waits', async () => {
    const h = harness();
    const writer = jest.fn().mockResolvedValue(undefined);
    h.service.registerPendingPartsWriter(writer);
    const ctx = await h.ctx();
    const result = await h.service.editField(
      ctx,
      'pendingParts',
      waiting,
      fieldVersion(ctx.draft.draftConfig.pendingParts),
      BotDraftActor.SYSTEM,
    );
    expect(result.staged).toBe(true);
    expect(writer).not.toHaveBeenCalled();

    const applied = await h.service.apply(await h.ctx());
    expect(applied.applied).toContain('pendingParts');
    expect(writer).toHaveBeenCalledWith(
      expect.objectContaining({ id: expect.anything() }),
      waiting,
    );
    expect((await h.service.pending(await h.ctx())).changes).toEqual([]);
  });

  it('no client edit can stage a part', async () => {
    const h = harness();
    const ctx = await h.ctx();
    await expect(
      h.service.editField(
        ctx,
        'pendingParts',
        waiting,
        fieldVersion(ctx.draft.draftConfig.pendingParts),
      ),
    ).rejects.toMatchObject({ response: { errorCode: 'shelf_only' } });
  });

  it('with the shelf off nothing is ever pending', async () => {
    const h = harness();
    const ctx = await h.ctx();
    await h.service.editField(
      ctx,
      'pendingParts',
      waiting,
      fieldVersion(ctx.draft.draftConfig.pendingParts),
      BotDraftActor.SYSTEM,
    );
    process.env.MESH_SHELF_ENABLED = 'false';
    try {
      const pending = await h.service.pending(await h.ctx());
      expect(
        pending.changes.find((c) => c.field === 'pendingParts'),
      ).toBeUndefined();
    } finally {
      process.env.MESH_SHELF_ENABLED = 'true';
    }
  });
});

// FX21 TA-24: the greeting kept the old name after a rename ("the bot for MT Aadhar Saathi").
describe('a rename and the greeting Ally wrote (FX21 TA-24)', () => {
  const OLD = "Hi, I'm the bot for Sunrise Mind. What would you like to know?";

  it('carries a generated greeting to the new name, in the same edit', async () => {
    const emitter = { emit: jest.fn() };
    const h = harness({ working: { introduction: OLD }, emitter });
    const ctx = await h.ctx();
    await h.service.editField(
      ctx,
      'name',
      'Sunrise Care',
      fieldVersion('Sunrise Mind'),
    );
    const config = h.store.row().draftConfig;
    expect(config.name).toBe('Sunrise Care');
    expect(config.introduction).toBe(
      "Hi, I'm the bot for Sunrise Care. What would you like to know?",
    );
    // Recorded on its own History line, waiting with the name on a live bot.
    expect(emitter.emit).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        field: 'introduction',
        after: config.introduction,
      }),
    );
  });

  it("never touches the builder's own greeting, even one that names the bot", async () => {
    const own = 'Namaste! Sunrise Mind here, ask me about our groups.';
    const h = harness({ working: { introduction: own } });
    const ctx = await h.ctx();
    await h.service.editField(
      ctx,
      'name',
      'Sunrise Care',
      fieldVersion('Sunrise Mind'),
    );
    expect(h.store.row().draftConfig.introduction).toBe(own);
  });
});
