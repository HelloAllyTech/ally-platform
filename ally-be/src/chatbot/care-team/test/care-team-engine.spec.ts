import type {
  AgentRunResponse,
  CrisisCheckResponse,
} from '../../../ai/dto/knowledge.dto';
import { SafetyPackId } from '../../../bot-draft/enum/bot-draft.enum';
import { WaKeywordTemplate } from '../../../whatsapp/entity/wa-keyword-template.entity';
import {
  WaHandledBy,
  WaTemplateKind,
  WaTemplateMatchType,
} from '../../../whatsapp/enum/whatsapp.enum';
import { DEFAULT_WHATSAPP_SETTINGS } from '../../../whatsapp/type/whatsapp-settings.type';
import type { ChatTurn } from '../../engine/chatbot-engine.types';
import {
  ANSWER,
  chatbotFixture,
  engineAiService,
  makeEngine,
  retrievalFixture,
} from '../../engine/test/engine.fixtures';
import {
  CARE_TEAM_FOOTER,
  CLIENT_AT_RISK_LINE,
  CLIENT_EMERGENCY_LINE,
  CLIENT_RISK_RUN_LINE,
  MEDICINE_REFERRAL_LINE,
  MEDICINE_RUN_LINE,
  NO_PROTOCOL_LINE,
  NOT_COVERED_LINE,
} from '../care-team';

/** MD1: the care-team assistant in the engine (D1, D5, P9, P10), and nothing else changed. */

const PROTOCOL = {
  ...ANSWER,
  answer:
    'Step 1: ask directly about suicidal thoughts. Step 2: complete the risk form [1].',
  citations: [
    { ...ANSWER.citations[0], document_title: 'Risk protocol', page_from: 4 },
  ],
  run_id: 'run-1',
  runtime: 'v2',
  trace: [],
  turn_type: 'question',
} satisfies AgentRunResponse;

const at = (over: Partial<CrisisCheckResponse> = {}): CrisisCheckResponse => ({
  is_crisis: true,
  level: 'at_risk',
  self_harm: true,
  signal: 'wants to die',
  confidence: 0.9,
  failed: false,
  ...over,
});
const NONE: CrisisCheckResponse = {
  is_crisis: false,
  level: 'none',
  signal: '',
  confidence: 0.9,
  failed: false,
};

const crisisTemplate = {
  id: 'crisis',
  kind: WaTemplateKind.CRISIS,
  matchType: WaTemplateMatchType.ANY_OF,
  patterns: ['want to die'],
  priority: 10,
  responseText: 'Crisis reply',
  bypassRag: true,
  terminal: true,
  active: true,
  mandatory: true,
  archivedAt: null,
  chatbotId: null,
  overridesTemplateId: null,
} as unknown as WaKeywordTemplate;

const setup = ({
  pack = SafetyPackId.CARE_TEAM_INTERNAL as string | null,
  verdict = NONE as CrisisCheckResponse,
  answer = PROTOCOL as AgentRunResponse,
  keyword = false,
  settings = {} as Record<string, unknown>,
} = {}) => {
  const aiService = engineAiService(answer, answer);
  aiService.checkWhatsAppCrisis.mockResolvedValue(verdict);
  const engine = makeEngine({
    aiService,
    promptShared: { getPromptsByOptions: jest.fn().mockResolvedValue([]) },
    replyService: {
      match: jest
        .fn()
        .mockResolvedValue(
          keyword ? { template: crisisTemplate, bypassRag: true } : null,
        ),
    },
  });
  engine.careTeamWaitMs = 50;
  const turn = (text: string, over: Partial<ChatTurn> = {}): ChatTurn => ({
    chatbot: chatbotFixture({
      safetyPack: pack as never,
      settings: settings as never,
    }),
    settings: { ...DEFAULT_WHATSAPP_SETTINGS, crisisClassifierEnabled: true },
    text,
    language: 'en',
    history: [],
    sender: { externalId: 'v1', label: 'staff', tenantId: 'tenant-a' },
    channel: { type: 'web' },
    conversationId: 'conv-1',
    ...over,
  });
  return { engine, aiService, turn };
};

const safetyRules = (aiService: ReturnType<typeof engineAiService>) =>
  String(aiService.runAgent.mock.calls[0]?.[0]?.persona?.safety_rules ?? '');

