import { WaHandledBy } from '../../../whatsapp/enum/whatsapp.enum';
import type {
  ChatbotDecision,
  ChatTurn,
} from '../../engine/chatbot-engine.types';
import {
  choiceIndexOf,
  localizedScript,
  parseSessionScript,
  translationFor,
  scriptFingerprint,
  scriptWithSignOff,
  type SessionScript,
  sessionScriptProblems,
} from '../session-script';
import { differentLanguage, SessionService } from '../session.service';
import { withoutPracticeSteps } from '../session-practice';
import { sampleScript } from './session-fixtures';

const CONVERSATION = '11111111-2222-3333-4444-555555555555';

/** The sample script with a stored Hinglish and Hindi version, current for it. */
function translated(overrides: Partial<SessionScript> = {}): SessionScript {
  const base = sampleScript(overrides);
  const basedOn = scriptFingerprint(base);
  return {
    ...base,
    translations: {
      'hi-Latn': {
        review: 'needs_reader',
        basedOn,
        steps: [
          {
            id: 'welcome',
            text: 'Swagat hai. Ismein lagbhag 8 minute lagte hain.',
          },
          {
            id: 'before',
            text: 'Abhi aap kitni umeed mehsoos karte hain, 1 se 5 tak?',
          },
          { id: 'idea', text: 'Chhote kadam mood badal sakte hain.' },
          {
            id: 'hard',
            text: 'Haal mein kya mushkil laga hai?',
            choices: ['Kaam', 'Parivaar', 'Kuch aur'],
          },
          {
            id: 'plan',
            text: 'Is hafte aap kaunsa ek chhota kaam kar sakte hain, aur kab?',
          },
          {
            id: 'after',
            text: 'Ab aap kitni umeed mehsoos karte hain, 1 se 5 tak?',
          },
          {
            id: 'safety',
            text: 'Aur madad chahiye to Tele-MANAS ko 14416 par call kijiye.',
          },
        ],
      },
      hi: {
        review: 'needs_reader',
        basedOn,
        steps: [
          { id: 'welcome', text: 'स्वागत है। इसमें लगभग 8 मिनट लगते हैं।' },
          {
            id: 'before',
            text: 'अभी आप कितनी उम्मीद महसूस करते हैं, 1 से 5 तक?',
          },
          { id: 'idea', text: 'छोटे कदम मूड बदल सकते हैं।' },
          {
            id: 'hard',
            text: 'हाल में क्या मुश्किल लगा है?',
            choices: ['काम', 'परिवार', 'कुछ और'],
          },
          {
            id: 'plan',
            text: 'इस हफ़्ते आप कौन-सा एक छोटा काम कर सकते हैं, और कब?',
          },
          {
            id: 'after',
            text: 'अब आप कितनी उम्मीद महसूस करते हैं, 1 से 5 तक?',
          },
          {
            id: 'safety',
            text: 'और मदद चाहिए तो Tele-MANAS को 14416 पर कॉल कीजिए।',
          },
        ],
      },
    },
  };
}

function fakeDb() {
  const sessions = new Map<string, unknown>();
  return {
    sessions,
    query: jest.fn(async (sql: string, params: unknown[]) => {
      if (sql.includes("metadata -> 'session'")) {
        return [{ session: sessions.get(params[0] as string) ?? null }];
      }
      if (sql.includes('UPDATE chatbot_conversations')) {
        sessions.set(params[0] as string, JSON.parse(params[1] as string));
      }
      return [];
    }),
  };
}

function build(script: SessionScript = translated()) {
  const db = fakeDb();
  const service = new SessionService(
    db as never,
    {
      get: (k: string) =>
        k === 'ASSISTANT_SESSIONS_ENABLED' ? 'true' : undefined,
    } as never,
  );
  const turn = (text: string, language?: string): ChatTurn =>
    ({
      chatbot: {
        id: 'bot-1',
        name: 'Hope',
        purpose: 'session',
        safetyPack: 'mental_health',
        settings: { session: script },
      },
      settings: {},
      text,
      history: [],
      sender: { label: 'test' },
      channel: { type: 'page' },
      conversationId: CONVERSATION,
      ...(language ? { language } : {}),
    }) as unknown as ChatTurn;
  return { db, service, turn };
}

