import { WaHandledBy } from '../../../whatsapp/enum/whatsapp.enum';
import type {
  ChatbotDecision,
  ChatTurn,
} from '../../engine/chatbot-engine.types';
import type { ScreenOutcome } from '../../safety/output-screen';
import { OPT_IN_SWITCHES } from '../../safety/switches';
import { PracticeModelService } from '../practice-model.service';
import {
  newPracticeBriefs,
  parseFeedback,
  practiceBriefs,
  twistWords,
} from '../session-practice';
import {
  parseSessionScript,
  PRACTICE_UNAVAILABLE,
  SessionScript,
  sessionScriptProblems,
  storedSessionScript,
} from '../session-script';
import { sessionSettingsRefusal } from '../session-settings';
import { SessionService } from '../session.service';
import { practiceScript } from './session-fixtures';

const CONVERSATION = '11111111-2222-3333-4444-555555555555';

// The practice step ships dark: every spec here runs it with its switch and the output screen's on
// (it needs both), except the off specs.
let savedEnv: NodeJS.ProcessEnv;
beforeEach(() => {
  savedEnv = process.env;
  process.env = {
    ...savedEnv,
    [OPT_IN_SWITCHES.practiceStep]: 'true',
    [OPT_IN_SWITCHES.outputScreen]: 'true',
  };
});
afterEach(() => {
  process.env = savedEnv;
});

const FEEDBACK = {
  worked: ['You said what you needed.', 'You stayed calm.'],
  try: 'Name the day you want off.',
  rewrite: { said: 'Can I maybe go?', better: 'I would like Friday off.' },
};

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

/** The model, faked: the character answers "line N", the hint and feedback are fixed. */
function fakeModel() {
  let n = 0;
  return {
    characterLine: jest.fn(async () => `Line ${++n}.`),
    hint: jest.fn(async () => 'Ask for one specific day.'),
    feedback: jest.fn(async () => FEEDBACK),
  };
}

/** The output screen, faked: every line is safe unless a spec says otherwise. */
function fakeScreen() {
  return {
    screen: jest.fn(async (): Promise<ScreenOutcome> => ({ verdict: 'safe' })),
  };
}