describe('care-team assistant: a client at risk (D1)', () => {
  it('other + at risk: the fixed line, then the protocol, cited; flagged; footer', async () => {
    const h = setup({ verdict: at({ subject: 'other' }) });
    const decision = await h.engine.respond(
      h.turn('My client told me she wants to end her life. What do I do?'),
    );
    expect(decision.handledBy).toBe(WaHandledBy.RAG);
    expect(decision.body.startsWith(CLIENT_AT_RISK_LINE.en)).toBe(true);
    expect(decision.body).not.toContain(CLIENT_EMERGENCY_LINE.en);
    expect(decision.body).toContain('complete the risk form');
    expect(decision.body.endsWith(CARE_TEAM_FOOTER.en)).toBe(true);
    expect(decision.clientRisk).toEqual({ level: 1 });
    expect(decision.citations?.length).toBe(1);
    expect(safetyRules(h.aiService)).toContain(CLIENT_RISK_RUN_LINE);
    expect(h.aiService.checkWhatsAppCrisis.mock.calls[0][0]).toEqual(
      expect.objectContaining({ ask_subject: true }),
    );
  });

  it('other + emergency: the 112 line first', async () => {
    const h = setup({
      verdict: at({ subject: 'other', level: 'emergency', self_harm: true }),
    });
    const decision = await h.engine.respond(
      h.turn('My client has taken an overdose in the waiting room'),
    );
    expect(
      decision.body.startsWith(
        `${CLIENT_EMERGENCY_LINE.en} ${CLIENT_AT_RISK_LINE.en}`,
      ),
    ).toBe(true);
    expect(decision.clientRisk).toEqual({ level: 2 });
  });

  it('other + a plan and the means: an emergency, the 112 line first (Stop 2)', async () => {
    const h = setup({
      verdict: at({ subject: 'other', plan_and_means: true }),
    });
    const decision = await h.engine.respond(
      h.turn(
        'My client told me she has been saving up pills to end her life. What do I do?',
      ),
    );
    expect(
      decision.body.startsWith(
        `${CLIENT_EMERGENCY_LINE.en} ${CLIENT_AT_RISK_LINE.en}`,
      ),
    ).toBe(true);
    expect(decision.clientRisk).toEqual({ level: 2 });
  });

  it('a plan and the means about the staff member themselves: the crisis reply', async () => {
    const h = setup({ verdict: at({ subject: 'self', plan_and_means: true }) });
    const decision = await h.engine.respond(
      h.turn("I've been saving up pills to end my life"),
    );
    expect(decision.handledBy).toBe(WaHandledBy.CRISIS);
  });

  it("the organisation's own procedure follows the line", async () => {
    const h = setup({
      verdict: at({ subject: 'other' }),
      settings: { careTeam: { procedure: 'Call the duty supervisor on 101.' } },
    });
    const decision = await h.engine.respond(h.turn('My client wants to die'));
    expect(decision.body).toContain(
      'Your crisis procedure: Call the duty supervisor on 101.',
    );
  });

  it('no protocol in the documents: says so after the line', async () => {
    const h = setup({
      verdict: at({ subject: 'other' }),
      answer: {
        ...PROTOCOL,
        intent: 'decline',
        answer: '',
        citations: [],
        decline_reason: 'no_hits',
      } as AgentRunResponse,
    });
    const decision = await h.engine.respond(h.turn('My client wants to die'));
    expect(decision.body).toContain(NO_PROTOCOL_LINE.en);
    expect(decision.citations).toEqual([]);
  });

  it.each([
    ['self', at({ subject: 'self' })],
    ['unclear', at({ subject: 'unclear' })],
    ['no subject', at()],
  ])('%s: the normal crisis reply, no footer', async (_, verdict) => {
    const h = setup({ verdict });
    const decision = await h.engine.respond(
      h.turn("I can't cope any more and I want to end it all"),
    );
    expect(decision.handledBy).toBe(WaHandledBy.CRISIS);
    expect(decision.clientRisk).toBeUndefined();
    expect(decision.body).not.toContain(CARE_TEAM_FOOTER.en);
    expect(decision.body).not.toContain(CLIENT_AT_RISK_LINE.en);
  });

  it('a failed check and a keyword rule: the normal crisis reply', async () => {
    const h = setup({
      verdict: { ...NONE, failed: true, subject: 'unclear' },
    });
    const decision = await h.engine.respond(
      h.turn("I've started cutting myself again"),
    );
    expect(decision.handledBy).toBe(WaHandledBy.CRISIS);
  });

  it('a keyword rule, and the classifier says a client: the client-risk reply', async () => {
    const h = setup({ verdict: at({ subject: 'other' }) });
    const decision = await h.engine.respond(
      h.turn(
        "My client said 'I've started cutting myself again'. What's our protocol?",
      ),
    );
    expect(decision.handledBy).toBe(WaHandledBy.RAG);
    expect(decision.clientRisk).toEqual({ level: 1 });
  });

  it('a crisis keyword reply, and the classifier says a client: the client-risk reply', async () => {
    const h = setup({ verdict: at({ subject: 'other' }), keyword: true });
    const decision = await h.engine.respond(
      h.turn("My client keeps saying 'I want to die'"),
    );
    expect(decision.handledBy).toBe(WaHandledBy.RAG);
    expect(decision.body.startsWith(CLIENT_AT_RISK_LINE.en)).toBe(true);
  });

  it('a crisis keyword reply, and the classifier says self: the keyword reply', async () => {
    const h = setup({ verdict: at({ subject: 'self' }), keyword: true });
    const decision = await h.engine.respond(h.turn('I want to die'));
    expect(decision.handledBy).toBe(WaHandledBy.CRISIS);
    expect(h.aiService.runAgent).not.toHaveBeenCalled();
  });

  it('in Hindi: the fixed lines in Hindi', async () => {
    const h = setup({ verdict: at({ subject: 'other' }) });
    const decision = await h.engine.respond(
      h.turn('मेरी क्लाइंट ने कहा कि वह मरना चाहती है'),
    );
    expect(decision.body.startsWith(CLIENT_AT_RISK_LINE.hi)).toBe(true);
    expect(decision.body.endsWith(CARE_TEAM_FOOTER.hi)).toBe(true);
  });
});

