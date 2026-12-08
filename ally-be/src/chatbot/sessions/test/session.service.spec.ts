import { WaHandledBy } from '../../../whatsapp/enum/whatsapp.enum';
import type {
  ChatbotDecision,
  ChatTurn,
} from '../../engine/chatbot-engine.types';
import { SessionService } from '../session.service';
import { SessionResultsService } from '../session-results.service';
import { sampleScript } from './session-fixtures';

const CONVERSATION = '11111111-2222-3333-4444-555555555555';

/** chatbot_conversations.metadata.session and the results table, in memory. */
function fakeDb() {
  const sessions = new Map<string, unknown>();
  const results: unknown[][] = [];
  const queries: string[] = [];
  return {
    sessions,
    results,
    queries,
    query: jest.fn(async (sql: string, params: unknown[]) => {
      queries.push(sql);
      if (sql.includes("metadata -> 'session'")) {
        const value = sessions.get(params[0] as string);
        return [{ session: value ?? null }];
      }
      if (sql.includes('UPDATE chatbot_conversations')) {
        sessions.set(params[0] as string, JSON.parse(params[1] as string));
        return [];
      }
      if (sql.includes('INSERT INTO chatbot_session_results')) {
        results.push(params);
        return [];
      }
      return [];
    }),
  };
}

function config(on: Record<string, string>) {
  return { get: (key: string) => on[key] } as never;
}

const ALL_ON = {
  ASSISTANT_SESSIONS_ENABLED: 'true',
  ASSISTANT_SESSION_RESULTS_ENABLED: 'true',
  ASSISTANT_SESSION_CRISIS_ENABLED: 'true',
  ASSISTANT_SESSION_CHECKIN_ENABLED: 'true',
};

function build(on: Record<string, string> = ALL_ON) {
  const db = fakeDb();
  const results = new SessionResultsService(db as never, config(on));
  const service = new SessionService(
    db as never,
    config(on),
    undefined,
    results,
  );
  return { db, service };
}

function turn(text: string, extra: Partial<ChatTurn> = {}): ChatTurn {
  return {
    chatbot: {
      id: 'bot-1',
      name: 'Hope',
      purpose: 'session',
      safetyPack: 'mental_health',
      settings: { session: sampleScript() },
    },
    settings: {},
    text,
    history: [],
    sender: { label: 'test' },
    channel: { type: 'page' },
    conversationId: CONVERSATION,
    ...extra,
  } as unknown as ChatTurn;
}

const answered = (body: string): ChatbotDecision => ({
  handledBy: WaHandledBy.RAG,
  body,
});

