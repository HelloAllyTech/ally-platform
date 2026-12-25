import { BuildLane, languagesOf, looksLikeAnswer } from '../build-lane';

/**
 * Build lane (25 Dec): while a bot is set up, a plain answer to its current step is saved at once
 * (no planner, no card) and the next step is asked with suggested answers.
 */
describe('build lane', () => {
  const step = (id: string) => ({
    id,
    label: id,
    stage: 'essentials',
    ask: id,
    answerStyle: 'typed',
    dontKnow: 'suggest',
    position: 1,
    total: 5,
    revisit: false,
    current: null,
    hasDefault: false,
  });
  const state = (nextId: string | null, stage = 'essentials') => ({
    started: true,
    stage,
    next: nextId ? step(nextId) : null,
  });

  const make = (states: unknown[], value: unknown = 'Untitled good bot') => {
    const snapshots = [...states];
    const last = states[states.length - 1];
    const deps = {
      sessions: { ensure: jest.fn().mockResolvedValue({ id: 's1' }) },
      messages: {
        appendMessage: jest.fn().mockResolvedValue({ id: 'm1', seq: 2 }),
        checkpointMessage: jest.fn().mockResolvedValue(undefined),
      },
      registry: {
        assertMayWrite: jest.fn().mockResolvedValue(undefined),
        read: jest.fn().mockResolvedValue({
          field: { name: 'name', label: 'Name' },
          value,
          version: 'v1',
        }),
        write: jest.fn(async (_id, field, after) => ({
          event: { id: 'e1' },
          field,
          label: 'Name',
          before: value,
          after,
          version: 'v2',
          staged: false,
        })),
      },
      interview: {
        snapshot: jest.fn(async () => ({
          state: snapshots.length ? snapshots.shift() : last,
        })),
        recordQuestion: jest.fn().mockResolvedValue({
          ok: true,
          position: 2,
          total: 5,
          stage: 'essentials',
        }),
        noteFieldChanged: jest.fn().mockResolvedValue(undefined),
        markAnswered: jest.fn().mockResolvedValue({ ok: true }),
        applyTurnInput: jest.fn().mockResolvedValue(undefined),
      },
      templates: {
        applySetupAnswer: jest.fn().mockResolvedValue({ staged: false }),
        setupQuestionOf: jest.fn(async (_id: string, key: string) =>
          key === 'helpline'
            ? {
                ask: 'What’s your helpline phone number?',
                yes: null,
                kind: 'phone',
                hint: null,
              }
            : {
                ask: 'When is it open?',
                yes: null,
                kind: 'text',
                hint: null,
                suggestions: ['24 hours, every day'],
                why: 'It’s the first thing people ask before they call.',
                check: 'hours',
                skip: true,
              },
        ),
      },
    };
    return { deps, lane: new BuildLane(deps as never) };
  };

  const run = async (turn: null | (() => AsyncGenerator<any>)) => {
    expect(turn).not.toBeNull();
    const frames: any[] = [];
    for await (const f of turn!()) frames.push(f);
    return frames;
  };

  it('saves a name at once, with no card, and asks the next step with choices', async () => {
    const { deps, lane } = make(
      [state('name'), state('name'), state('language')],
      {
        name: 'Untitled good bot',
        nameInChat: null,
      },
    );
    const frames = await run(
      await lane.take('b1', 7, {
        message: 'Saathi Helpline',
        questionId: 'q1',
      }),
    );
    // The name's main part only: never the JSON of the whole setting.
    expect(deps.registry.write).toHaveBeenCalledWith(
      'b1',
      'name',
      { name: 'Saathi Helpline', nameInChat: null },
      expect.objectContaining({ confirmedBy: 'form', version: 'v1' }),
    );
    expect(frames.map((f) => f.event)).toEqual([
      'change',
      'token',
      'question',
      'receipt',
      'done',
    ]);
    const question = frames.find((f) => f.event === 'question').data;
    expect(question.options.map((o: any) => o.label)).toContain('English');
  });

  it('saves a template phone answer as just the number and marks it answered', async () => {
    const { deps, lane } = make([
      state('template:helpline'),
      state('template:helpline'),
      state('template:hours'),
    ]);
    const frames = await run(
      await lane.take('b1', 7, {
        message: 'It is +91 20 0000 1111',
        questionId: 'q1',
      }),
    );
    expect(deps.templates.applySetupAnswer).toHaveBeenCalledWith(
      'b1',
      'helpline',
      '+91 20 0000 1111',
      expect.objectContaining({ userId: 7 }),
    );
    expect(deps.interview.markAnswered).toHaveBeenCalledWith(
      'b1',
      7,
      'template:helpline',
    );
    // The next template question comes with ready answers to tap.
    const question = frames.find((f) => f.event === 'question').data;
    expect(question.options.map((o: any) => o.label)).toContain(
      '24 hours, every day',
    );
  });

  it('"Let\'s make it mine." asks the first open question at once, without the planner', async () => {
    const { deps, lane } = make([state('template:helpline')]);
    const frames = await run(
      await lane.take('b1', 7, { message: "Let's make it mine." }),
    );
    expect(deps.registry.write).not.toHaveBeenCalled();
    expect(frames.find((f) => f.event === 'question').data.prompt).toBe(
      'What’s your helpline phone number?',
    );
  });

  it('passes a request, a link or a message with several things in it to the core', async () => {
    const { lane } = make([state('name')]);
    expect(
      await lane.take('b1', 7, { message: 'Add this PDF to my bot' }),
    ).toBeNull();
    expect(
      await lane.take('b1', 7, { message: 'https://example.org/about' }),
    ).toBeNull();
    expect(
      await lane.take('b1', 7, {
        message: 'Call it Saathi Helpline. We open at 9 am every day.',
      }),
    ).toBeNull();
  });

  it('a phone question with no number in it is not saved: it says what is missing and asks again', async () => {
    const { deps, lane } = make([state('template:helpline')]);
    const frames = await run(
      await lane.take('b1', 7, { message: 'we have one', questionId: 'q1' }),
    );
    expect(deps.templates.applySetupAnswer).not.toHaveBeenCalled();
    expect(frames.find((f) => f.event === 'token').data.delta).toMatch(
      /just the phone number/,
    );
    const question = frames.find((f) => f.event === 'question').data;
    expect(question.prompt).toBe('What’s your helpline phone number?');
    expect(question.options.map((o: any) => o.label)).toEqual(['Skip for now']);
  });

  it('a question carries its own ready answers, why it matters and "Skip for now"', async () => {
    const { lane } = make([state('template:hours')]);
    const frames = await run(
      await lane.take('b1', 7, { message: "Let's make it mine." }),
    );
    const question = frames.find((f) => f.event === 'question').data;
    expect(question.options.map((o: any) => o.label)).toEqual([
      '24 hours, every day',
      'Skip for now',
    ]);
    expect(question.rationale).toMatch(/first thing people ask/);
  });

  it('tapping "Skip for now" skips the step in hand', async () => {
    const { deps, lane } = make([state('template:hours'), state('name')]);
    await run(
      await lane.take('b1', 7, { message: 'Skip for now', questionId: 'q1' }),
    );
    expect(deps.interview.applyTurnInput).toHaveBeenCalledWith('b1', 7, {
      skip: 'template:hours',
    });
  });

  it('a required step of a blank start has ready answers and no skip', async () => {
    const { lane } = make([state('audience'), state('audience')]);
    const frames = await run(
      await lane.take('b1', 7, {
        message: 'I don’t know yet',
        interview: { skip: 'audience' },
      }),
    );
    const labels = frames
      .find((f) => f.event === 'question')
      .data.options.map((o: any) => o.label);
    expect(labels).toContain('Families and carers');
    expect(labels).not.toContain('Skip for now');
  });

  it('"I don\'t know yet" is applied, then the next step is asked', async () => {
    const { deps, lane } = make([state('audience'), state('name')]);
    await run(
      await lane.take('b1', 7, {
        message: 'I don’t know yet',
        interview: { skip: 'audience' },
      }),
    );
    expect(deps.interview.applyTurnInput).toHaveBeenCalledWith('b1', 7, {
      skip: 'audience',
    });
  });

  it('keeps a value it already has without writing it again', async () => {
    const { deps, lane } = make(
      [
        state('tone', 'deeper'),
        state('tone', 'deeper'),
        state('answerMode', 'deeper'),
      ],
      'warm',
    );
    const frames = await run(
      await lane.take('b1', 7, { message: 'Warm', questionId: 'q1' }),
    );
    expect(deps.registry.write).not.toHaveBeenCalled();
    expect(deps.interview.markAnswered).toHaveBeenCalledWith('b1', 7, 'tone');
    expect(frames.some((f) => f.event === 'change')).toBe(false);
  });

  it('says the bot is ready when the last required step goes in', async () => {
    const { lane } = make([
      state('language'),
      state('language'),
      state('tone', 'deeper'),
    ]);
    const frames = await run(
      await lane.take('b1', 7, { message: 'English', questionId: 'q1' }),
    );
    expect(frames.find((f) => f.event === 'token').data.delta).toMatch(
      /is ready/,
    );
  });

  it('a live bot is never saved at once: the turn goes to the core, its card and Publish', async () => {
    const { deps, lane } = make([state('name')]);
    Object.assign(deps.registry, {
      isLive: jest.fn().mockResolvedValue(true),
    });
    expect(
      await lane.take('b1', 7, { message: 'call it Umeed', questionId: 'q1' }),
    ).toBeNull();
    expect(deps.registry.write).not.toHaveBeenCalled();
    // And when it can't be told, it counts as live.
    Object.assign(deps.registry, {
      isLive: jest.fn().mockRejectedValue(new Error('down')),
    });
    expect(
      await lane.take('b1', 7, { message: 'call it Umeed', questionId: 'q1' }),
    ).toBeNull();
  });

  // ── the one quick read of a typed message ──
  const view = (id: string, done = false) => ({
    id,
    label: id,
    stage: 'essentials',
    done,
    later: false,
    skipped: false,
  });
  const reading = (nextId: string) => ({
    ...state(nextId),
    templateQuestions: [view('template:helpline'), view('template:hours')],
    essentials: [view('audience'), view('name', true)],
    deeper: [],
  });
  const withReader = (states: unknown[], read: unknown, on = true) => {
    const made = make(states);
    const reader = { read: jest.fn().mockResolvedValue(read) };
    Object.assign(made.deps, { reader, readEnabled: () => on });
    return { ...made, reader };
  };
  const answers = (...items: Array<[string, string, number]>) => ({
    type: 'answers',
    items: items.map(([id, value, confidence]) => ({ id, value, confidence })),
    reply: '',
  });

  it('one message that answers several items saves each, and the reply names them', async () => {
    const { deps, lane, reader } = withReader(
      [
        reading('template:helpline'),
        reading('template:helpline'),
        reading('audience'),
      ],
      answers(
        ['name', 'Saathi', 0.95],
        ['template:hours', '9 to 9', 0.9],
        ['template:helpline', '+91 20 4860 2525', 0.95],
      ),
    );
    const frames = await run(
      await lane.take('b1', 7, {
        message: 'call it Saathi, open 9 to 9, number +91 20 4860 2525',
      }),
    );
    expect(reader.read).toHaveBeenCalledTimes(1);
    expect(deps.registry.write).toHaveBeenCalledTimes(1);
    expect(deps.templates.applySetupAnswer).toHaveBeenCalledTimes(2);
    expect(frames.filter((f) => f.event === 'change')).toHaveLength(3);
    const said = frames.find((f) => f.event === 'token').data.delta;
    // Each has its card; the reply counts them. A placeholder name is not "what it was".
    expect(said).toBe('Saved 3 answers.');
  });

  it('an answer that replaces one already there is spelled out, never silent', async () => {
    const made = make(
      [reading('audience'), reading('audience'), reading('audience')],
      'Saathi',
    );
    Object.assign(made.deps, {
      reader: {
        read: jest.fn().mockResolvedValue(answers(['name', 'Umeed', 0.95])),
      },
      readEnabled: () => true,
    });
    const frames = await run(
      await made.lane.take('b1', 7, { message: 'actually call it Umeed' }),
    );
    expect(frames.find((f) => f.event === 'token').data.delta).toMatch(
      /Changed Name from “Saathi” to “Umeed”/,
    );
  });

  it('an unsure answer is never saved: it is asked, with what was understood as a tap', async () => {
    const { deps, lane } = withReader(
      [
        reading('template:hours'),
        reading('template:hours'),
        reading('template:hours'),
      ],
      answers(['template:hours', 'mornings', 0.4]),
    );
    const frames = await run(
      await lane.take('b1', 7, { message: 'mostly mornings I think' }),
    );
    expect(deps.templates.applySetupAnswer).not.toHaveBeenCalled();
    expect(frames.find((f) => f.event === 'token').data.delta).toMatch(
      /wasn’t sure/,
    );
    expect(
      frames.find((f) => f.event === 'question').data.options[0].label,
    ).toBe('mornings');
  });

  it('a confident answer that fails its question’s check is not saved', async () => {
    const { deps, lane } = withReader(
      [
        reading('template:helpline'),
        reading('template:helpline'),
        reading('template:helpline'),
      ],
      answers(['template:helpline', 'our main line', 0.95]),
    );
    const frames = await run(
      await lane.take('b1', 7, { message: 'use our main line' }),
    );
    expect(deps.templates.applySetupAnswer).not.toHaveBeenCalled();
    expect(frames.find((f) => f.event === 'token').data.delta).toMatch(
      /just the phone number/,
    );
  });

  it('a real request mid-setup goes to the planner; off-topic comes back to the step', async () => {
    const asked = withReader([reading('name')], {
      type: 'request',
      items: [],
      reply: '',
    });
    expect(
      await asked.lane.take('b1', 7, { message: 'connect it to WhatsApp' }),
    ).toBeNull();
    const off = withReader([reading('audience')], {
      type: 'off_topic',
      items: [],
      reply: '',
    });
    const frames = await run(
      await off.lane.take('b1', 7, { message: 'how is the weather' }),
    );
    expect(off.deps.registry.write).not.toHaveBeenCalled();
    expect(frames.find((f) => f.event === 'question').data.prompt).toBe(
      'Who will use it?',
    );
  });

  it('a failed read falls back to the word patterns without a word; a tap is never read', async () => {
    const failed = withReader(
      [reading('name'), reading('name'), reading('audience')],
      null,
    );
    const frames = await run(
      await failed.lane.take('b1', 7, { message: 'call it Saathi Helpline' }),
    );
    expect(failed.reader.read).toHaveBeenCalled();
    expect(failed.deps.registry.write).toHaveBeenCalled();
    expect(frames.some((f) => f.event === 'change')).toBe(true);

    const tapped = withReader(
      [reading('audience'), reading('audience'), reading('name')],
      null,
    );
    await run(
      await tapped.lane.take('b1', 7, {
        message: 'Families and carers',
        questionId: 'q1',
      }),
    );
    expect(tapped.reader.read).not.toHaveBeenCalled();
  });

  it('with the switch off the read is never made', async () => {
    const { lane, reader } = withReader(
      [reading('name'), reading('name'), reading('audience')],
      answers(['name', 'Saathi', 0.95]),
      false,
    );
    await run(await lane.take('b1', 7, { message: 'call it Saathi Helpline' }));
    expect(reader.read).not.toHaveBeenCalled();
  });

  it('reads languages, answers and template questions', () => {
    expect(languagesOf('English and Hindi')).toEqual(['en', 'hi']);
    expect(languagesOf('Hinglish')).toEqual(['hi-Latn']);
    expect(languagesOf('whatever works')).toBeNull();
    expect(looksLikeAnswer('Families and carers')).toBe(true);
    expect(looksLikeAnswer('Change the tone to formal')).toBe(false);
  });
});