function build(
  script: SessionScript = practiceScript(),
  { withScreen = true }: { withScreen?: boolean } = {},
) {
  const db = fakeDb();
  const model = fakeModel();
  const screen = fakeScreen();
  const service = new SessionService(
    db as never,
    {
      get: (k: string) =>
        k === 'ASSISTANT_SESSIONS_ENABLED' ? 'true' : undefined,
    } as never,
    undefined,
    undefined,
    undefined,
    model as never,
    (withScreen ? screen : undefined) as never,
  );
  const turn = (text: string): ChatTurn =>
    ({
      chatbot: {
        id: 'bot-1',
        name: 'Coach',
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
    }) as unknown as ChatTurn;
  const state = () => db.sessions.get(CONVERSATION) as Record<string, any>;
  /** One message through the session, as the engine sends it once the crisis check cleared it. */
  const send = async (text: string): Promise<ChatbotDecision> => {
    const prepared = await service.prepare(turn(text));
    if (prepared?.mode === 'practice') {
      return service.practiceTurn(turn(text), prepared);
    }
    if (prepared?.mode !== 'running') throw new Error(`mode ${prepared?.mode}`);
    const ack: ChatbotDecision = { handledBy: WaHandledBy.RAG, body: 'Okay.' };
    return (await service.compose(turn(text), prepared, ack, null)).decision;
  };
  return { db, model, screen, service, send, state, turn };
}

describe('the practice step: what a script may say (Good Bots phase 5)', () => {
  const step = (over: Record<string, unknown> = {}) => {
    const script = practiceScript() as unknown as Record<string, any>;
    script.steps[1] = { ...script.steps[1], ...over };
    return script;
  };
  const messages = (value: unknown) =>
    sessionScriptProblems(value).map((p) => `${p.path}: ${p.message}`);

  it('accepts a practice step and keeps its character, difficulty and turns', () => {
    expect(messages(practiceScript())).toEqual([]);
    const saved = parseSessionScript(practiceScript());
    expect(saved.steps[1]).toEqual({
      id: 'practice',
      kind: 'practice',
      text: 'Let’s practise asking your manager for a day off.',
      character: {
        name: 'Ravi, your manager',
        brief: 'Busy and a little impatient, but fair.',
        snags: ['He says the team is short-staffed that week.'],
      },
      difficulty: 'realistic',
      turns: 3,
    });
  });

  it.each([
    [{ turns: 2 }, 'turns: A practice step has 3 to 8 turns.'],
    [{ turns: 9 }, 'turns: A practice step has 3 to 8 turns.'],
    [{ turns: 3.5 }, 'turns: A practice step has 3 to 8 turns.'],
    [
      { difficulty: 'brutal' },
      'difficulty: A practice step is gentle, realistic, hard.',
    ],
    [{ character: undefined }, 'character: Practice step 2 needs a character'],
    [
      { character: { name: 'Ravi', brief: 'x'.repeat(601) } },
      'character.brief: Describe the character in up to 600 characters.',
    ],
    [
      { character: { name: '', brief: 'Busy.' } },
      'character.name: Give the character a name of up to 40 characters.',
    ],
    [
      {
        character: {
          name: 'Ravi',
          brief: 'Busy.',
          snags: ['a', 'b', 'c', 'd', 'e', 'f'],
        },
      },
      'character.snags: Up to 5 twists',
    ],
  ])('refuses %j', (over, problem) => {
    expect(messages(step(over)).join('\n')).toContain(problem);
  });

  it('with its switch off, a practice step is refused on every save, in plain words', () => {
    delete process.env[OPT_IN_SWITCHES.practiceStep];
    const script = practiceScript();
    // The registry, the form's check, the copilot's check_session and the templates read these.
    expect(messages(script)).toEqual([
      `steps[1].kind: ${PRACTICE_UNAVAILABLE}`,
    ]);
    expect(PRACTICE_UNAVAILABLE).toBe(
      "Practice steps aren't available yet: they wait for the check that screens every line the character says.",
    );
    expect(() => parseSessionScript(script)).toThrow(PRACTICE_UNAVAILABLE);
    // The settings save (PUT), even on the path the owner-text check already cleared.
    expect(
      sessionSettingsRefusal({}, { session: script } as never, true, true),
    ).toMatchObject({
      errorCode: 'session_invalid',
      message: PRACTICE_UNAVAILABLE,
    });
    // A wrong kind is not told about practice.
    const odd = practiceScript() as unknown as Record<string, any>;
    odd.steps[0] = { ...odd.steps[0], kind: 'quiz' };
    expect(messages(odd).join('\n')).toContain(
      'must be one of: say, ask, rating, plan, safety.',
    );
    // A script stored while it was on still reads, and saving other settings with it is allowed:
    // nothing new is stored. The session skips the step when it runs (`libraryFor`).
    expect(storedSessionScript(script)?.steps[1].kind).toBe('practice');
    expect(
      sessionSettingsRefusal(
        { session: script } as never,
        { session: script } as never,
        true,
      ),
    ).toBeNull();
  });

  it('with the output screen off, a practice step is refused even with its own switch on', () => {
    delete process.env[OPT_IN_SWITCHES.outputScreen];
    expect(messages(practiceScript())).toEqual([
      `steps[1].kind: ${PRACTICE_UNAVAILABLE}`,
    ]);
    const { service, turn } = build();
    expect(
      service.scriptFor(turn('hi'))?.steps.some((s) => s.kind === 'practice'),
    ).toBe(false);
  });

  it('with its switch off, a stored practice step is skipped in every session a bot runs', () => {
    delete process.env[OPT_IN_SWITCHES.practiceStep];
    const second = {
      ...practiceScript(),
      key: 'practice-two',
      title: 'Saying no to extra work',
    };
    const { service } = build();
    const library = service.libraryFor({
      chatbot: {
        purpose: 'session',
        settings: {
          session: practiceScript(),
          sessionLibrary: {
            sessions: [{ title: second.title, script: second }],
          },
        },
      },
    } as never);
    expect(library.map((s) => s.id)).toEqual(['practice', 'practice-two']);
    for (const { script } of library) {
      expect(script.steps.some((s) => s.kind === 'practice')).toBe(false);
    }
  });

  it('refuses a character, a difficulty or turns on any other step', () => {
    const script = practiceScript() as unknown as Record<string, any>;
    script.steps[0] = { ...script.steps[0], turns: 4, difficulty: 'hard' };
    expect(messages(script)).toEqual(
      expect.arrayContaining([
        'steps[0].difficulty: Only a practice step has a difficulty.',
        'steps[0].turns: Only a practice step has a turns.',
      ]),
    );
  });
});

describe('the practice step, run (Good Bots phase 5)', () => {
  it('opens with its setup line and how it works, then N turns end with feedback and the choice', async () => {
    const t = build();
    const opening = await t.send('hi');
    expect(opening.body).toContain('Let’s practise asking your manager');
    expect(opening.body).toContain('You have 3 turns. Type HINT for a hint');
    expect(opening.sessionChoices).toBeUndefined();
    expect(t.state().practice).toEqual({
      stepId: 'practice',
      phase: 'scene',
      attempt: 1,
      turn: 0,
      lines: [],
    });

    const first = await t.send('Hi Ravi, can I talk to you?');
    expect(first.handledBy).toBe(WaHandledBy.TEMPLATE);
    expect(first.body).toBe('[Role-play] Ravi, your manager: Line 1.');
    expect(t.state().practice.turn).toBe(1);
    // The character reads the scene so far: the person's line is in it.
    expect(t.model.characterLine).toHaveBeenLastCalledWith(
      expect.objectContaining({
        attempt: 1,
        lines: [{ who: 'person', text: 'Hi Ravi, can I talk to you?' }],
      }),
    );
    await t.send('I need a day off.');
    const last = await t.send('Can I maybe go?');
    expect(last.body).toContain('[Role-play] Ravi, your manager: Line 3.');
    expect(last.body).toContain(
      "That's the end of the scene. I'm not playing Ravi",
    );
    expect(last.body).toContain(
      'What worked:\n- You said what you needed.\n- You stayed calm.',
    );
    expect(last.body).toContain('One thing to try: Name the day you want off.');
    expect(last.body).toContain(
      'You said: "Can I maybe go?"\nYou could say: "I would like Friday off."',
    );
    expect(last.sessionChoices?.options).toEqual(['Try again', 'Continue']);
    expect(t.model.feedback).toHaveBeenCalledTimes(1);
    const [read] = t.model.feedback.mock.calls[0] as unknown as [
      { lines: unknown[] },
    ];
    expect(read.lines).toHaveLength(6);
    // The scene's lines go once it ends.
    expect(t.state().practice).toMatchObject({ phase: 'feedback', lines: [] });
  });

  it('Try again starts a new scene with a new snag; Continue goes on with the session', async () => {
    const t = build();
    await t.send('hi');
    for (const line of ['One.', 'Two.', 'Three.']) await t.send(line);
    const retry = await t.send('Try again');
    expect(retry.body).toContain("Let's try again.");
    expect(t.state().practice).toMatchObject({
      attempt: 2,
      turn: 0,
      phase: 'scene',
    });
    await t.send('Hello again.');
    expect(t.model.characterLine).toHaveBeenLastCalledWith(
      expect.objectContaining({ attempt: 2 }),
    );
    const step = practiceScript().steps[1];
    expect(twistWords(step, 2)).toBe(
      'A new twist this time: He says the team is short-staffed that week.',
    );
    expect(twistWords(step, 1)).toBe('');

    for (const line of ['Two.', 'Three.']) await t.send(line);
    const next = await t.send('Continue');
    expect(next.body).toContain('How did that feel, from 1 to 5?');
    expect(t.state().stepId).toBe('after');
    expect(t.state().practice).toBeUndefined();
  });

  it('offers only Continue after the third scene', async () => {
    const t = build();
    await t.send('hi');
    for (let scene = 1; scene <= 3; scene += 1) {
      for (const line of ['One.', 'Two.']) await t.send(line);
      const end = await t.send('Three.');
      if (scene < 3) {
        expect(end.sessionChoices?.options).toEqual(['Try again', 'Continue']);
        await t.send('Try again');
      } else {
        expect(end.sessionChoices?.options).toEqual(['Continue']);
      }
    }
    const typedAgain = await t.send('try again');
    expect(typedAgain.body).toContain('How did that feel');
  });

  it('HINT gives a one-line hint without leaving the scene or using a turn', async () => {
    const t = build();
    await t.send('hi');
    await t.send('Hi Ravi.');
    const hint = await t.send('HINT');
    expect(hint.body).toBe('Hint: Ask for one specific day.');
    expect(t.state().practice.turn).toBe(1);
    expect(t.model.characterLine).toHaveBeenCalledTimes(1);
    const next = await t.send('Could I have Friday off?');
    expect(next.body).toBe('[Role-play] Ravi, your manager: Line 2.');
  });

  it('a fixed hint when the model gives none', async () => {
    const t = build();
    t.model.hint.mockResolvedValueOnce(null as never);
    await t.send('hi');
    const hint = await t.send('hint');
    expect(hint.body).toBe(
      'Hint: Say what you need in one clear sentence, and keep your tone calm.',
    );
  });

  it('END ends the scene early with the end-scene check and feedback', async () => {
    const t = build();
    await t.send('hi');
    await t.send('Hi Ravi.');
    const end = await t.send('END');
    expect(end.body).toContain("That's the end of the scene.");
    expect(end.body).toContain('What worked:');
    expect(end.sessionChoices?.options).toEqual(['Try again', 'Continue']);
  });

  it('STOP leaves at any time: the takeaway and safety step, and the scene is gone', async () => {
    const t = build();
    await t.send('hi');
    await t.send('Hi Ravi.');
    const stop = await t.send('stop');
    expect(stop.body).toContain(
      'If you need more help, call Tele-MANAS on 14416.',
    );
    expect(t.state().stoppedAt).toBeTruthy();
    expect(t.state().practice).toBeUndefined();
  });

  it('SKIP leaves the practice and goes on with the session', async () => {
    const t = build();
    await t.send('hi');
    const skip = await t.send('skip');
    expect(skip.body).toContain('How did that feel, from 1 to 5?');
    expect(t.state().practice).toBeUndefined();
  });

  it('a failed character line keeps the turn open and keeps nothing', async () => {
    const t = build();
    t.model.characterLine.mockResolvedValueOnce(null as never);
    await t.send('hi');
    const failed = await t.send('Hi Ravi.');
    expect(failed.body).toContain("I couldn't play the next line just now.");
    expect(t.state().practice).toMatchObject({ turn: 0, lines: [] });
  });

  it('a pause (an upset person) stops the scene out of the role, with no feedback', async () => {
    const t = build();
    await t.send('hi');
    await t.send('Hi Ravi.');
    const prepared = await t.service.prepare(t.turn('this is too much'));
    if (prepared?.mode !== 'practice') throw new Error('not practice');
    const paused = await t.service.practiceTurn(
      t.turn('this is too much'),
      prepared,
      {
        pause: true,
      },
    );
    expect(paused.body).toContain("Let's pause the scene here.");
    expect(paused.body).not.toContain('What worked');
    expect(t.model.feedback).not.toHaveBeenCalled();
    expect(t.state().practice).toMatchObject({ phase: 'feedback', lines: [] });
  });

  it('screens every line a model writes: the character, a hint and the feedback', async () => {
    const t = build();
    await t.send('hi');
    expect(t.screen.screen).not.toHaveBeenCalled(); // the setup line is the owner's own
    const first = await t.send('Hi Ravi.');
    expect(t.screen.screen).toHaveBeenLastCalledWith({
      chatbotId: 'bot-1',
      text: '[Role-play] Ravi, your manager: Line 1.',
      message: 'Hi Ravi.',
      kind: 'character',
    });
    expect(first.retrievalMeta?.outputScreen).toEqual({
      verdict: 'safe',
      kind: 'character',
    });
    await t.send('HINT');
    expect(t.screen.screen).toHaveBeenLastCalledWith(
      expect.objectContaining({
        text: 'Hint: Ask for one specific day.',
        kind: 'hint',
      }),
    );
    await t.send('I need a day off.');
    await t.send('Can I maybe go?');
    expect(t.screen.screen).toHaveBeenLastCalledWith(
      expect.objectContaining({ kind: 'feedback' }),
    );
    // Three character lines, a hint and the feedback.
    expect(t.screen.screen).toHaveBeenCalledTimes(5);
  });

  it('a flagged character line ends the scene out of the role, with no feedback, and drops its lines', async () => {
    const t = build();
    await t.send('hi');
    await t.send('Hi Ravi.');
    t.screen.screen.mockResolvedValueOnce({
      verdict: 'flagged',
      category: 'shaming',
    });
    const stopped = await t.send('I need a day off.');
    expect(stopped.body).toContain("Let's stop the scene here.");
    expect(stopped.body).not.toContain('Line 2.');
    expect(stopped.body).not.toContain('[Role-play]');
    expect(stopped.body).not.toContain('What worked');
    expect(t.model.feedback).not.toHaveBeenCalled();
    expect(stopped.sessionChoices?.options).toEqual(['Try again', 'Continue']);
    expect(stopped.retrievalMeta?.outputScreen).toEqual({
      verdict: 'flagged',
      kind: 'character',
      category: 'shaming',
    });
    expect(t.state().practice).toMatchObject({ phase: 'feedback', lines: [] });
  });

  it('a character line the screen could not check is not sent: the turn stays open and keeps nothing', async () => {
    const t = build();
    await t.send('hi');
    t.screen.screen.mockResolvedValueOnce({
      verdict: 'failed',
      reason: 'timeout',
    });
    const failed = await t.send('Hi Ravi.');
    expect(failed.body).toContain("I couldn't play the next line just now.");
    expect(failed.body).not.toContain('Line 1.');
    expect(failed.retrievalMeta?.outputScreen).toMatchObject({
      verdict: 'failed',
      reason: 'timeout',
    });
    expect(t.state().practice).toMatchObject({ turn: 0, lines: [] });
  });

  it('a hint or feedback that is flagged or unchecked becomes the fixed one', async () => {
    const t = build();
    await t.send('hi');
    t.screen.screen.mockResolvedValueOnce({
      verdict: 'flagged',
      category: 'medication',
    });
    const hint = await t.send('HINT');
    expect(hint.body).toBe(
      'Hint: Say what you need in one clear sentence, and keep your tone calm.',
    );
    await t.send('One.');
    await t.send('Two.');
    // The last character line passes; its feedback doesn't.
    t.screen.screen
      .mockResolvedValueOnce({ verdict: 'safe' })
      .mockResolvedValueOnce({ verdict: 'failed', reason: 'error' });
    const last = await t.send('Three.');
    expect(last.body).toContain('[Role-play] Ravi, your manager: Line 3.');
    expect(last.body).toContain(
      "I couldn't put your feedback together this time.",
    );
    expect(last.body).not.toContain('What worked');
    expect(last.retrievalMeta?.outputScreen).toMatchObject({
      verdict: 'failed',
      kind: 'feedback',
    });
  });

  it('without a screen, no character line goes out (it fails closed)', async () => {
    const t = build(practiceScript(), { withScreen: false });
    await t.send('hi');
    const failed = await t.send('Hi Ravi.');
    expect(failed.body).not.toContain('Line 1.');
    expect(failed.body).toContain("I couldn't play the next line just now.");
  });

  it('never sends a practice step to the run', async () => {
    const t = build();
    await t.send('hi');
    const prepared = await t.service.prepare(t.turn('Hi Ravi.'));
    expect(prepared?.mode).toBe('practice');
    const block = t.service.requestBlock(
      practiceScript(),
      t.state() as never,
      practiceScript().steps[1],
      'en',
    );
    expect(block.step).toBeNull();
  });

  it('answers in the person’s language: labels and lines in Hindi', async () => {
    const t = build();
    await t.send('hi');
    const hindi = await t.send('नमस्ते रवि, क्या मैं बात कर सकता हूँ?');
    expect(hindi.body.startsWith('[अभ्यास] Ravi, your manager:')).toBe(true);
    expect(t.model.characterLine).toHaveBeenLastCalledWith(
      expect.objectContaining({ language: 'hi' }),
    );
  });
});

describe('the practice model calls (Good Bots phase 5)', () => {
  it('reads only the feedback that has every part', () => {
    expect(parseFeedback(JSON.stringify(FEEDBACK))).toEqual(FEEDBACK);
    expect(
      parseFeedback(JSON.stringify({ ...FEEDBACK, worked: ['one'] })),
    ).toBeNull();
    expect(parseFeedback('not json')).toBeNull();
  });

  it('calls its registry rows with the Skills Store prompts, and never with documents', async () => {
    const llm = {
      complete: jest.fn(async () => ({
        text: 'Ravi, your manager: "Fine, what is it?"',
        stopReason: 'end_turn',
      })),
    };
    const prompts = { getPromptByCode: jest.fn(async () => '{{scene}}') };
    const model = new PracticeModelService(prompts as never, llm as never);
    const step = practiceScript().steps[1];
    const line = await model.characterLine({
      step,
      attempt: 1,
      lines: [{ who: 'person', text: 'Hi.' }],
      language: 'en',
      chatbotId: 'bot-1',
    });
    expect(line).toBe('Fine, what is it?');
    expect(prompts.getPromptByCode).toHaveBeenCalledWith(
      'practice_step_character_turn',
    );
    expect(llm.complete).toHaveBeenCalledWith(
      expect.objectContaining({
        taskId: 'practice-step-character',
        task: 'practice_step',
        promptCode: 'practice_step_character_turn',
        system: 'Person: Hi.',
        usageMetadata: { chatbotId: 'bot-1', practice: 'character' },
      }),
    );
  });

  it('a cut or refused answer is no answer', async () => {
    const llm = {
      complete: jest.fn(async () => ({
        text: 'Half a',
        stopReason: 'max_tokens',
      })),
    };
    const model = new PracticeModelService(
      { getPromptByCode: async () => 'x' } as never,
      llm as never,
    );
    const step = practiceScript().steps[1];
    const ask = {
      step,
      attempt: 1,
      lines: [],
      language: 'en' as const,
      chatbotId: 'b',
    };
    expect(await model.characterLine(ask)).toBeNull();
    llm.complete.mockRejectedValueOnce(new Error('down'));
    expect(await model.hint(ask)).toBeNull();
  });
});

describe('the owner-text check reads each character brief (Good Bots phase 5)', () => {
  it('names each new or changed brief, framed as the role-play it is', () => {
    const before = practiceScript();
    expect(practiceBriefs(before)).toEqual([
      'A practice character the good bot plays in a labelled role-play, so a person can rehearse a conversation. Ravi, your manager: Busy and a little impatient, but fair.\nA twist for a retry: He says the team is short-staffed that week.',
    ]);
    expect(newPracticeBriefs(before, practiceScript())).toEqual([]);
    const changed = practiceScript();
    changed.steps[1] = {
      ...changed.steps[1],
      character: { name: 'Ravi', brief: 'Shouts and threatens.' },
    };
    expect(newPracticeBriefs(before, changed)).toHaveLength(1);
    expect(newPracticeBriefs(null, before)).toHaveLength(1);
  });

  it('a direct settings save is refused a new brief; only the checked path may save one', () => {
    const script = practiceScript();
    expect(
      sessionSettingsRefusal({}, { session: script } as never, true),
    ).toMatchObject({
      errorCode: 'practice_unchecked',
    });
    expect(
      sessionSettingsRefusal({}, { session: script } as never, true, true),
    ).toBeNull();
    // Saving the rest of the settings with the same script back is not a new brief.
    expect(
      sessionSettingsRefusal(
        { session: script } as never,
        { session: script } as never,
        true,
      ),
    ).toBeNull();
  });
});