const ack = (body: string): ChatbotDecision => ({
  handledBy: WaHandledBy.RAG,
  body,
});

describe('session scripts stored per language (RX1 D1)', () => {
  it('runs a Hinglish writer through the stored Hinglish steps and buttons, in code', async () => {
    const { db, service, turn } = build();
    db.sessions.set(CONVERSATION, {
      key: 'sample',
      stepId: 'before',
      startedAt: new Date().toISOString(),
    });
    const said = 'mera mood theek nahi hai, 2';
    const prepared = await service.prepare(turn(said));
    if (prepared?.mode !== 'running') throw new Error('not running');
    // The run is told the step as the person reads it, and nothing is rendered per turn.
    expect(prepared.request.language).toBe('hi-Latn');
    expect(prepared.request.step?.text).toBe(
      'Abhi aap kitni umeed mehsoos karte hain, 1 se 5 tak?',
    );
    expect(prepared.request.render_in).toBeUndefined();
    const { decision } = await service.compose(
      turn(said),
      prepared,
      ack('Shukriya.'),
      {
        session: { move: 'answered', rating: 2 },
      },
    );
    expect(decision.body.split('\n\n')).toEqual([
      'Shukriya.',
      'Chhote kadam mood badal sakte hain.',
      'Haal mein kya mushkil laga hai?',
    ]);
    expect(decision.sessionChoices?.options).toEqual([
      'Kaam',
      'Parivaar',
      'Kuch aur',
    ]);
  });

  it('a Hinglish button, and the English button at the same place, both answer the step', async () => {
    for (const tapped of ['Parivaar', 'Family']) {
      const { db, service, turn } = build();
      db.sessions.set(CONVERSATION, {
        key: 'sample',
        stepId: 'hard',
        startedAt: new Date().toISOString(),
        language: 'hi-latn',
      });
      const prepared = await service.prepare(turn(tapped));
      if (prepared?.mode !== 'running') throw new Error('not running');
      expect(prepared.fromCode).toEqual({ move: 'answered' });
    }
  });

  it('a message with no language of its own keeps the session’s language', async () => {
    const { db, service, turn } = build();
    db.sessions.set(CONVERSATION, {
      key: 'sample',
      stepId: 'after',
      startedAt: new Date().toISOString(),
      language: 'hi-latn',
    });
    const prepared = await service.prepare(turn('4'));
    if (prepared?.mode !== 'running') throw new Error('not running');
    expect(prepared.language).toBe('hi-latn');
    const { decision } = await service.compose(
      turn('4'),
      prepared,
      ack(''),
      null,
    );
    expect(decision.body).toContain(
      'Aur madad chahiye to Tele-MANAS ko 14416 par call kijiye.',
    );
  });

  it('a Devanagari writer gets the Hindi steps', async () => {
    const { db, service, turn } = build();
    db.sessions.set(CONVERSATION, {
      key: 'sample',
      stepId: 'hard',
      startedAt: new Date().toISOString(),
    });
    const said = 'मेरे परिवार में झगड़े';
    const prepared = await service.prepare(turn(said));
    if (prepared?.mode !== 'running') throw new Error('not running');
    const { decision } = await service.compose(
      turn(said),
      prepared,
      ack('समझ सकते हैं।'),
      {
        session: { move: 'answered' },
      },
    );
    expect(decision.body).toContain(
      'इस हफ़्ते आप कौन-सा एक छोटा काम कर सकते हैं, और कब?',
    );
  });

  it('an English writer still reads the script as written', async () => {
    const { db, service, turn } = build();
    db.sessions.set(CONVERSATION, {
      key: 'sample',
      stepId: 'hard',
      startedAt: new Date().toISOString(),
    });
    const prepared = await service.prepare(turn('Work has been hard'));
    if (prepared?.mode !== 'running') throw new Error('not running');
    const { decision } = await service.compose(
      turn('Work has been hard'),
      prepared,
      ack('That sounds hard.'),
      { session: { move: 'answered' } },
    );
    expect(decision.body).toContain(
      'What is one small thing you could do this week, and when?',
    );
  });

  it('an out-of-date translation is never used: the script changed after it was made', () => {
    const script = translated();
    const edited: SessionScript = {
      ...script,
      steps: script.steps.map((s) =>
        s.id === 'plan' ? { ...s, text: 'What will you try this week?' } : s,
      ),
    };
    expect(localizedScript(edited, 'hi-latn')).toBe(edited);
    expect(localizedScript(script, 'hi-latn').steps[4].text).toBe(
      'Is hafte aap kaunsa ek chhota kaam kar sakte hain, aur kab?',
    );
  });

  it('a translation missing a step, or a button, is never used', () => {
    const script = translated();
    const missing: SessionScript = {
      ...script,
      translations: {
        'hi-Latn': {
          ...script.translations!['hi-Latn']!,
          steps: script.translations!['hi-Latn']!.steps.map((s) =>
            s.id === 'hard' ? { ...s, choices: ['Kaam', 'Parivaar'] } : s,
          ),
        },
      },
    };
    expect(localizedScript(missing, 'hi-latn')).toBe(missing);
  });

  it('matches a button by its place in any language', () => {
    const script = translated();
    expect(choiceIndexOf(script, 'hard', 'kuch aur')).toBe(2);
    expect(choiceIndexOf(script, 'hard', 'परिवार')).toBe(1);
    expect(choiceIndexOf(script, 'hard', 'Work')).toBe(0);
    expect(choiceIndexOf(script, 'hard', 'Holidays')).toBe(-1);
  });

  it('a Hinglish script is not rendered again for a Hinglish writer', () => {
    expect(differentLanguage('hi-Latn', 'hi-latn')).toBeNull();
    expect(differentLanguage('en', 'hi-latn')).toBeNull();
    expect(differentLanguage('hi', 'hi-latn')).toBe('hi-latn');
  });

  describe('saving', () => {
    it('keeps the translations through a parse, and checks their shape', () => {
      const script = translated();
      expect(parseSessionScript(script).translations).toEqual(
        script.translations,
      );
      expect(
        sessionScriptProblems({
          ...script,
          translations: { ta: script.translations!.hi },
        }).map((p) => p.path),
      ).toEqual(['translations.ta']);
      expect(
        sessionScriptProblems({
          ...script,
          translations: {
            hi: { ...script.translations!.hi, review: 'maybe' },
          },
        }).map((p) => p.path),
      ).toEqual(['translations.hi.review']);
    });

    it('a save without them (an older editor, the copilot) keeps the stored ones', () => {
      const stored = translated();
      const { translations: _t, ...sent } = stored;
      void _t;
      const saved = scriptWithSignOff(stored, sent as SessionScript);
      expect(saved.translations).toEqual(stored.translations);
    });
  });
});