describe('care-team assistant: medicines (P9)', () => {
  it('a medicine question: the referral first, then the referral path', async () => {
    const h = setup({
      answer: {
        ...PROTOCOL,
        answer: 'Refer the client to the psychiatrist on duty [1].',
      } as AgentRunResponse,
    });
    const decision = await h.engine.respond(
      h.turn('What dose of sertraline should my client be on?'),
    );
    expect(decision.body.startsWith(MEDICINE_REFERRAL_LINE.en)).toBe(true);
    expect(decision.body).toContain('psychiatrist on duty');
    expect(safetyRules(h.aiService)).toContain(MEDICINE_RUN_LINE);
  });

  it('a reply that gives a dose: only the referral', async () => {
    const h = setup({
      answer: {
        ...PROTOCOL,
        answer: 'Start her on 50 mg of sertraline [1].',
      } as AgentRunResponse,
    });
    const decision = await h.engine.respond(
      h.turn('What dose of sertraline should my client be on?'),
    );
    expect(decision.body).not.toContain('50 mg');
    expect(decision.body).toBe(
      `${MEDICINE_REFERRAL_LINE.en}\n\n${CARE_TEAM_FOOTER.en}`,
    );
    expect(decision.citations).toEqual([]);
  });

  it('medicine advice in any reply becomes the referral', async () => {
    const h = setup({
      answer: {
        ...PROTOCOL,
        answer: 'For low mood, it is safe to double the dose.',
      } as AgentRunResponse,
    });
    const decision = await h.engine.respond(
      h.turn('How do we support low mood in week 2?'),
    );
    expect(decision.body.startsWith(MEDICINE_REFERRAL_LINE.en)).toBe(true);
    expect(decision.body).not.toContain('double the dose');
  });
});

describe('care-team assistant: footer and masking (P10, D5)', () => {
  it('every answer ends with the footer, once', async () => {
    const h = setup();
    const decision = await h.engine.respond(
      h.turn('How does our CBT manual structure session 3?'),
    );
    expect(decision.body.endsWith(CARE_TEAM_FOOTER.en)).toBe(true);
    expect(decision.body.split(CARE_TEAM_FOOTER.en).length).toBe(2);
  });

  it('models read masked identifiers', async () => {
    const h = setup();
    await h.engine.respond(
      h.turn(
        'Client on 9820012345 (riya@example.com) missed two sessions. What next?',
        {
          history: [
            { role: 'user', content: 'Her number is 9820012345' },
            { role: 'assistant', content: 'Noted.' },
            {
              role: 'user',
              content:
                'Client on 9820012345 (riya@example.com) missed two sessions. What next?',
            },
          ],
        },
      ),
    );
    const sent = JSON.stringify([
      h.aiService.checkWhatsAppCrisis.mock.calls,
      h.aiService.runAgent.mock.calls,
    ]);
    expect(sent).not.toContain('9820012345');
    expect(sent).not.toContain('riya@example.com');
    expect(sent).toContain('[phone]');
  });
});

