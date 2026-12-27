import type { BotDraft } from '../type/bot-draft.type';
import { BadRequestException, ConflictException } from '@nestjs/common';
import {
  BotPageAccess,
  BotPageAccessKind,
  BotPageStatus,
} from '../../chatbot/enum/bot-page.enum';
import {
  ChatbotAccessMode,
  ChatbotStatus,
} from '../../chatbot/enum/chatbot.enum';
import { DEFAULT_BOT_PAGE_LIMITS } from '../../chatbot/type/bot-page.type';
import {
  BotDraftStatus,
  BotDraftStep,
  DesignId,
  LearnedSection,
  PurposeId,
  SafetyPackId,
} from '../enum/bot-draft.enum';
import {
  BotDraftPublishService,
  OWNER_NOTES_TITLE,
  pageLanguage,
  publishableConfig,
} from '../service/bot-draft-publish.service';
import { BotDraftService } from '../service/bot-draft.service';
import { memoryDrafts } from './memory-drafts';
import { LIBRARY_TEMPLATES } from '../templates/library-templates';

jest.mock('src/common/execution/execution-manager', () => ({
  ExecutionManager: {
    getUserId: () => 7,
    getTenantId: () => 'tenant-1',
    getExecutionId: () => undefined,
  },
}));

function harness(
  over: {
    publicAllowed?: boolean;
    settings?: Record<string, unknown>;
    goLive?: { enforced: () => boolean; assertCanGoLive: jest.Mock };
    /** OX1 §3: the draft's exact answers, and the service that publishes them. */
    exactAnswers?: unknown[];
    exactService?: { replace: jest.Mock };
    /** Good Bots phase 2: the owner-text check and whether its switch is on. */
    safety?: { check: jest.Mock };
    ownerTextCheck?: boolean;
  } = {},
) {
  const config = {
    ...BotDraftService.defaultDraft('Sunrise Mind'),
    assistantName: 'Sunrise assistant',
    introduction: 'Hi, I’m the Sunrise assistant.',
    instructions: 'You answer questions about Sunrise Mind.',
    languages: ['en', 'hi'],
    suggestedQuestions: ['How much is a session?'],
    declineText: 'Please call us on 98200 12345.',
    ownerNotes: 'Your fees: ₹2,000 a session.',
    safetyPackId: SafetyPackId.MENTAL_HEALTH,
    extraNever: ['Quote prices for group sessions'],
    design: 'guide' as never,
    ...(over.exactAnswers
      ? { exactAnswers: over.exactAnswers as BotDraft['exactAnswers'] }
      : {}),
  };
  config.branding = { ...config.branding, title: '', assistantName: '' };
  const store = memoryDrafts({
    step: BotDraftStep.SHARE,
    safetyPack: SafetyPackId.MENTAL_HEALTH,
    safetyPackVersion: 1,
    draftConfig: config,
  });
  const chatbot = {
    id: 'bot-1',
    name: 'Sunrise Mind',
    persona: {},
    settings: over.settings ?? { fallbackText: 'Kept.' },
    status: ChatbotStatus.DRAFT,
    // FX17 B: as setup's setSafety leaves the bot's own row.
    safetyPack: SafetyPackId.MENTAL_HEALTH as string | null,
  };
  let page: { id: string; slug: string; settings?: unknown } | null = null;
  const fakes = {
    access: { assert: jest.fn(async () => ({ chatbot })) },
    settings: {
      getForChatbot: jest.fn(async () => ({
        botPagePublicAllowed: over.publicAllowed ?? false,
      })),
      updateChatbotSettings: jest.fn(async () => ({})),
    },
    botPages: {
      findForChatbot: jest.fn(async () => page),
      view: jest.fn(async () => ({ slug: 'sunrise-mind' })),
      save: jest.fn(async (_bot: unknown, dto: { slug: string }) => {
        page = { id: 'page-1', slug: dto.slug };
        return { slug: dto.slug, link: `https://ally.example/b/${dto.slug}` };
      }),
    },
    pageAccess: { add: jest.fn(async () => ({ added: 0, skipped: 0 })) },
    knowledge: {
      // One id per document: Owner notes, (Q3-fast) the learned facts, (RX1 B3) the answers.
      createForChatbot: jest.fn(
        async (_bot: string, dto: { title: string }) => ({
          id:
            dto.title === 'What we learned'
              ? 'learned-1'
              : dto.title === 'Your answers'
                ? 'answers-1'
                : 'notes-1',
        }),
      ),
      updateForChatbot: jest.fn<Promise<unknown>, [string, string, unknown]>(
        async () => ({}),
      ),
      archiveForChatbot: jest.fn(async () => undefined),
    },
    chatbots: {
      update: jest.fn(async () => ({})),
      findOne: jest.fn(
        async (): Promise<Record<string, unknown> | null> => ({
          id: 'bot-1',
          status: ChatbotStatus.DRAFT,
        }),
      ),
    },
  };
  const service = new BotDraftPublishService(
    store.service,
    store.events as never,
    fakes.access as never,
    fakes.settings as never,
    fakes.botPages as never,
    fakes.pageAccess as never,
    fakes.knowledge as never,
    fakes.chatbots as never,
    over.goLive as never,
    undefined,
    undefined,
    undefined,
    over.exactService as never,
    over.safety as never,
    {
      get: (key: string) =>
        key === 'ASSISTANT_GO_LIVE_OWNER_TEXT_CHECK_ENABLED'
          ? String(Boolean(over.ownerTextCheck))
          : undefined,
    } as never,
  );
  const publish = (dto: Record<string, unknown>) =>
    service.publish(store.row(), dto as never);
  return { store, fakes, publish, service };
}

