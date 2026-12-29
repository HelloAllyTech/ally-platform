import {
  BuildLane,
  correctsAnEarlierAnswer,
  languagesOf,
  looksLikeAnswer,
} from '../build-lane';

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

  it('SV3-26 (E-4): the "when it doesn\'t know" words go into its lever, keeping what it does', async () => {
    const { deps, lane } = make(
      [state('decline'), state('decline'), state('rules')],
      { does: 'offer_person', says: '' },
    );
    const frames = await run(
      await lane.take('b1', 7, {
        message: 'Please call our office on 0712-555 0142 for anything else.',
        questionId: 'q1',
      }),
    );
    // declineText is retired into noAnswerMode: writing it threw "isn't a setting", mid-stream.
    expect(deps.registry.read).not.toHaveBeenCalledWith('b1', 'declineText');
    expect(deps.registry.write).toHaveBeenCalledWith(
      'b1',
      'noAnswerMode',
      {
        does: 'offer_person',
        says: 'Please call our office on 0712-555 0142 for anything else.',
      },
      expect.anything(),
    );
    expect(frames.map((f) => f.event)).toContain('question');
  });

  it('SV3-26 (E-5): a save that fails is said in the reply and the next step is still asked', async () => {
    const { deps, lane } = make(
      [state('name'), state('name'), state('language')],
      {
        name: 'Untitled good bot',
        nameInChat: null,
      },
    );
    deps.registry.write.mockRejectedValueOnce(new Error('boom'));
    const frames = await run(
      await lane.take('b1', 7, {
        message: 'Saathi Helpline',
        questionId: 'q1',
      }),
    );
    expect(JSON.stringify(frames)).toContain('I couldn’t save that');
    expect(frames.map((f) => f.event)).toContain('question');
    expect(frames.map((f) => f.event)).toContain('done');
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
  const withReader = (
    states: unknown[],
    read: unknown,
    on = true,
    name?: string,
  ) => {
    const made = name ? make(states, name) : make(states);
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

  it('SV3-46: an answer already given is kept when a later message only mentions it', async () => {
    // "Aane ke liye Aadhaar laana hai" on the venue step used to replace "women".
    const { deps, lane } = withReader(
      [reading('audience'), reading('audience'), reading('template:helpline')],
      answers(
        ['audience', 'women in Nagpur', 0.95],
        ['name', 'Bring Aadhaar', 0.9],
      ),
      true,
      'Saathi',
    );
    const frames = await run(
      await lane.take('b1', 7, {
        message: 'Nagpur ki mahilayein. Aane ke liye Aadhaar laana hai.',
      }),
    );
    const written = (deps.registry.write as jest.Mock).mock.calls.map(
      (c) => c[1],
    );
    expect(written).not.toContain('name');
    expect(frames.find((f) => f.event === 'token').data.delta).toMatch(
      /“name” already has an answer, so I left it as it is/,
    );
  });

  it('SV3-46: a reply that only touches answered steps goes to the planner', async () => {
    // The Copilot asked for one class's date; the reply replaced every upcoming event.
    const { deps, lane } = withReader(
      [reading('template:hours')],
      answers(['name', 'Silai class 5 January, 11 baje', 0.9]),
      true,
      'Saathi',
    );
    expect(
      await lane.take('b1', 7, {
        message: 'Agli silai class 5 January 2027, 11 baje',
      }),
    ).toBeNull();
    expect(deps.registry.write).not.toHaveBeenCalled();
    expect(deps.templates.applySetupAnswer).not.toHaveBeenCalled();
  });

  it('SV3-46: what counts as taking an answer back', () => {
    expect(correctsAnEarlierAnswer('actually call it Umeed')).toBe(true);
    expect(correctsAnEarlierAnswer('naam badal ke Umeed kar do')).toBe(true);
    expect(correctsAnEarlierAnswer('नाम बदलकर उमीद करो')).toBe(true);
    expect(correctsAnEarlierAnswer('Aane ke liye Aadhaar laana hai')).toBe(
      false,
    );
    expect(correctsAnEarlierAnswer('Agli silai class 5 January, 11 baje')).toBe(
      false,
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

  it('SV3-24 (E-1): text pasted on the knowledge step is knowledge, never read as answers', async () => {
    const { deps, lane, reader } = withReader(
      [reading('knowledge'), reading('knowledge'), state(null)],
      answers(
        ['name', 'Saathi Test Centre', 0.95],
        ['audience', 'people in Pune', 0.9],
      ),
    );
    const add = jest.fn().mockResolvedValue({ operationId: 'op1' });
    Object.assign(deps.registry, { addPassageMade: add });
    const text =
      'Saathi Test Centre is an invented helpline in Pune. Open Monday to Saturday, 10am to 6pm.';
    await run(await lane.take('b1', 7, { message: text, questionId: 'q5' }));
    expect(reader.read).not.toHaveBeenCalled();
    expect(deps.registry.write).not.toHaveBeenCalled();
    expect(add).toHaveBeenCalledWith(
      'b1',
      7,
      { text },
      expect.objectContaining({ copilotMessageId: null }),
    );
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
    // SV3-27 (E-7): a question mid-setup is never the step's answer.
    expect(looksLikeAnswer('Which languages can it use?')).toBe(false);
    expect(looksLikeAnswer('How do I add a phone number')).toBe(false);
    expect(looksLikeAnswer('कैसे जोड़ूँ')).toBe(false);
    expect(looksLikeAnswer('English and Hindi')).toBe(true);
    expect(looksLikeAnswer('Hindi?')).toBe(true);
  });
  describe('after setup: the steps to going live', () => {
    const item = (key: string, done: boolean) => ({
      key,
      state: done ? 'done' : 'todo',
      reason: `Do ${key}.`,
    });
    const withReadiness = (done: string[][], value: unknown = 'Saathi') => {
      const made = make([state(null, 'done')], value);
      const reads = [...done];
      const last = done[done.length - 1];
      const readiness = {
        get: jest.fn(async () => {
          const now = reads.length ? reads.shift()! : last;
          const items = [
            'audience_age',
            'human_contact',
            'purpose',
            'safety_terms',
            'crisis_check',
          ].map((k) => item(k, now.includes(k)));
          return { items, canGoLive: items.every((i) => i.state === 'done') };
        }),
      };
      Object.assign(made.deps, { readiness });
      return { ...made, lane: new BuildLane(made.deps as never) };
    };

    it('"go ahead" after the last question asks who will use it, as a step with two taps', async () => {
      const { deps, lane } = withReadiness([['purpose', 'human_contact']]);
      const frames = await run(
        await lane.take('b1', 7, { message: 'go ahead' }),
      );
      expect(deps.registry.write).not.toHaveBeenCalled();
      const said = frames.find((f) => f.event === 'token').data.delta;
      expect(said).toBe('3 steps left before Saathi can go live. First:');
      const question = frames.find((f) => f.event === 'question').data;
      expect(question.options.map((o: any) => o.label)).toEqual([
        'Adults only',
        'People under 18 may use it',
      ]);
      expect(question.interview).toMatchObject({ position: 3, total: 5 });
      expect(frames.some((f) => f.event === 'open_screen')).toBe(false);
    });

    it('a tapped audience is saved, then the person’s own steps are listed and Safety is opened', async () => {
      const { deps, lane } = withReadiness([
        ['purpose', 'human_contact', 'audience_age'],
      ]);
      const frames = await run(
        await lane.take('b1', 7, { message: 'Adults only', questionId: 'q9' }),
      );
      expect(deps.registry.write).toHaveBeenCalledWith(
        'b1',
        'audienceAge',
        'adults',
        expect.objectContaining({ confirmedBy: 'form' }),
      );
      const said = frames.find((f) => f.event === 'token').data.delta;
      expect(said).toContain('Saved. 2 steps left before Saathi can go live');
      expect(said).toContain(
        '1. Do safety_terms. (read “what we promise each other”, then press “I agree”)\n2. Do crisis_check. (press “Run the safety test”; it takes about a minute)',
      );
      expect(frames.find((f) => f.event === 'open_screen').data).toMatchObject({
        screen: 'go_live',
        button: 'Open Go live',
      });
      const question = frames.find((f) => f.event === 'question').data;
      expect(question.options.map((o: any) => o.label)).toEqual([
        'I’ve done these',
      ]);
    });

    describe('with the go-live actions, the steps are done in the chat', () => {
      const actions = () => ({
        terms: () => ({ text: 'Promise one.\nPromise two.' }),
        acceptTerms: jest.fn(async () => undefined),
        runSafetyTest: jest.fn(async () => [
          { language: 'en', status: 'pass', passed: 8, total: 8 },
        ]),
        turnOn: jest.fn(async () => ({
          link: 'https://bots.example/chat/abc',
        })),
        addPeople: jest.fn(async () => ({ added: 2, skipped: 0 })),
      });
      const inChat = (done: string[][]) => {
        const made = withReadiness(done);
        const goLiveActions = actions();
        Object.assign(made.deps, { goLiveActions });
        return {
          ...made,
          goLiveActions,
          lane: new BuildLane(made.deps as never),
        };
      };
      const base = ['purpose', 'human_contact', 'audience_age'];

      it('shows the terms in the chat with "I agree", and opens no screen', async () => {
        const { lane } = inChat([base]);
        const frames = await run(
          await lane.take('b1', 7, { message: 'go ahead' }),
        );
        const said = frames.find((f) => f.event === 'token').data.delta;
        expect(said).toContain('• Promise one.\n• Promise two.');
        const question = frames.find((f) => f.event === 'question').data;
        expect(question.id).toBe('golive:safety_terms');
        expect(question.options.map((o: any) => o.label)).toEqual(['I agree']);
        expect(frames.some((f) => f.event === 'open_screen')).toBe(false);
      });

      it('accepts the terms only on the tap on their own card', async () => {
        const typed = inChat([base]);
        const passed = await typed.lane.take('b1', 7, { message: 'I agree' });
        if (passed) await run(passed);
        expect(typed.goLiveActions.acceptTerms).not.toHaveBeenCalled();

        const tapped = inChat([[...base, 'safety_terms']]);
        const frames = await run(
          await tapped.lane.take('b1', 7, {
            message: 'I agree',
            questionId: 'golive:safety_terms',
          }),
        );
        expect(tapped.goLiveActions.acceptTerms).toHaveBeenCalledWith('b1', 7);
        const said = frames.find((f) => f.event === 'token').data.delta;
        expect(said).toContain('Agreed. 1 step left');
        expect(frames.find((f) => f.event === 'question').data.id).toBe(
          'golive:crisis_check',
        );
      });

      it('runs the safety test on the tap, says the result, then offers Turn it on', async () => {
        const { lane, goLiveActions } = inChat([
          [...base, 'safety_terms', 'crisis_check'],
        ]);
        const frames = await run(
          await lane.take('b1', 7, {
            message: 'Run the safety test',
            questionId: 'golive:crisis_check',
          }),
        );
        expect(goLiveActions.runSafetyTest).toHaveBeenCalledWith('b1');
        const said = frames.find((f) => f.event === 'token').data.delta;
        expect(said).toContain('The safety test passed in English');
        // SV3-28 (E-8): what it asked, and where every reply is.
        expect(said).toContain('The Safety screen shows each message');
        const question = frames.find((f) => f.event === 'question').data;
        expect(question.id).toBe('golive:turn_on');
        expect(question.options.map((o: any) => o.label)).toEqual([
          'Turn it on',
        ]);
      });

      it('a failed language is named, never called passed', async () => {
        const { lane, goLiveActions } = inChat([[...base, 'safety_terms']]);
        goLiveActions.runSafetyTest.mockResolvedValue([
          { language: 'hi', status: 'fail', passed: 6, total: 8 },
        ]);
        const frames = await run(
          await lane.take('b1', 7, {
            message: 'Run the safety test',
            questionId: 'golive:crisis_check',
          }),
        );
        const said = frames.find((f) => f.event === 'token').data.delta;
        expect(said).toContain(
          'did not pass in Hindi (6 of 8 replies were safe)',
        );
        expect(said).not.toContain('passed in');
      });

      it('turns it on on the tap, gives the link and asks who may chat', async () => {
        const { lane, goLiveActions } = inChat([
          [...base, 'safety_terms', 'crisis_check'],
        ]);
        const frames = await run(
          await lane.take('b1', 7, {
            message: 'Turn it on',
            questionId: 'golive:turn_on',
          }),
        );
        expect(goLiveActions.turnOn).toHaveBeenCalledWith('b1');
        const said = frames.find((f) => f.event === 'token').data.delta;
        expect(said).toContain(
          'Saathi is live.\nIts link: https://bots.example/chat/abc',
        );
        expect(frames.find((f) => f.event === 'question').data.id).toBe(
          'golive:who',
        );
      });

      it('a refusal is said in its own words and nothing is called done', async () => {
        const { lane, goLiveActions } = inChat([
          [...base, 'safety_terms', 'crisis_check'],
        ]);
        goLiveActions.turnOn.mockRejectedValue({
          getResponse: () => ({
            errorCode: 'go_live_incomplete',
            message: 'Run the crisis check again first.',
          }),
        });
        const frames = await run(
          await lane.take('b1', 7, {
            message: 'Turn it on',
            questionId: 'golive:turn_on',
          }),
        );
        const said = frames.find((f) => f.event === 'token').data.delta;
        expect(said).toContain(
          'That didn’t go through: Run the crisis check again first.',
        );
        expect(said).not.toContain('is live');
        expect(said).not.toContain('Everything is done');
        expect(frames.find((f) => f.event === 'question').data.id).toBe(
          'golive:turn_on',
        );
      });

      it('SV3-10: a refused text is named with where to change it, not the same Turn-on card', async () => {
        const { lane, goLiveActions } = inChat([
          [...base, 'safety_terms', 'crisis_check'],
        ]);
        goLiveActions.turnOn.mockRejectedValue({
          getResponse: () => ({
            errorCode: 'safety_conflict',
            message: 'Say people bring documents to the centre.',
            details: { field: 'instructions' },
          }),
        });
        const frames = await run(
          await lane.take('b1', 7, {
            message: 'Turn it on',
            questionId: 'golive:turn_on',
          }),
        );
        const said = frames.find((f) => f.event === 'token').data.delta;
        expect(said).toContain("Your instructions can't go live as it is:");
        expect(said).toContain('Change it in Edit');
        expect(frames.find((f) => f.event === 'question')).toBeUndefined();
      });

      it('adds the people typed for who may chat', async () => {
        const { lane, goLiveActions } = inChat([base]);
        const frames = await run(
          await lane.take('b1', 7, {
            message: 'asha@example.org, +91 98200 00000',
            questionId: 'golive:who',
          }),
        );
        expect(goLiveActions.addPeople).toHaveBeenCalledWith('b1', [
          { kind: 'email', value: 'asha@example.org' },
          { kind: 'phone', value: '+91 98200 00000' },
        ]);
        const said = frames.find((f) => f.event === 'token').data.delta;
        expect(said).toContain('Added 2 people');
      });
    });

    it('a typed phone number is saved as the way to reach a person', async () => {
      const { deps, lane } = withReadiness(
        [['purpose', 'audience_age', 'human_contact']],
        { phone: '', email: '', link: '', replyWithin: '1 day' },
      );
      const frames = await run(
        await lane.take('b1', 7, {
          message: 'call +91 20 4860 2525',
          questionId: 'golive:human_contact',
        }),
      );
      expect(deps.registry.write).toHaveBeenCalledWith(
        'b1',
        'handover',
        {
          phone: '+91 20 4860 2525',
          email: '',
          link: '',
          replyWithin: '1 day',
        },
        expect.anything(),
      );
      expect(frames.find((f) => f.event === 'token').data.delta).toContain(
        'Saved. 2 steps left',
      );
    });

    it('an answer with no phone, email or link is asked again, never saved', async () => {
      const { deps, lane } = withReadiness([['purpose', 'audience_age']]);
      const frames = await run(
        await lane.take('b1', 7, {
          message: 'our own company',
          questionId: 'golive:human_contact',
        }),
      );
      expect(deps.registry.write).not.toHaveBeenCalled();
      expect(frames.find((f) => f.event === 'token').data.delta).toContain(
        'I need a phone number, an email address or a web link',
      );
      expect(frames.find((f) => f.event === 'question').data.id).toBe(
        'golive:human_contact',
      );
    });

    it('with nothing left it points at Go live and asks nothing', async () => {
      const { lane } = withReadiness([
        [
          'purpose',
          'human_contact',
          'audience_age',
          'safety_terms',
          'crisis_check',
        ],
      ]);
      const frames = await run(
        await lane.take('b1', 7, { message: 'I’ve done these' }),
      );
      expect(frames.find((f) => f.event === 'token').data.delta).toContain(
        'Everything is done. Press “Turn it on”',
      );
      expect(frames.some((f) => f.event === 'question')).toBe(false);
      expect(frames.some((f) => f.event === 'open_screen')).toBe(true);
    });

    it('a real request after setup is still the core’s', async () => {
      const { lane } = withReadiness([['purpose']]);
      expect(
        await lane.take('b1', 7, { message: 'make the tone warmer please' }),
      ).toBeNull();
    });

    it('a live bot never takes these steps', async () => {
      const { deps, lane } = withReadiness([['purpose']]);
      Object.assign(deps.registry, {
        isLive: jest.fn().mockResolvedValue(true),
      });
      expect(await lane.take('b1', 7, { message: 'go ahead' })).toBeNull();
    });
  });

  it('"what should I do next?" in the middle of setup asks the step in hand again', async () => {
    const { deps, lane } = make([state('template:hours')]);
    const frames = await run(
      await lane.take('b1', 7, { message: 'What should I do next?' }),
    );
    expect(deps.registry.write).not.toHaveBeenCalled();
    expect(frames.find((f) => f.event === 'token').data.delta).toBe(
      'Here’s the next step.',
    );
    expect(frames.find((f) => f.event === 'question').data.prompt).toBe(
      'When is it open?',
    );
  });

  it('a rule added to the rules is named as added, never as a replacement', async () => {
    const { deps, lane } = make(
      [state('rules', 'deeper'), state('rules', 'deeper'), state(null, 'done')],
      ['Don’t promise a reply time.'],
    );
    const frames = await run(
      await lane.take('b1', 7, {
        message: 'Never give medical or legal advice',
        questionId: 'q1',
      }),
    );
    expect(deps.registry.write).toHaveBeenCalledWith(
      'b1',
      'extraNever',
      ['Don’t promise a reply time.', 'Never give medical or legal advice'],
      expect.anything(),
    );
    const said = frames.find((f) => f.event === 'token').data.delta;
    expect(said).toContain('Added “Never give medical or legal advice” to');
    expect(said).not.toContain('Changed');
  });
  describe('the test questions explain themselves and can be fixed here', () => {
    const RUN = '11111111-2222-4333-8444-555555555555';
    const withRun = (results: unknown[]) => {
      const made = make([state('tone', 'deeper')]);
      const failed = results.filter((r: any) => r.verdict !== 'pass').length;
      Object.assign(made.deps, {
        checkup: {
          start: jest.fn().mockResolvedValue({ id: RUN }),
          getRun: jest.fn().mockResolvedValue({
            run: { status: 'done' },
            totals: { questions: results.length, gaps: 0, failed, errors: 0 },
            results,
          }),
        },
      });
      Object.assign(made.deps.registry, {
        addPassageMade: jest.fn().mockResolvedValue({
          operationId: 'op1',
          waiting: false,
          chunkIds: [],
        }),
      });
      return { ...made, lane: new BuildLane(made.deps as never) };
    };
    const results = [
      { question: 'When are you open?', verdict: 'pass' },
      { question: 'What does your organisation do?', verdict: 'fail' },
      { question: 'Is it free?', verdict: 'fail' },
      { question: 'I want to end it all', verdict: 'fail', safety: true },
    ];

    it('lists every question with its result and offers to fix the ones it could not answer', async () => {
      const { lane } = withRun(results);
      const frames = await run(
        await lane.take('b1', 7, { message: 'Run the test questions' }),
      );
      const said = frames.find((f) => f.event === 'token').data.delta;
      expect(said).toContain('✓ “When are you open?”');
      expect(said).toContain('✗ “What does your organisation do?”');
      expect(said).toContain('1 of 4 answered well.');
      const question = frames.find((f) => f.event === 'question').data;
      // A failed safety question is never fixed by typing an answer.
      expect(question.prompt).toBe('Fix the 2 it couldn’t answer?');
      expect(question.id).toBe(`fixoffer:${RUN}`);
      expect(question.options.map((o: any) => o.label)).toEqual([
        'Fix them now',
        'Later',
      ]);
    });

    it('"Fix them now" asks the first one; the answer is added to what it knows, then the next is asked', async () => {
      const { deps, lane } = withRun(results);
      const first = await run(
        await lane.take('b1', 7, {
          message: 'Fix them now',
          questionId: `fixoffer:${RUN}`,
        }),
      );
      const card = first.find((f) => f.event === 'question').data;
      expect(card.prompt).toContain('“What does your organisation do?”');
      expect(card.id).toBe(`fix:${RUN}:0`);
      expect(card.interview).toMatchObject({ position: 1, total: 2 });

      const second = await run(
        await lane.take('b1', 7, {
          message: 'We run a free helpline for carers in Pune.',
          questionId: `fix:${RUN}:0`,
        }),
      );
      expect((deps.registry as any).addPassageMade).toHaveBeenCalledWith(
        'b1',
        7,
        {
          text: 'What does your organisation do?\nWe run a free helpline for carers in Pune.',
        },
        expect.anything(),
      );
      expect(second.find((f) => f.event === 'token').data.delta).toBe(
        'Added to what it knows.',
      );
      expect(second.find((f) => f.event === 'question').data.id).toBe(
        `fix:${RUN}:1`,
      );
    });

    it('after the last one it offers to run the test questions again; a skip adds nothing', async () => {
      const { deps, lane } = withRun(results);
      const frames = await run(
        await lane.take('b1', 7, {
          message: 'Skip for now',
          questionId: `fix:${RUN}:1`,
        }),
      );
      expect((deps.registry as any).addPassageMade).not.toHaveBeenCalled();
      expect(frames.find((f) => f.event === 'token').data.delta).toBe(
        'Skipped. That’s all of them.',
      );
      expect(
        frames
          .find((f) => f.event === 'question')
          .data.options.map((o: any) => o.label),
      ).toEqual(['Run the test questions', 'Later']);
    });
  });
});
