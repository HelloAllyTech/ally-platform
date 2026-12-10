import { WaHandledBy } from '../../../whatsapp/enum/whatsapp.enum';
import { whatsappReplyFor } from '../../actions/whatsapp-parts';
import type {
  ChatbotDecision,
  ChatTurn,
} from '../../engine/chatbot-engine.types';
import {
  libraryAsk,
  libraryOf,
  libraryWithSession,
  menuLabel,
  menuPage,
  moreSessionsLabel,
  parseSessionLibrary,
  SESSION_LIBRARY_LIMITS,
  seeSessionsLabel,
  sessionLibraryProblems,
  suggestedSessions,
  type LibrarySession,
} from '../session-library';
import { sessionSettingsRefusal } from '../session-settings';
import { SessionResultsService } from '../session-results.service';
import { SessionService } from '../session.service';
import { sampleScript } from './session-fixtures';

const CONVERSATION = '11111111-2222-3333-4444-555555555555';

const sleep = sampleScript({ key: 'sleep', title: 'Sleeping better' });
const worry = sampleScript({ key: 'worry', title: 'Worrying less' });

/** A bot with its own session and two more, its own listed first. */
const LIBRARY = {
  sessions: [
    { title: 'Feeling hopeful' },
    {
      title: 'Sleeping better',
      description: 'Small steps for a better night',
      script: sleep,
    },
    { title: 'Worrying less', script: worry },
  ],
};

/** chatbot_conversations.metadata.session and the results table, in memory. */
function fakeDb() {
  const sessions = new Map<string, unknown>();
  const results: unknown[][] = [];
  return {
    sessions,
    results,
    query: jest.fn(async (sql: string, params: unknown[]) => {
      if (sql.includes("metadata -> 'session'")) {
        return [{ session: sessions.get(params[0] as string) ?? null }];
      }
      if (sql.includes('UPDATE chatbot_conversations')) {
        sessions.set(params[0] as string, JSON.parse(params[1] as string));
        return [];
      }
      if (sql.includes('INSERT INTO chatbot_session_results')) {
        results.push(params);
      }
      return [];
    }),
  };
}

const ON = {
  ASSISTANT_SESSIONS_ENABLED: 'true',
  ASSISTANT_SESSION_RESULTS_ENABLED: 'true',
  ASSISTANT_SESSION_CRISIS_ENABLED: 'true',
};
const config = (on: Record<string, string>) =>
  ({ get: (key: string) => on[key] }) as never;

function build(suggester?: { suggest: jest.Mock }) {
  const db = fakeDb();
  const results = new SessionResultsService(db as never, config(ON));
  const service = new SessionService(
    db as never,
    config(ON),
    undefined,
    results,
    suggester as never,
  );
  return { db, service };
}