/**
 * FX15 N7: the parents' template's session went out in English to a Hinglish writer. Its welcome
 * names the organisation (`{name}`); the service filled the name in before looking for the
 * translation, so the script's fingerprint never matched the stored `basedOn`.
 */
/** The first step's text of the script a prepared turn reads (not a menu). */
function welcomeOf(prepared: Awaited<ReturnType<SessionService['prepare']>>) {
  if (!prepared || !('script' in prepared)) throw new Error('no script');
  return prepared.script.steps[0].text;
}

describe('FX15 N7: a script that names the organisation keeps its translations', () => {
  function namedScript(): SessionScript {
    const base = sampleScript({
      steps: sampleScript().steps.map((s) =>
        s.id === 'welcome'
          ? { ...s, text: 'Welcome to {name}. This takes about 8 minutes.' }
          : s,
      ),
    });
    const t = translated();
    const basedOn = scriptFingerprint(base);
    const withName = (steps: { id: string; text: string }[], text: string) =>
      steps.map((s) => (s.id === 'welcome' ? { ...s, text } : s));
    return {
      ...base,
      translations: {
        'hi-Latn': {
          ...t.translations!['hi-Latn']!,
          basedOn,
          steps: withName(
            t.translations!['hi-Latn']!.steps,
            '{name} mein swagat hai. Ismein lagbhag 8 minute lagte hain.',
          ),
        },
        hi: {
          ...t.translations!.hi!,
          basedOn,
          steps: withName(
            t.translations!.hi!.steps,
            '{name} में स्वागत है। इसमें लगभग 8 मिनट लगते हैं।',
          ),
        },
      },
    };
  }

  it('a Hinglish writer gets the Hinglish steps, the name filled in', async () => {
    const { db, service, turn } = build(namedScript());
    db.sessions.set(CONVERSATION, {
      key: 'sample',
      stepId: 'before',
      startedAt: new Date().toISOString(),
    });
    const prepared = await service.prepare(turn('mera mood theek nahi hai, 2'));
    if (prepared?.mode !== 'running') throw new Error('not running');
    expect(prepared.request.language).toBe('hi-Latn');
    expect(prepared.request.step?.text).toBe(
      'Abhi aap kitni umeed mehsoos karte hain, 1 se 5 tak?',
    );
    expect(prepared.script.steps[0].text).toBe(
      'Hope mein swagat hai. Ismein lagbhag 8 minute lagte hain.',
    );
  });

  it('a bot with no name yet reads the organisation in the person’s own language', async () => {
    const { service, turn } = build(namedScript());
    for (const [said, welcome] of [
      [
        'mera beta bahut pareshan rehta hai',
        'sanstha mein swagat hai. Ismein lagbhag 8 minute lagte hain.',
      ],
      [
        'मेरा बेटा बहुत परेशान रहता है',
        'संस्था में स्वागत है। इसमें लगभग 8 मिनट लगते हैं।',
      ],
    ] as const) {
      const unnamed = { ...turn(said) };
      unnamed.chatbot = { ...unnamed.chatbot, name: 'Untitled good bot' };
      const prepared = await service.prepare(unnamed);
      expect(welcomeOf(prepared)).toBe(welcome);
    }
  });

  it('an English writer reads the script as written, named', async () => {
    const { service, turn } = build(namedScript());
    const prepared = await service.prepare(turn('my son worries a lot'));
    expect(welcomeOf(prepared)).toBe(
      'Welcome to Hope. This takes about 8 minutes.',
    );
  });

  it('a translation made before the script was edited is still never used', async () => {
    const script = namedScript();
    script.steps[1] = { ...script.steps[1], text: 'Edited after.' };
    const { service, turn } = build(script);
    const prepared = await service.prepare(turn('mera mood theek nahi hai'));
    expect(welcomeOf(prepared)).toBe(
      'Welcome to Hope. This takes about 8 minutes.',
    );
  });

  it('a script without its practice steps (the switch off) keeps its translation', () => {
    const script = translated();
    const practice = {
      id: 'rehearse',
      kind: 'practice' as const,
      text: 'Practise saying it.',
    };
    const base = { ...script, steps: [...script.steps, practice] };
    delete (base as Partial<SessionScript>).translations;
    const basedOn = scriptFingerprint(base);
    const withPractice: SessionScript = {
      ...base,
      translations: {
        'hi-Latn': {
          ...script.translations!['hi-Latn']!,
          basedOn,
          steps: [
            ...script.translations!['hi-Latn']!.steps,
            { id: 'rehearse', text: 'Ise bolne ka abhyas kijiye.' },
          ],
        },
      },
    };
    expect(translationFor(withPractice, 'hi-latn')).not.toBeNull();
    expect(
      translationFor(withoutPracticeSteps(withPractice), 'hi-latn'),
    ).not.toBeNull();
  });
});