describe('BotDraftPublishService', () => {
  it('OX1 §3: before go-live, the draft’s exact answers reach the chatbot with the rest', async () => {
    const exactService = { replace: jest.fn(async () => []) };
    const items = [
      {
        id: 'sat',
        question: 'What are your Saturday timings?',
        wordings: [],
        answers: { en: "We're open on Saturdays from 10 am to 2 pm." },
        on: true,
      },
    ];
    const h = harness({ exactAnswers: items, exactService });
    await h.service.stage(h.store.row());
    expect(exactService.replace).toHaveBeenCalledWith(
      'bot-1',
      [expect.objectContaining({ id: 'sat', question: items[0].question })],
      expect.any(Number),
    );
  });

  it('OX1 D4: an owner answer reaches a draft assistant at once, and waits once it is live', async () => {
    const before = harness();
    expect(
      await before.service.saveOwnerNotes(before.store.row(), 'Parking: free.'),
    ).toEqual({ staged: false });
    expect(before.fakes.knowledge.createForChatbot).toHaveBeenCalled();

    const live = harness();
    live.fakes.chatbots.findOne.mockResolvedValue({
      id: 'bot-1',
      status: ChatbotStatus.LIVE,
    });
    expect(
      await live.service.saveOwnerNotes(live.store.row(), 'Parking: free.'),
    ).toEqual({ staged: true });
    expect(live.fakes.knowledge.createForChatbot).not.toHaveBeenCalled();
    expect(live.store.row().draftConfig.ownerNotes).toBe('Parking: free.');
  });

  it('OX1 §3: a draft with no exact answers leaves the chatbot’s list alone', async () => {
    const exactService = { replace: jest.fn(async () => []) };
    const h = harness({ exactService });
    await h.service.stage(h.store.row());
    expect(exactService.replace).not.toHaveBeenCalled();
  });

  describe('RX1 B3: the exact answers as a searchable "Your answers" document', () => {
    const parking = {
      id: 'ea_1',
      question: 'Is there parking near the clinic?',
      wordings: [],
      answers: { en: 'Yes. Two-wheelers park free in the lane behind us.' },
      on: true,
    };
    const created = (h: ReturnType<typeof harness>) =>
      h.fakes.knowledge.createForChatbot.mock.calls.map(
        (call) =>
          (call as unknown as [string, { title: string }])[1] as {
            title: string;
            text: string;
            tags: string[];
          },
      );

    it('stage writes the answers as their own document, and keeps its id on the draft', async () => {
      const exactService = { replace: jest.fn(async () => []) };
      const h = harness({ exactAnswers: [parking], exactService });
      await h.service.stage(h.store.row());
      const answers = created(h).find((d) => d.title === 'Your answers');
      expect(answers).toMatchObject({
        text: 'Q: Is there parking near the clinic? A: Yes. Two-wheelers park free in the lane behind us.',
        tags: expect.arrayContaining(['owner-answers']),
      });
      expect(h.store.row().source.answersDocumentId).toBe('answers-1');
      // Owner notes keep the owner's own text: the answers are never merged into them.
      const notes = created(h).find((d) => d.title === 'Owner notes');
      expect(notes?.text).toBe('Your fees: ₹2,000 a session.');
    });

    it('publish writes it too, and publishing again updates the same document', async () => {
      const exactService = { replace: jest.fn(async () => []) };
      const h = harness({ exactAnswers: [parking], exactService });
      await h.publish({ access: 'invite', emails: [] });
      expect(h.store.row().source.answersDocumentId).toBe('answers-1');
      await h.publish({ access: 'invite', emails: [] });
      expect(created(h).filter((d) => d.title === 'Your answers')).toHaveLength(
        1,
      );
      expect(h.fakes.knowledge.updateForChatbot).toHaveBeenCalledWith(
        'bot-1',
        'answers-1',
        { text: expect.stringContaining('Q: Is there parking') },
      );
    });

    it('no answers left removes the document', async () => {
      const h = harness({ exactAnswers: [] });
      const row = h.store.row();
      row.source = { ...row.source, answersDocumentId: 'answers-1' };
      expect(
        await h.service.ownerAnswers(row, {
          exactAnswers: [{ ...parking, on: false }],
        }),
      ).toBeNull();
      expect(h.fakes.knowledge.archiveForChatbot).toHaveBeenCalledWith(
        'bot-1',
        'answers-1',
      );
    });

    it('a document removed meanwhile is written again as a new one', async () => {
      const h = harness();
      const row = h.store.row();
      row.source = { ...row.source, answersDocumentId: 'answers-0' };
      h.fakes.knowledge.updateForChatbot.mockRejectedValueOnce(
        new BadRequestException('This document has been removed.'),
      );
      expect(
        await h.service.ownerAnswers(row, { exactAnswers: [parking] }),
      ).toBe('answers-1');
    });

    it('a draft with no exact answers leaves the document alone', async () => {
      const h = harness();
      await h.service.stage(h.store.row());
      expect(created(h).map((d) => d.title)).not.toContain('Your answers');
      expect(h.fakes.knowledge.archiveForChatbot).not.toHaveBeenCalled();
    });
  });

  it('stages the assistant for its checkup without going live or touching the page', async () => {
    const h = harness();
    await h.service.stage(h.store.row());
    expect(h.fakes.chatbots.update).toHaveBeenCalledWith(
      { id: 'bot-1' },
      expect.objectContaining({
        rules: { never: ['Quote prices for group sessions'] },
        status: ChatbotStatus.DRAFT,
      }),
    );
    // FX17 B: the pack lives on the bot, written when chosen; staging never moves it.
    expect(
      (h.fakes.chatbots.update.mock.calls[0] as unknown[])[1],
    ).not.toHaveProperty('safetyPack');
    expect(h.fakes.settings.updateChatbotSettings).toHaveBeenCalled();
    expect(h.fakes.knowledge.createForChatbot).toHaveBeenCalled();
    expect(h.fakes.botPages.save).not.toHaveBeenCalled();
    expect(h.fakes.pageAccess.add).not.toHaveBeenCalled();
  });

  it('never stages onto a bot that has gone live: its changes wait for Apply', async () => {
    for (const make of [
      (h: ReturnType<typeof harness>) => {
        const row = h.store.row();
        return { row, status: ChatbotStatus.LIVE };
      },
      (h: ReturnType<typeof harness>) => {
        const row = h.store.row();
        return { row, status: ChatbotStatus.PAUSED };
      },
      (h: ReturnType<typeof harness>) => {
        const row = h.store.row();
        row.liveAt = new Date();
        return { row, status: ChatbotStatus.DRAFT };
      },
    ]) {
      const h = harness();
      const { row, status } = make(h);
      const { chatbot } = (await h.fakes.access.assert()) as {
        chatbot: { status: ChatbotStatus };
      };
      chatbot.status = status;
      await h.service.stage(row);
      expect(h.fakes.chatbots.update).not.toHaveBeenCalled();
      expect(h.fakes.settings.updateChatbotSettings).not.toHaveBeenCalled();
      expect(h.fakes.knowledge.createForChatbot).not.toHaveBeenCalled();
      expect(h.fakes.knowledge.updateForChatbot).not.toHaveBeenCalled();
    }
  });

  it("publishes the purpose, and an older draft's design as its purpose", async () => {
    const h = harness();
    const row = h.store.row();
    row.draftConfig.purpose = PurposeId.CUSTOM;
    row.draftConfig.purposeNote = ' Help parents choose a class ';
    await h.service.stage(row);
    expect(h.fakes.chatbots.update).toHaveBeenLastCalledWith(
      { id: 'bot-1' },
      expect.objectContaining({
        purpose: 'custom',
        purposeNote: 'Help parents choose a class',
      }),
    );

    // The interview asks for the author's own words first and may set a purpose beside them:
    // the words are kept whatever the purpose (they were dropped unless "Something else").
    row.draftConfig.purpose = null;
    row.draftConfig.design = DesignId.GUIDE;
    await h.service.stage(row);
    expect(h.fakes.chatbots.update).toHaveBeenLastCalledWith(
      { id: 'bot-1' },
      expect.objectContaining({
        purpose: 'answer',
        purposeNote: 'Help parents choose a class',
      }),
    );

    row.draftConfig.purposeNote = '  ';
    await h.service.stage(row);
    expect(h.fakes.chatbots.update).toHaveBeenLastCalledWith(
      { id: 'bot-1' },
      expect.objectContaining({ purpose: 'answer', purposeNote: null }),
    );
  });

  it('publishes who it serves into the persona (book plan D1)', async () => {
    const h = harness();
    const row = h.store.row();
    (row.draftConfig as { audience?: string }).audience =
      ' Night-shift volunteers ';
    await h.service.stage(row);
    expect(h.fakes.chatbots.update).toHaveBeenLastCalledWith(
      { id: 'bot-1' },
      expect.objectContaining({
        persona: expect.objectContaining({
          audience: 'Night-shift volunteers',
        }),
      }),
    );
  });

  it('publishes every language into the persona, as Apply does (RX1 E4)', async () => {
    const h = harness();
    const row = h.store.row();
    row.draftConfig.languages = ['en', 'hi-Latn'];
    await h.service.stage(row);
    expect(h.fakes.chatbots.update).toHaveBeenLastCalledWith(
      { id: 'bot-1' },
      expect.objectContaining({
        persona: expect.objectContaining({
          defaultLanguage: 'en',
          languages: ['en', 'hi-Latn'],
        }),
      }),
    );
  });

  it('never resets how it answers: staging and going live keep the bot’s own choice', async () => {
    const h = harness();
    await h.service.stage(h.store.row());
    await h.publish({ access: 'invite', emails: ['asha@example.com'] });
    for (const [, patch] of h.fakes.chatbots.update.mock.calls as unknown as [
      unknown,
      Record<string, unknown>,
    ][]) {
      expect(patch).not.toHaveProperty('answerMode');
    }
  });

  describe('the owner-text check at a first go-live (Good Bots phase 2)', () => {
    const refused = {
      ok: false,
      errorCode: 'safety_conflict',
      field: 'instructions',
      message: 'This asks it to give medical advice.',
    };

    it('checks every owner text it starts with, as new, paid by the builder', async () => {
      const safety = {
        check: jest.fn(async () => ({ ok: true, warnings: [] })),
      };
      const h = harness({ safety, ownerTextCheck: true });
      await h.publish({ access: 'organisation' });
      const input = (
        safety.check.mock.calls as unknown as unknown[][]
      )[0][0] as {
        changes: { field: string; live: unknown }[];
      };
      expect(input.changes.map((c) => c.field).sort()).toEqual(
        expect.arrayContaining([
          'declineText',
          'extraNever',
          'instructions',
          'ownerNotes',
        ]),
      );
      expect(input.changes.every((c) => c.live === null)).toBe(true);
      // Languages and sources have their own go-live checks.
      expect(input.changes.map((c) => c.field)).not.toContain('languages');
    });

    it('a template’s own instructions, rules and decline line are not sent; the builder’s words are', async () => {
      const safety = {
        check: jest.fn(async () => ({ ok: true, warnings: [] })),
      };
      const h = harness({ safety, ownerTextCheck: true });
      const template = LIBRARY_TEMPLATES[0];
      const row = h.store.row();
      row.draftConfig.instructions = template.persona.instructions.replace(
        /\{name\}/g,
        'Sunrise Mind',
      );
      row.draftConfig.declineText = template.declineText;
      row.draftConfig.extraNever = [...template.rules, 'Never mention prices'];
      await h.service.publish(row, { access: 'organisation' } as never);
      const input = (
        safety.check.mock.calls as unknown as unknown[][]
      )[0][0] as { changes: { field: string; working: unknown }[] };
      const sent = Object.fromEntries(
        input.changes.map((c) => [c.field, c.working]),
      );
      expect(sent.instructions).toBeUndefined();
      expect(sent.declineText).toBeUndefined();
      expect(sent.extraNever).toEqual(['Never mention prices']);
      expect(sent.ownerNotes).toBe('Your fees: ₹2,000 a session.');
    });

    it('checks the exact answers it starts with: they are sent word for word', async () => {
      const safety = {
        check: jest.fn(async () => ({ ok: true, warnings: [] })),
      };
      const h = harness({
        safety,
        ownerTextCheck: true,
        exactAnswers: [
          {
            id: 'ea_1',
            question: 'When are you open?',
            wordings: [],
            answers: { en: 'Monday to Friday, 9 to 5.' },
            on: true,
          },
        ],
      });
      await h.publish({ access: 'organisation' });
      const input = (
        safety.check.mock.calls as unknown as unknown[][]
      )[0][0] as { changes: { field: string }[] };
      expect(input.changes.map((c) => c.field)).toContain('exactAnswers');
    });

    it('refuses before anything is written, failing closed', async () => {
      const safety = { check: jest.fn(async () => refused) };
      const h = harness({ safety, ownerTextCheck: true });
      await expect(h.publish({ access: 'organisation' })).rejects.toMatchObject(
        {
          response: expect.objectContaining({ errorCode: 'safety_conflict' }),
        },
      );
      expect(h.fakes.chatbots.update).not.toHaveBeenCalled();

      const down = harness({
        safety: {
          check: jest.fn(async () => Promise.reject(new Error('down'))),
        },
        ownerTextCheck: true,
      });
      await expect(
        down.publish({ access: 'organisation' }),
      ).rejects.toMatchObject({
        response: expect.objectContaining({ errorCode: 'check_unavailable' }),
      });
      expect(down.fakes.chatbots.update).not.toHaveBeenCalled();
    });

    it('is off until its switch is on', async () => {
      const safety = { check: jest.fn(async () => refused) };
      const h = harness({ safety });
      await h.publish({ access: 'organisation' });
      expect(safety.check).not.toHaveBeenCalled();
    });
  });

  it('publishes the chatbot, its settings and its page through the 12b services', async () => {
    const h = harness();
    const result = await h.publish({
      access: 'invite',
      emails: ['Asha@Example.com', 'asha@example.com', 'ravi@example.com'],
    });

    expect(result).toEqual({
      chatbotId: 'bot-1',
      slug: 'sunrise-mind',
      link: 'https://ally.example/b/sunrise-mind',
      access: BotPageAccess.INVITE,
    });
    expect(h.fakes.chatbots.update).toHaveBeenCalledWith(
      { id: 'bot-1' },
      expect.objectContaining({
        name: 'Sunrise Mind',
        persona: expect.objectContaining({
          displayName: 'Sunrise assistant',
          systemPrompt: 'You answer questions about Sunrise Mind.',
          greeting: 'Hi, I’m the Sunrise assistant.',
          defaultLanguage: 'en',
        }),
        rules: { never: ['Quote prices for group sessions'] },
        status: ChatbotStatus.LIVE,
      }),
    );
    expect(
      (h.fakes.chatbots.update.mock.calls[0] as unknown[])[1],
    ).not.toHaveProperty('safetyPack');
    // The bot's own changes are kept; the pack's floor and the decline wording are added.
    expect(h.fakes.settings.updateChatbotSettings).toHaveBeenCalledWith(
      { id: 'bot-1', safetyPack: SafetyPackId.MENTAL_HEALTH },
      {
        fallbackText: 'Kept.',
        declineText: 'Please call us on 98200 12345.',
        crisisClassifierEnabled: true,
        // Stage 5: the live chatbot replies only in the draft's languages.
        enabledLanguages: ['en', 'hi'],
      },
    );
    expect(h.fakes.knowledge.createForChatbot).toHaveBeenCalledWith(
      'bot-1',
      expect.objectContaining({
        title: OWNER_NOTES_TITLE,
        text: 'Your fees: ₹2,000 a session.',
      }),
    );
    const [, pageDto] = h.fakes.botPages.save.mock.calls[0] as unknown as [
      unknown,
      Record<string, any>,
    ];
    expect(pageDto).toMatchObject({
      status: BotPageStatus.ON,
      slug: 'sunrise-mind',
      access: BotPageAccess.INVITE,
      settings: {
        suggestedQuestions: ['How much is a session?'],
        limits: DEFAULT_BOT_PAGE_LIMITS,
        language: 'auto',
      },
    });
    // Blank page titles fall back to the draft's names.
    expect(pageDto.settings.branding.title).toBe('Sunrise Mind');
    expect(pageDto.settings.branding.assistantName).toBe('Sunrise assistant');
    expect(pageDto.settings.branding.disclaimer).toBe('');
    expect(h.fakes.pageAccess.add).toHaveBeenCalledWith('page-1', [
      { kind: BotPageAccessKind.EMAIL, value: 'asha@example.com' },
      { kind: BotPageAccessKind.EMAIL, value: 'ravi@example.com' },
    ]);
    const row = h.store.row();
    expect(row.status).toBe(BotDraftStatus.PUBLISHED);
    expect(row.step).toBe(BotDraftStep.PUBLISHED);
    expect(row.source.ownerNotesDocumentId).toBe('notes-1');
    expect(row.events[row.events.length - 1]?.kind).toBe('publish');
  });

  it("keeps a platform admin's abilities when the owner publishes or stages (chunk 3b)", async () => {
    const settings = {
      fallbackText: 'Kept.',
      abilities: { hand_over: 'do_it' },
    };
    const h = harness({ settings });
    // Staging comes before go-live: once published, stage() leaves the bot alone.
    await h.service.stage(h.store.row());
    await h.publish({ access: 'invite', emails: [] });
    for (const [, sent] of h.fakes.settings.updateChatbotSettings.mock
      .calls as unknown as [unknown, Record<string, unknown>][]) {
      expect(sent.abilities).toEqual({ hand_over: 'do_it' });
    }
    expect(h.fakes.settings.updateChatbotSettings).toHaveBeenCalledTimes(2);
  });

  it('rewrites the learned facts when the draft changes, as the owner outside a request (Q3-fast)', async () => {
    const h = harness();
    await h.service.onLearnedFactsChanged({
      chatbotId: 'bot-1',
      documentId: 'learned-1',
      ownerUserId: 7,
      tenantId: 'tenant-1',
      facts: [
        {
          id: 'f1',
          section: LearnedSection.HOURS,
          text: 'Open 9 to 5',
          sourceUrl: 'https://s.example/contact',
          sourceTitle: 'Contact | Sunrise',
        },
      ],
    });
    expect(h.fakes.knowledge.updateForChatbot).toHaveBeenCalledWith(
      'bot-1',
      'learned-1',
      { text: 'Hours, Contact\nOpen 9 to 5.' },
    );
    // A failure is logged, never thrown at the save that caused it.
    h.fakes.knowledge.updateForChatbot.mockRejectedValueOnce(new Error('gone'));
    await expect(
      h.service.onLearnedFactsChanged({
        chatbotId: 'bot-1',
        documentId: 'learned-1',
        ownerUserId: 7,
        tenantId: null,
        facts: [
          {
            id: 'f1',
            section: LearnedSection.HOURS,
            text: 'Open 9 to 5',
            sourceUrl: 'x',
          },
        ],
      }),
    ).resolves.toBeUndefined();
  });

  it('publishing again converges the same page and notes, with nothing duplicated', async () => {
    const h = harness();
    await h.publish({ access: 'invite', emails: ['asha@example.com'] });
    h.fakes.botPages.view.mockResolvedValue({ slug: 'sunrise-mind-2' });
    await h.publish({ access: 'invite', emails: ['asha@example.com'] });

    // Each document once (Owner notes, and since Q3-fast the learned facts); then updated.
    expect(
      h.fakes.knowledge.createForChatbot.mock.calls.map(
        (call) => (call as unknown as [string, { title: string }])[1].title,
      ),
    ).toEqual(['Owner notes', 'What we learned']);
    expect(h.fakes.knowledge.updateForChatbot).toHaveBeenCalledWith(
      'bot-1',
      'learned-1',
      expect.objectContaining({ text: expect.stringContaining('\n') }),
    );
    expect(h.fakes.knowledge.updateForChatbot).toHaveBeenCalledWith(
      'bot-1',
      'notes-1',
      { text: 'Your fees: ₹2,000 a session.' },
    );
    // The page keeps its link.
    expect(
      h.fakes.botPages.save.mock.calls.map(
        (call) => (call as unknown as [unknown, { slug: string }])[1].slug,
      ),
    ).toEqual(['sunrise-mind', 'sunrise-mind']);
  });

  it('names the link from the assistant, not the early page that holds the site logo', async () => {
    const h = harness();
    // The crawl stored the site's logo on a page created early, off, while the draft was "Host".
    h.fakes.botPages.findForChatbot.mockResolvedValueOnce({
      id: 'page-1',
      slug: 'host',
      status: BotPageStatus.OFF,
    } as never);
    (h.fakes.botPages as Record<string, jest.Mock>).suggestSlug = jest.fn(
      async () => 'sunrise-mind',
    );
    await h.publish({ access: 'invite', emails: ['asha@example.com'] });
    const [, pageDto] = h.fakes.botPages.save.mock.calls[0] as unknown as [
      unknown,
      { slug: string },
    ];
    expect(pageDto.slug).toBe('sunrise-mind');
  });

  it('refuses public while the platform has it off, before writing anything', async () => {
    const h = harness();
    await expect(h.publish({ access: 'public' })).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(h.fakes.chatbots.update).not.toHaveBeenCalled();
    expect(h.fakes.botPages.save).not.toHaveBeenCalled();
  });

  it('defaults an organisation page to the publisher’s own organisation', async () => {
    const h = harness();
    await h.publish({ access: 'organisation' });
    expect(h.fakes.pageAccess.add).toHaveBeenCalledWith('page-1', [
      { kind: BotPageAccessKind.ORGANISATION, value: 'tenant-1' },
    ]);
  });

  it('invite only with no emails goes live on the access list alone (listed mode, D4)', async () => {
    const h = harness();
    const result = await h.publish({ access: 'invite' });
    expect(result.access).toBe(BotPageAccess.INVITE);
    expect(h.fakes.chatbots.update).toHaveBeenCalledWith(
      { id: 'bot-1' },
      expect.objectContaining({
        status: ChatbotStatus.LIVE,
        accessMode: ChatbotAccessMode.LISTED,
      }),
    );
    // Nobody is added to the page's own list: the entries come from Who may chat only.
    expect(h.fakes.pageAccess.add).toHaveBeenCalledWith('page-1', []);
  });

  it('an organisation page leaves the chatbot access mode as it was', async () => {
    const h = harness();
    await h.publish({ access: 'organisation' });
    const [, patch] = h.fakes.chatbots.update.mock.calls[0] as unknown as [
      unknown,
      Record<string, unknown>,
    ];
    expect(patch).not.toHaveProperty('accessMode');
  });

  it('won’t publish before the assistant is built', async () => {
    const h = harness();
    h.store.poke({ step: BotDraftStep.DESIGN });
    await expect(h.publish({ access: 'invite' })).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it.each([
    [['en'], 'en'],
    [['hi'], 'hi'],
    [['en', 'ta'], 'auto'],
  ])('page language for %j is %s', (languages, expected) => {
    expect(pageLanguage(languages)).toBe(expected);
  });

  describe('with the go-live gate (Create and Build never walks the old steps)', () => {
    const gate = (on: boolean, red = false) => ({
      enforced: () => on,
      assertCanGoLive: jest.fn(async () => {
        if (red)
          throw new ConflictException({ errorCode: 'go_live_incomplete' });
        return { ok: true, enforced: on };
      }),
    });

    it('publishes a templated draft still at `learned` when the gate is green', async () => {
      const goLive = gate(true);
      const h = harness({ goLive });
      h.store.poke({ step: BotDraftStep.LEARNED });
      const result = await h.publish({ access: 'invite' });
      // UX2: and every language it will reply in, as ticked in the working copy.
      expect(goLive.assertCanGoLive).toHaveBeenCalledWith('bot-1', {
        purpose: expect.anything(),
        // FX21 TA-14: and the purpose in the builder's own words it will write (none here).
        purposeNote: null,
        languages: ['en', 'hi'],
      });
      expect(result).toMatchObject({ chatbotId: 'bot-1', access: 'invite' });
      expect(h.fakes.chatbots.update).toHaveBeenCalledWith(
        { id: 'bot-1' },
        expect.objectContaining({
          status: ChatbotStatus.LIVE,
          accessMode: ChatbotAccessMode.LISTED,
        }),
      );
      expect(h.fakes.botPages.save).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ status: BotPageStatus.ON }),
      );
      expect(h.store.row()).toMatchObject({
        status: BotDraftStatus.PUBLISHED,
        step: BotDraftStep.PUBLISHED,
      });
    });

    it('is refused when the gate is red, before anything is written', async () => {
      const h = harness({ goLive: gate(true, true) });
      h.store.poke({ step: BotDraftStep.LEARNED });
      await expect(h.publish({ access: 'invite' })).rejects.toMatchObject({
        response: { errorCode: 'go_live_incomplete' },
      });
      expect(h.fakes.chatbots.update).not.toHaveBeenCalled();
      expect(h.fakes.botPages.save).not.toHaveBeenCalled();
      expect(h.store.row().status).not.toBe(BotDraftStatus.PUBLISHED);
    });

    it('keeps the old step rule when the gate is switched off', async () => {
      const h = harness({ goLive: gate(false) });
      h.store.poke({ step: BotDraftStep.LEARNED });
      await expect(h.publish({ access: 'invite' })).rejects.toMatchObject({
        response: { errorCode: 'not_ready' },
      });
      expect(h.fakes.chatbots.update).not.toHaveBeenCalled();
    });

    it('still refuses an abandoned draft', async () => {
      const h = harness({ goLive: gate(true) });
      h.store.poke({ status: BotDraftStatus.ABANDONED });
      await expect(h.publish({ access: 'invite' })).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it('fills fields the new flow never set instead of failing half-way', async () => {
      const h = harness({ goLive: gate(true) });
      h.store.poke({
        step: BotDraftStep.LEARNED,
        draftConfig: {
          name: 'Sunrise',
          safetyPackId: SafetyPackId.MENTAL_HEALTH,
        } as never,
      });
      await expect(h.publish({ access: 'invite' })).resolves.toMatchObject({
        chatbotId: 'bot-1',
      });
      expect(h.fakes.botPages.save).toHaveBeenCalled();
      expect(h.store.row().status).toBe(BotDraftStatus.PUBLISHED);
    });
  });

  it('publishableConfig keeps set values and fills missing ones', () => {
    const c = publishableConfig(
      { name: 'X', languages: ['hi'], safetyPackId: null } as never,
      'Bot',
    );
    expect(c).toMatchObject({
      name: 'X',
      languages: ['hi'],
      safetyPackId: null,
      declineText: '',
      extraNever: [],
    });
    expect(c.branding.title).toBe('X');
    expect(publishableConfig(undefined, 'Bot').name).toBe('Bot');
  });
});