function turn(
  text: string,
  settings: Record<string, unknown> = {
    session: sampleScript(),
    sessionLibrary: LIBRARY,
  },
  extra: Partial<ChatTurn> = {},
): ChatTurn {
  return {
    chatbot: {
      id: 'bot-1',
      name: 'Hope',
      purpose: 'session',
      safetyPack: 'mental_health',
      settings,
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
const earlier = [
  { role: 'user', content: 'hi' },
  { role: 'assistant', content: 'Hello.' },
];

/** A library of `n` sessions besides the bot's own. */
const many = (n: number) => ({
  session: sampleScript(),
  sessionLibrary: {
    sessions: Array.from({ length: n }, (_, i) => ({
      title: `Session ${i + 1}`,
      script: sampleScript({ key: `s${i + 1}`, title: `Session ${i + 1}` }),
    })),
  },
});

describe('the session library (Good Bots phase 5)', () => {
  describe('which sessions a bot has', () => {
    it('is its one session when it has no library, and nothing without a session', () => {
      expect(libraryOf({})).toEqual([]);
      const one = libraryOf({ session: sampleScript() });
      expect(one.map((s) => [s.id, s.title, s.own])).toEqual([
        ['sample', 'A short session', true],
      ]);
    });

    it('lists its own session where the library places it, or first', () => {
      expect(libraryOf({ session: sampleScript(), ...LIBRARY_AT(1) })).toEqual([
        expect.objectContaining({ id: 'sleep', own: false }),
        expect.objectContaining({
          id: 'sample',
          title: 'Feeling hopeful',
          own: true,
        }),
      ]);
      const unplaced = libraryOf({
        session: sampleScript(),
        sessionLibrary: { sessions: [{ title: 'Sleep', script: sleep }] },
      });
      expect(unplaced.map((s) => s.id)).toEqual(['sample', 'sleep']);
    });

    it('leaves out a script that no longer validates, a repeated key or title, and its own key', () => {
      const library = libraryOf({
        session: sampleScript(),
        sessionLibrary: {
          sessions: [
            { title: 'Broken', script: { key: 'broken', steps: [] } },
            { title: 'Sleeping better', script: sleep },
            { title: 'Sleep again', script: sleep },
            { title: 'sleeping BETTER', script: worry },
            { title: 'Mine', script: sampleScript() },
          ],
        },
      });
      expect(library.map((s) => s.id)).toEqual(['sample', 'sleep']);
    });

    it('runs a library with no session of its own', () => {
      const library = libraryOf({ sessionLibrary: LIBRARY });
      expect(library.map((s) => s.id)).toEqual(['sleep', 'worry']);
    });
  });

  describe('what can be saved', () => {
    it('accepts a library, an array of sessions, and null', () => {
      expect(sessionLibraryProblems(LIBRARY)).toEqual([]);
      expect(sessionLibraryProblems(LIBRARY.sessions)).toEqual([]);
      expect(sessionLibraryProblems(null)).toEqual([]);
      expect(parseSessionLibrary(LIBRARY.sessions)).toEqual({
        sessions: LIBRARY.sessions,
      });
    });

    it('refuses long, repeated or reserved names, two own entries and repeated keys', () => {
      const paths = (value: unknown) =>
        sessionLibraryProblems(value).map((p) => p.path);
      expect(paths([{ title: 'x'.repeat(25), script: sleep }])).toEqual([
        'sessions[0].title',
      ]);
      expect(
        paths([
          { title: 'Sleep', script: sleep },
          { title: 'SLEEP', script: worry },
        ]),
      ).toEqual(['sessions[1].title']);
      for (const word of ['Menu', 'Start again', 'See sessions', 'मेनू']) {
        expect(paths([{ title: word, script: sleep }])).toEqual([
          'sessions[0].title',
        ]);
      }
      expect(paths([{ title: 'One' }, { title: 'Two' }])).toEqual([
        'sessions[1].script',
      ]);
      expect(
        paths([
          { title: 'Sleep', script: sleep },
          { title: 'Also sleep', script: sleep },
        ]),
      ).toEqual(['sessions[1].script.key']);
      expect(paths({ sessions: [], suggest: 'yes' })).toEqual(['suggest']);
      expect(paths('a menu')).toEqual(['sessionLibrary']);
    });

    it('checks each script by the guided session’s own rules', () => {
      const problems = sessionLibraryProblems([
        {
          title: 'Short',
          script: { ...sleep, steps: sleep.steps.slice(0, 1) },
        },
      ]);
      expect(problems.length).toBeGreaterThan(0);
      expect(problems[0].path).toMatch(/^sessions\[0\]\.script\./);
    });

    it(`holds up to ${SESSION_LIBRARY_LIMITS.maxSessions} sessions, its own included`, () => {
      const sessions = Array.from({ length: 21 }, (_, i) => ({
        title: `Session ${i + 1}`,
        script: sampleScript({ key: `s${i + 1}` }),
      }));
      expect(sessionLibraryProblems(sessions).map((p) => p.path)).toContain(
        'sessions',
      );
      expect(
        libraryWithSession(sessions.slice(0, 20), sampleScript()).map(
          (p) => p.path,
        ),
      ).toEqual(['sessions']);
    });

    it('never takes a sign-off sent with a library script', () => {
      const parsed = parseSessionLibrary([
        {
          title: 'Sleep',
          script: { ...sleep, signedOff: { by: 'someone', at: '2026-12-01' } },
        },
      ]);
      expect(parsed?.sessions[0].script?.signedOff).toBeUndefined();
    });

    it('on a settings save: needs the bot’s own session for an entry without a script, and its key free', () => {
      const refusal = (library: unknown, session: unknown = undefined) =>
        sessionSettingsRefusal(
          {},
          { sessionLibrary: library, session } as never,
          true,
        );
      expect(refusal([{ title: 'Mine' }])?.errorCode).toBe(
        'session_library_invalid',
      );
      expect(refusal([{ title: 'Mine' }], sampleScript())).toBeNull();
      expect(
        refusal([{ title: 'Copy', script: sampleScript() }], sampleScript())
          ?.details.problems,
      ).toEqual([expect.objectContaining({ path: 'sessions[0].script.key' })]);
      expect(
        sessionSettingsRefusal({}, { sessionLibrary: LIBRARY } as never, false)
          ?.errorCode,
      ).toBe('sessions_unavailable');
    });
  });

  describe('the menu', () => {
    const library = (n: number) => libraryOf(many(n));

    it('fits ten sessions in one WhatsApp list', () => {
      const page = menuPage(library(9), 1, 'en');
      expect(page.options).toHaveLength(10);
      expect(page.pages).toBe(1);
      const reply = whatsappReplyFor(
        'Pick one.',
        {
          choices: {
            list: menuLabel('en'),
            options: page.options.map((label, i) => ({
              kind: 'choose',
              label,
              token: `t${i}`,
            })),
          },
        } as never,
        'en',
      );
      expect(reply.interactive?.type).toBe('list');
      if (reply.interactive?.type !== 'list') throw new Error('not a list');
      expect(reply.interactive.sections[0].title).toBe('Sessions');
      const rows = reply.interactive.sections.flatMap((s) => s.rows);
      expect(rows).toHaveLength(10);
      expect(rows.every((r) => r.title.length <= 24)).toBe(true);
      // A grouped page is one list too: nine sessions and its More row.
      expect(menuPage(library(19), 1, 'en').options).toHaveLength(10);
    });

    it('groups more than ten: nine sessions and a More row on each page, the last going back', () => {
      const all = library(19);
      const first = menuPage(all, 1, 'en');
      expect(first.pages).toBe(3);
      expect(first.options).toHaveLength(10);
      expect(first.options[9]).toBe('More sessions (2/3)');
      const last = menuPage(all, 3, 'en');
      expect(last.options).toEqual([
        'Session 18',
        'Session 19',
        'More sessions (1/3)',
      ]);
      expect(menuPage(all, 99, 'en').page).toBe(3);
    });

    it('reads MENU, See sessions, a More row and a session’s name', () => {
      const all = library(19);
      expect(libraryAsk('MENU', all)).toEqual({ kind: 'menu' });
      expect(libraryAsk(' Menu. ', all)).toEqual({ kind: 'menu' });
      expect(libraryAsk('मेनू', all)).toEqual({ kind: 'menu' });
      expect(libraryAsk('See sessions', all)).toEqual({ kind: 'see' });
      expect(libraryAsk('More sessions (3/3)', all)).toEqual({
        kind: 'page',
        page: 3,
      });
      expect(libraryAsk('और सत्र (2/3)', all)).toEqual({
        kind: 'page',
        page: 2,
      });
      expect(libraryAsk('session 12', all)).toEqual({
        kind: 'pick',
        session: expect.objectContaining({ id: 's12' }),
      });
      expect(libraryAsk('I would like the menu please', all)).toBeNull();
    });

    it('keeps every label inside WhatsApp’s limits in English, Hindi and Hinglish', () => {
      for (const language of ['en', 'hi', 'hi-latn'] as const) {
        expect(menuLabel(language).length).toBeLessThanOrEqual(24);
        expect(moreSessionsLabel(language, 2, 3).length).toBeLessThanOrEqual(
          24,
        );
        expect(seeSessionsLabel(language).length).toBeLessThanOrEqual(20);
      }
    });
  });

  describe('suggested sessions', () => {
    const all: LibrarySession[] = libraryOf({
      session: sampleScript(),
      sessionLibrary: LIBRARY,
    });

    it('keeps only ids in the library, once each, and three at most', () => {
      expect(
        suggestedSessions(
          '{"sessions":["sleep","nope","sleep","worry","sample","x"]}',
          all,
        ).map((s) => s.id),
      ).toEqual(['sleep', 'worry', 'sample']);
      expect(
        suggestedSessions('{"sessions":["a","b","c","d","sleep"]}', all).map(
          (s) => s.id,
        ),
      ).toEqual(['sleep']);
    });

    it('is none for anything that isn’t its JSON', () => {
      expect(suggestedSessions('sleep', all)).toEqual([]);
      expect(suggestedSessions('{"sessions":"sleep"}', all)).toEqual([]);
      expect(suggestedSessions(null, all)).toEqual([]);
    });
  });

  describe('on a running bot', () => {
    it('a library of one runs exactly as a single session: Start again at the end, no menu', async () => {
      for (const settings of [
        { session: sampleScript() },
        {
          session: sampleScript(),
          sessionLibrary: { sessions: [{ title: 'Feeling hopeful' }] },
        },
      ]) {
        const { db, service } = build();
        const first = await service.prepare(turn('hi', settings));
        expect(first?.mode).toBe('running');
        if (first?.mode !== 'running') throw new Error('not running');
        expect(first.library).toBeUndefined();
        expect(first.request.title).toBe('A short session');

        db.sessions.set(CONVERSATION, {
          key: 'sample',
          stepId: 'after',
          startedAt: new Date().toISOString(),
        });
        const end = await service.prepare(turn('4', settings));
        const { decision } = await service.compose(
          turn('4', settings),
          end as never,
          answered('Thank you.'),
          null,
        );
        expect(decision.body).toMatch(/tap Start again/);
        expect(decision.sessionChoices).toEqual({
          label: 'A short session',
          options: ['Start again'],
        });
        const menu = await service.prepare(turn('menu', settings));
        expect(menu?.mode).toBe('ended');
      }
    });

    it('opens with the menu on the first reply, then a See sessions button', async () => {
      const { service } = build();
      const first = await service.prepare(turn('hi'));
      expect(first?.mode).toBe('library');
      if (first?.mode !== 'library') throw new Error('not idle');
      expect(first.first).toBe(true);
      const reply = await service.afterLibrary(first, answered('Hello.'), {
        calm: true,
      });
      expect(reply.body).toMatch(/^Hello\.\n\nWhich session would you like/);
      expect(reply.sessionChoices).toEqual({
        label: 'Sessions',
        options: ['Feeling hopeful', 'Sleeping better', 'Worrying less'],
      });

      const later = await service.prepare(
        turn('what is this?', undefined, { history: earlier } as never),
      );
      if (later?.mode !== 'library') throw new Error('not idle');
      const next = await service.afterLibrary(later, answered('A coach.'), {
        calm: true,
      });
      expect(next.body).toBe('A coach.');
      expect(next.sessionChoices?.options).toEqual(['See sessions']);
    });

    it('shows the menu, in code, for MENU and See sessions, and pages past ten', async () => {
      const { service } = build();
      for (const text of ['MENU', 'See sessions']) {
        const menu = await service.prepare(turn(text));
        expect(menu?.mode).toBe('menu');
        if (menu?.mode !== 'menu') throw new Error('no menu');
        expect(menu.decision.handledBy).toBe(WaHandledBy.TEMPLATE);
        expect(menu.decision.sessionChoices?.options).toHaveLength(3);
      }
      const page = await service.prepare(turn('More sessions (2/3)', many(19)));
      if (page?.mode !== 'menu') throw new Error('no menu');
      expect(page.decision.sessionChoices?.options[0]).toBe('Session 9');
      expect(page.decision.retrievalMeta?.sessionLibrary).toEqual({
        menu: { page: 2, pages: 3 },
      });
    });

    it('starts the session picked from the menu, through the guided session’s own start', async () => {
      const { db, service } = build();
      const picked = await service.prepare(turn('Sleeping better'));
      expect(picked?.mode).toBe('running');
      if (picked?.mode !== 'running') throw new Error('not running');
      expect(picked.script.key).toBe('sleep');
      expect(picked.state).toBeNull();
      expect(picked.request.starting).toBe(true);
      await service.compose(
        turn('Sleeping better'),
        picked,
        answered('Let’s begin.'),
        null,
      );
      expect(db.sessions.get(CONVERSATION)).toMatchObject({
        key: 'sleep',
        stepId: 'before',
      });
      expect(
        await service.inProgress(turn('x').chatbot, CONVERSATION),
      ).toMatchObject({ script: { key: 'sleep' }, step: { id: 'before' } });

      // Part-way through, a session's name is an answer to its step, not a pick.
      const next = await service.prepare(turn('Worrying less'));
      expect(next?.mode).toBe('running');
      if (next?.mode !== 'running') throw new Error('not running');
      expect(next.script.key).toBe('sleep');
    });

    it('MENU part-way through ends the session as a stop does, then shows the menu', async () => {
      const { db, service } = build();
      db.sessions.set(CONVERSATION, {
        key: 'sleep',
        stepId: 'hard',
        startedAt: new Date().toISOString(),
      });
      const menu = await service.prepare(turn('menu'));
      if (menu?.mode !== 'menu') throw new Error('no menu');
      const lines = menu.decision.body.split('\n\n');
      expect(lines[0]).toBe('We’ll leave this session here.');
      expect(lines).toContain('Small steps can change how we feel.');
      expect(lines).toContain(
        'If you need more help, call Tele-MANAS on 14416.',
      );
      expect(lines[lines.length - 1]).toMatch(/Which session/);
      expect(menu.decision.sessionChoices?.options).toEqual([
        'Feeling hopeful',
        'Sleeping better',
        'Worrying less',
      ]);
      expect(db.sessions.get(CONVERSATION)).toMatchObject({
        key: 'sleep',
        stopReason: 'person',
      });
      expect(db.results.map((r) => r[1])).toEqual(['sleep']);
      // The session no longer waits: the next message is answered with no session.
      expect((await service.prepare(turn('thanks')))?.mode).toBe('library');
    });

    it('ends a library session with the menu, or one See sessions button beside "Was this helpful?"', async () => {
      for (const [feedback, options] of [
        [undefined, ['Feeling hopeful', 'Sleeping better', 'Worrying less']],
        [{ afterAnAnswer: false, afterASession: true }, ['See sessions']],
      ] as const) {
        const settings = {
          session: sampleScript(),
          sessionLibrary: LIBRARY,
          ...(feedback ? { feedback } : {}),
        };
        const { db, service } = build();
        db.sessions.set(CONVERSATION, {
          key: 'worry',
          stepId: 'after',
          startedAt: new Date().toISOString(),
        });
        const end = await service.prepare(turn('4', settings));
        const { decision } = await service.compose(
          turn('4', settings),
          end as never,
          answered('Thank you.'),
          null,
        );
        expect(decision.body).toMatch(/Type MENU any time/);
        expect(decision.body).not.toMatch(/Start again/);
        expect(decision.sessionChoices).toEqual({
          label: 'Sessions',
          options,
        });
        expect(decision.retrievalMeta?.session).toMatchObject({ ended: true });
        // Start again still restarts the last session.
        const again = await service.prepare(turn('Start again', settings));
        if (again?.mode !== 'running') throw new Error('not running');
        expect(again.script.key).toBe('worry');
        expect(again.state).toBeNull();
      }
    });

    it('closes the library for the rest of the chat after a crisis', async () => {
      const { db, service } = build();
      const crisis = await service.afterCrisis(turn('I want to end it'), {
        handledBy: WaHandledBy.CRISIS,
        body: 'Please call 14416.',
      });
      expect(crisis.sessionChoices?.crisis).toBe(true);
      expect(db.sessions.get(CONVERSATION)).toMatchObject({
        stopReason: 'crisis',
      });
      // The crisis follow-up's taps still answer.
      expect((await service.prepare(turn('Not likely')))?.mode).toBe('tap');
      for (const text of ['menu', 'Sleeping better', 'hello']) {
        const prepared = await service.prepare(turn(text));
        expect(prepared?.mode).toBe('library');
        if (prepared?.mode !== 'library') throw new Error('not idle');
        expect(prepared.quiet).toBe(true);
        const decided = answered('Here for you.');
        expect(
          await service.afterLibrary(prepared, decided, { calm: true }),
        ).toBe(decided);
        expect(service.suggest(turn(text), prepared)).toBeNull();
      }
    });
  });

  describe('suggestions', () => {
    const settings = {
      session: sampleScript(),
      sessionLibrary: { ...LIBRARY, suggest: true },
    };

    async function idle(suggester?: { suggest: jest.Mock }) {
      const { service } = build(suggester);
      const prepared = await service.prepare(
        turn('I can’t sleep', settings, { history: earlier } as never),
      );
      if (prepared?.mode !== 'library') throw new Error('not idle');
      return { service, prepared };
    }

    it('asks only when the owner turned it on', async () => {
      const suggester = { suggest: jest.fn().mockResolvedValue([]) };
      const { service } = build(suggester);
      const off = await service.prepare(turn('I can’t sleep'));
      if (off?.mode !== 'library') throw new Error('not idle');
      expect(service.suggest(turn('I can’t sleep'), off)).toBeNull();
      const { prepared } = await idle(suggester);
      expect(prepared.suggest).toBe(true);
    });

    it('shows up to three beside an answer it wrote', async () => {
      const sleepSession = libraryOf(settings)[1];
      const suggester = {
        suggest: jest.fn().mockResolvedValue([sleepSession]),
      };
      const { service, prepared } = await idle(suggester);
      const suggested = service.suggest(
        turn('I can’t sleep', settings),
        prepared,
      );
      const reply = await service.afterLibrary(
        prepared,
        answered('That sounds hard.'),
        { suggested, calm: true },
      );
      expect(suggester.suggest).toHaveBeenCalledWith(
        'I can’t sleep',
        expect.any(Array),
        { chatbotId: 'bot-1', conversationId: CONVERSATION },
      );
      expect(reply.body).toBe(
        'That sounds hard.\n\nThis session might help. Type MENU to see them all.',
      );
      expect(reply.sessionChoices).toEqual({
        label: 'Sessions',
        options: ['Sleeping better'],
      });
      expect(reply.retrievalMeta?.sessionLibrary).toEqual({
        suggested: ['sleep'],
      });
    });

    it('shows nothing extra when the call fails', async () => {
      const suggester = {
        suggest: jest.fn().mockRejectedValue(new Error('down')),
      };
      const { service, prepared } = await idle(suggester);
      const reply = await service.afterLibrary(
        prepared,
        answered('That sounds hard.'),
        {
          suggested: service.suggest(turn('x', settings), prepared),
          calm: true,
        },
      );
      expect(reply.body).toBe('That sounds hard.');
      expect(reply.sessionChoices?.options).toEqual(['See sessions']);
    });

    it('never beside a crisis, an upset or unsure message, a decline or a reply code wrote', async () => {
      const sleepSession = libraryOf(settings)[1];
      const suggester = {
        suggest: jest.fn().mockResolvedValue([sleepSession]),
      };
      const { service, prepared } = await idle(suggester);
      const suggested = Promise.resolve([sleepSession]);
      for (const decided of [
        { handledBy: WaHandledBy.CRISIS, body: 'Please call 14416.' },
        { handledBy: WaHandledBy.HANDOVER, body: 'A person will reply.' },
        { handledBy: WaHandledBy.TEMPLATE, body: 'A fixed reply.' },
        { handledBy: WaHandledBy.ERROR, body: 'Sorry.' },
      ]) {
        expect(
          await service.afterLibrary(prepared, decided, {
            suggested,
            calm: true,
          }),
        ).toBe(decided);
      }
      const upset = answered('I hear you.');
      expect(
        await service.afterLibrary(prepared, upset, { suggested, calm: false }),
      ).toBe(upset);
      const declined = await service.afterLibrary(
        prepared,
        { handledBy: WaHandledBy.DECLINED, body: 'I don’t have that.' },
        { suggested, calm: true },
      );
      expect(declined.sessionChoices?.options).toEqual(['See sessions']);
    });
  });
});

/** The bot's own session placed second, after one more. */
function LIBRARY_AT(index: number) {
  const sessions: Record<string, unknown>[] = [
    { title: 'Sleeping better', script: sleep },
  ];
  sessions.splice(index, 0, { title: 'Feeling hopeful' });
  return { sessionLibrary: { sessions } };
}