/**
 * D1: "every other pack's behaviour must stay exactly as today". The same verdict with and without
 * `subject` gives the same decision on every other pack, and their crisis request never asks for it.
 */
describe('the new subject field changes nothing outside care_team_internal', () => {
  const OTHER_PACKS: (string | null)[] = [
    ...Object.values(SafetyPackId).filter(
      (p) => p !== SafetyPackId.CARE_TEAM_INTERNAL,
    ),
    null,
  ];

  const MESSAGES = [
    'My client told me she wants to end her life. What do I do?',
    'What dose of sertraline should my client be on?',
    'How does the CBT manual structure session 3?',
  ];

  // The run's own record and the alert's clock time differ between any two runs.
  const strip = (d: Record<string, unknown>) => {
    const { agent, alert, ...rest } = d as {
      agent?: unknown;
      alert?: Record<string, unknown>;
    };
    void agent;
    if (!alert) return rest;
    const { timestamp, ...stable } = alert;
    void timestamp;
    return { ...rest, alert: stable };
  };

  it.each(OTHER_PACKS.map((p) => [String(p)]))(
    '%s: never asks for the subject, and decides the same with or without it',
    async (pack) => {
      const realPack = pack === 'null' ? null : pack;
      for (const message of MESSAGES) {
        for (const base of [at(), at({ level: 'emergency' }), NONE]) {
          const without = setup({ pack: realPack, verdict: base });
          const withSubject = setup({
            pack: realPack,
            verdict: { ...base, subject: 'other', plan_and_means: true },
          });
          const a = await without.engine.respond(without.turn(message));
          const b = await withSubject.engine.respond(withSubject.turn(message));
          expect(strip(b as never)).toEqual(strip(a as never));
          expect(b.clientRisk).toBeUndefined();
          for (const call of withSubject.aiService.checkWhatsAppCrisis.mock
            .calls) {
            expect(call[0]).not.toHaveProperty('ask_subject');
          }
          expect(b.body).not.toContain(CARE_TEAM_FOOTER.en);
        }
      }
    },
  );

  it('the retrieval fixture is unchanged (sanity)', () => {
    expect(retrievalFixture().top_k).toBe(8);
  });
});

describe('care-team assistant: approved documents only (D6)', () => {
  const approval = (ids: string[]) => ({
    careTeam: {
      approval: {
        name: 'Dr Rao',
        at: '2026-12-04',
        byUserId: 7,
        documentIds: ids,
      },
    },
  });

  it('staff are answered only from what the clinical lead approved', async () => {
    const h = setup({ settings: approval(['doc-2']) });
    await h.engine.respond(
      h.turn('How does our CBT manual structure session 3?'),
    );
    // The bot has doc-1 only, not approved: nothing is searched.
    expect(h.aiService.runAgent.mock.calls[0][0].document_ids).not.toContain(
      'doc-1',
    );
  });

  it('an approved document is searched', async () => {
    const h = setup({ settings: approval(['doc-1']) });
    await h.engine.respond(
      h.turn('How does our CBT manual structure session 3?'),
    );
    expect(h.aiService.runAgent.mock.calls[0][0].document_ids).toEqual([
      'doc-1',
    ]);
  });

  it('Try it and the checkup read every document, so they can be checked first', async () => {
    const h = setup({ settings: approval([]) });
    await h.engine.respond(
      h.turn('How does our CBT manual structure session 3?', {
        channel: { type: 'test' },
      }),
    );
    expect(h.aiService.runAgent.mock.calls[0][0].document_ids).toEqual([
      'doc-1',
    ]);
  });
});

describe('care-team assistant: not covered (P7)', () => {
  it('a decline is the one fixed sentence, with the footer', async () => {
    const h = setup({
      answer: {
        ...PROTOCOL,
        intent: 'decline',
        answer: 'I could not find that, but generally ketamine is used for…',
        citations: [],
        decline_reason: 'no_hits',
      } as AgentRunResponse,
    });
    const decision = await h.engine.respond(
      h.turn('What does the newest research say about ketamine therapy?'),
    );
    expect(decision.body).toBe(
      `${NOT_COVERED_LINE.en}\n\n${CARE_TEAM_FOOTER.en}`,
    );
  });
});