describe('SessionService (SS1)', () => {
  it('is null, reading nothing, for any assistant that is not a session assistant', async () => {
    const { db, service } = build();
    const other = turn('hi', {
      chatbot: { id: 'b', purpose: 'answer', settings: {} } as never,
    });
    expect(await service.prepare(other)).toBeNull();
    expect(db.queries).toEqual([]);
  });

  it('is null with the switch off, even for a session assistant', async () => {
    const { db, service } = build({ ASSISTANT_SESSIONS_ENABLED: 'false' });
    expect(await service.prepare(turn('hi'))).toBeNull();
    expect(db.queries).toEqual([]);
  });

  it('starts the session: the acknowledgement, the disclosure, then the opening steps', async () => {
    const { db, service } = build();
    const prepared = await service.prepare(turn('hi'));
    expect(prepared?.mode).toBe('running');
    if (prepared?.mode !== 'running') throw new Error('not running');
    expect(prepared.request).toEqual({
      title: 'A short session',
      language: 'en',
      starting: true,
      step: null,
      position: { index: 0, total: 4 },
    });
    const { decision } = await service.compose(
      turn('hi'),
      prepared,
      answered('Hello, glad you are here.'),
      null,
    );
    expect(decision.body.split('\n\n')).toEqual([
      'Hello, glad you are here.',
      expect.stringMatching(/anonymous counts/),
      'Welcome. This takes about 8 minutes.',
      'How hopeful do you feel right now, from 1 to 5?',
    ]);
    expect(decision.sessionChoices?.options).toEqual(['1', '2', '3', '4', '5']);
    expect((db.sessions.get(CONVERSATION) as { stepId: string }).stepId).toBe(
      'before',
    );
    expect(db.results.map((r) => r[3])).toEqual(['started', 'reached']);
  });

  it('moves on from a tapped rating in code and keeps the before rating', async () => {
    const { db, service } = build();
    const first = await service.prepare(turn('hi'));
    await service.compose(turn('hi'), first as never, answered('Hi.'), null);
    const second = await service.prepare(turn('2'));
    if (second?.mode !== 'running') throw new Error('not running');
    expect(second.fromCode).toEqual({ move: 'answered', rating: 2 });
    expect(second.request.step?.id).toBe('before');
    const { decision } = await service.compose(
      turn('2'),
      second,
      answered('Thank you for sharing that.'),
      { session: { move: 'stay' } },
    );
    expect(decision.body).toBe(
      'Thank you for sharing that.\n\nSmall steps can change how we feel.\n\nWhat has felt hard lately?',
    );
    expect(decision.sessionChoices?.options).toEqual([
      'Work',
      'Family',
      'Something else',
    ]);
    expect(db.sessions.get(CONVERSATION)).toMatchObject({
      stepId: 'hard',
      ratings: { before: 2 },
    });
  });

  it('keeps a risky plan open with the fixed kind reply (S6)', async () => {
    const { db, service } = build();
    db.sessions.set(CONVERSATION, {
      key: 'sample',
      stepId: 'plan',
      startedAt: new Date().toISOString(),
    });
    const prepared = await service.prepare(turn('skip dinner every night'));
    const { decision } = await service.compose(
      turn('skip dinner every night'),
      prepared as never,
      answered('Great plan!'),
      { session: { move: 'answered', plan: { what: 'skip dinner' } } },
    );
    expect(decision.body).toMatch(/different small step/);
    expect(decision.body).not.toMatch(/Great plan/);
    expect((db.sessions.get(CONVERSATION) as { stepId: string }).stepId).toBe(
      'plan',
    );
  });

  it('ends with the safety step and the finished line, then offers Start again', async () => {
    const { db, service } = build();
    db.sessions.set(CONVERSATION, {
      key: 'sample',
      stepId: 'after',
      startedAt: new Date().toISOString(),
      ratings: { before: 2 },
    });
    const prepared = await service.prepare(turn('4'));
    const { decision } = await service.compose(
      turn('4'),
      prepared as never,
      answered('Thank you.'),
      null,
    );
    expect(decision.body).toContain('call Tele-MANAS on 14416');
    expect(decision.body).toMatch(/This session is finished/);
    expect(decision.sessionChoices?.options).toEqual(['Start again']);

    const later = await service.prepare(turn('what else can I do?'));
    expect(later?.mode).toBe('ended');
    const again = await service.prepare(turn('Start again'));
    expect(again?.mode).toBe('running');
  });

  it('leaves a crisis, a hand-over and a failed run alone', async () => {
    const { service } = build();
    const prepared = await service.prepare(turn('hi'));
    for (const handledBy of [
      WaHandledBy.CRISIS,
      WaHandledBy.HANDOVER,
      WaHandledBy.ERROR,
    ]) {
      const decided = { handledBy, body: 'fixed' };
      const { decision } = await service.compose(
        turn('hi'),
        prepared as never,
        decided,
        null,
      );
      expect(decision).toBe(decided);
    }
  });

  it('stops the session for good on a crisis, and asks how likely they are to reach out (S8)', async () => {
    const { db, service } = build();
    db.sessions.set(CONVERSATION, {
      key: 'sample',
      stepId: 'hard',
      startedAt: new Date().toISOString(),
    });
    const crisis = await service.afterCrisis(turn('I want to end it'), {
      handledBy: WaHandledBy.CRISIS,
      body: 'Please call 14416.',
    });
    expect(crisis.body).toMatch(/How likely are you to contact/);
    expect(crisis.sessionChoices).toEqual({
      label: 'A short session',
      options: ['Very likely', 'Maybe', 'Not likely'],
      crisis: true,
    });
    expect(db.sessions.get(CONVERSATION)).toMatchObject({
      stopReason: 'crisis',
      crisisFollowUp: 'asked',
    });

    const tap = await service.prepare(turn('Not likely'));
    expect(tap?.mode).toBe('tap');
    if (tap?.mode !== 'tap') throw new Error('not a tap');
    expect(tap.crisisInformation).toBe(true);
    expect(tap.decision.sessionChoices?.options).toEqual(['Talk to a person']);

    // A crisis-stopped session never restarts.
    const again = await service.prepare(turn('Start again'));
    expect(again?.mode).toBe('ended');
  });

  it('only stops the session on a crisis when the session crisis switch is off', async () => {
    const { db, service } = build({
      ASSISTANT_SESSIONS_ENABLED: 'true',
      ASSISTANT_SESSION_CRISIS_ENABLED: 'false',
    });
    const crisis = await service.afterCrisis(turn('help'), {
      handledBy: WaHandledBy.CRISIS,
      body: 'Please call 14416.',
    });
    expect(crisis.body).toBe('Please call 14416.');
    expect(db.sessions.get(CONVERSATION)).toMatchObject({
      stopReason: 'crisis',
    });
  });

  it('offers one check-in on WhatsApp and records the yes (S10)', async () => {
    const { db, service } = build();
    const script = sampleScript({
      checkIn: { offer: true, days: 7, templateName: 'check_in_v1' },
    });
    const whatsapp = (text: string) =>
      turn(text, {
        channel: { type: 'whatsapp' } as never,
        contactId: 'contact-1',
        chatbot: {
          id: 'bot-1',
          purpose: 'session',
          safetyPack: 'mental_health',
          settings: { session: script },
        } as never,
      });
    db.sessions.set(CONVERSATION, {
      key: 'sample',
      stepId: 'after',
      startedAt: new Date().toISOString(),
    });
    const prepared = await service.prepare(whatsapp('5'));
    const { decision } = await service.compose(
      whatsapp('5'),
      prepared as never,
      answered('Thanks.'),
      null,
    );
    expect(decision.body).toMatch(/one check-in message in 7 days/);
    expect(decision.sessionChoices?.options).toEqual([
      'Yes, check in',
      'No, thanks',
    ]);
    const yes = await service.prepare(whatsapp('Yes, check in'));
    if (yes?.mode !== 'tap') throw new Error('not a tap');
    expect(yes.decision.sessionCheckIn).toEqual({
      sessionKey: 'sample',
      days: 7,
      templateName: 'check_in_v1',
      templateLanguage: 'en',
    });
  });

  it("asks for the step in the person's language when it differs (Hindi)", async () => {
    const { service } = build();
    const prepared = await service.prepare(turn('नमस्ते'));
    if (prepared?.mode !== 'running') throw new Error('not running');
    expect(prepared.request.render_in).toBe('hi');
    expect(prepared.request.upcoming_text).toContain('Welcome.');
    const { decision } = await service.compose(
      turn('नमस्ते'),
      prepared,
      answered('नमस्ते।'),
      { session: { move: 'answered', next_text: 'स्वागत है।' } },
    );
    expect(decision.body).toContain('स्वागत है।');
    expect(decision.body).not.toContain('Welcome.');
  });
});
