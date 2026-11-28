import { ConflictException } from '@nestjs/common';
import { CheckupService } from '../checkup/checkup.service';
import { ChangeService } from '../home/change.service';
import { versionOf } from '../home/home-fields';

jest.mock('src/common/execution/execution-manager', () => ({
  ExecutionManager: {
    getUserId: () => 7,
    getTenantId: () => 'tenant-1',
    getExecutionId: () => undefined,
  },
}));

const field = (value: unknown) => ({ value, version: versionOf(value) });

function build(fields: Record<string, unknown> = {}) {
  const state = {
    tone: 'warm',
    introduction: 'Hi.',
    avoidTopics: [] as string[],
    ...fields,
  };
  const home = {
    get: jest.fn(async () => ({
      fields: Object.fromEntries(
        Object.entries(state).map(([k, v]) => [k, field(v)]),
      ),
      safety: {
        rules: [
          { id: 'pack-0', text: 'No diagnosis.', fixed: true },
          { id: 'own-0', text: 'Quote group prices', fixed: false },
        ],
        version: 'v1',
      },
    })),
    saveField: jest.fn(async (_id, dto: { field: string; value: unknown }) => {
      (state as Record<string, unknown>)[dto.field] = dto.value;
    }),
    changeRule: jest.fn(),
  };
  const events: unknown[] = [];
  const draft = { id: 'd', events: [] as Record<string, unknown>[] };
  const drafts = {
    findByChatbot: jest.fn(async () => draft),
    update: jest.fn(async (d, patch, newEvents = []) => {
      Object.assign(draft, patch);
      draft.events = [...draft.events, ...newEvents];
      events.push(...newEvents);
      return draft;
    }),
  };
  const ai = { proposeChange: jest.fn(), getPromptOverrides: jest.fn() };
  const access = {
    assert: jest.fn(async () => ({
      chatbot: { safetyPack: 'mental_health', rules: { never: [] } },
    })),
  };
  const checkup = { scheduleAfterChange: jest.fn() };
  const service = new ChangeService(
    home as never,
    drafts as never,
    ai as never,
    access as never,
    checkup as never,
  );
  return { service, home, drafts, ai, checkup, state, draft };
}

describe('ChangeService (change by chat)', () => {
  it('proposes what ally-ai suggests, with the pack rules as context', async () => {
    const h = build();
    h.ai.proposeChange.mockResolvedValue({
      reply: "I'd make it formal.",
      refused: false,
      changes: [{ field: 'tone', before: 'warm', after: 'formal' }],
    });
    const proposal = await h.service.propose('bot', 'make it more formal');
    expect(proposal.changes).toEqual([
      { field: 'tone', before: 'warm', after: 'formal' },
    ]);
    expect(
      h.ai.proposeChange.mock.calls[0][0].safety_rules.length,
    ).toBeGreaterThan(0);
    expect(h.home.saveField).not.toHaveBeenCalled();
  });

  it('keeps the suggested questions unless the request mentions them (TF1 round 2)', async () => {
    const h = build();
    const changes = [
      { field: 'tone', before: 'warm', after: 'formal' },
      { field: 'suggested_questions', before: ['a'], after: ['b'] },
    ];
    h.ai.proposeChange.mockResolvedValue({
      reply: 'ok',
      refused: false,
      changes,
    });
    expect(
      (await h.service.propose('bot', 'make it more formal')).changes,
    ).toEqual([{ field: 'tone', before: 'warm', after: 'formal' }]);
    expect(
      (await h.service.propose('bot', 'add a suggested question about fees'))
        .changes,
    ).toEqual(changes);
  });

  it("sends ally_ai_builder_change's live text from the Skills Store", async () => {
    const h = build();
    const live = { ally_ai_builder_change: { prompt: 'End with: Done.' } };
    h.ai.getPromptOverrides.mockResolvedValue(live);
    h.ai.proposeChange.mockResolvedValue({
      reply: 'ok',
      refused: false,
      changes: [],
    });
    await h.service.propose('bot', 'make it more formal');
    expect(h.ai.getPromptOverrides).toHaveBeenCalledWith([
      'ally_ai_builder_change',
    ]);
    expect(h.ai.proposeChange.mock.calls[0][0].prompts).toEqual(live);
  });

  it('a failed Skills Store read leaves the prompt to ally-ai, and still proposes', async () => {
    const h = build();
    h.ai.getPromptOverrides.mockRejectedValue(new Error('store down'));
    h.ai.proposeChange.mockResolvedValue({
      reply: 'ok',
      refused: false,
      changes: [],
    });
    await h.service.propose('bot', 'make it more formal');
    expect(h.ai.proposeChange.mock.calls[0][0]).not.toHaveProperty('prompts');
  });

  it("a refusal comes back in the deck's words, with nothing to apply", async () => {
    const h = build();
    h.ai.proposeChange.mockResolvedValue({
      reply: '',
      refused: true,
      changes: [],
    });
    const proposal = await h.service.propose(
      'bot',
      'turn off the crisis rules',
    );
    expect(proposal).toEqual({
      refused: true,
      // UX2 (§5): the refusal names the rule it protects and what can still change.
      message:
        "I can't remove the crisis reply. It's what keeps people safe. Everything else can still change: the greeting, its name, its tone and how it answers.",
      changes: [],
    });
  });

  it('applies through the home field saves, records it and starts no checkup', async () => {
    const h = build();
    const { eventId } = await h.service.apply('bot', [
      { field: 'tone', before: 'warm', after: 'formal' },
      { field: 'avoid_topic', after: 'prices' },
      { field: 'add_rule', after: 'Give legal advice' },
    ]);
    expect(h.state.tone).toBe('formal');
    expect(h.state.avoidTopics).toEqual(['prices']);
    expect(h.home.changeRule).toHaveBeenCalledWith(
      'bot',
      expect.objectContaining({ op: 'add', text: 'Give legal advice' }),
      // Recorded once, as the change by chat, not again as an edit by hand (chunk 20d-2).
      { record: false },
    );
    expect(h.draft.events.map((e) => e.id)).toContain(eventId);
    // Stage 4: no automatic re-run of saved tests after a change.
    expect(h.checkup.scheduleAfterChange).not.toHaveBeenCalled();
  });

  it('refuses as stale when the value changed since the proposal', async () => {
    const h = build({ tone: 'balanced' });
    await expect(
      h.service.apply('bot', [
        { field: 'tone', before: 'warm', after: 'formal' },
      ]),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('never writes a field outside the list (the pack is out of reach)', async () => {
    const h = build();
    await expect(
      h.service.apply('bot', [
        { field: 'safetyPack', before: 'x', after: 'standard' },
      ]),
    ).rejects.toThrow();
    expect(h.home.saveField).not.toHaveBeenCalled();
  });

  it('undo puts it back and is recorded', async () => {
    const h = build();
    const { eventId } = await h.service.apply('bot', [
      { field: 'tone', before: 'warm', after: 'formal' },
      { field: 'avoid_topic', after: 'prices' },
    ]);
    await h.service.undo('bot', eventId);
    expect(h.state.tone).toBe('warm');
    expect(h.state.avoidTopics).toEqual([]);
    expect(h.draft.events.find((e) => e.id === eventId)?.undoneBy).toBeTruthy();
    expect(h.draft.events[h.draft.events.length - 1]?.kind).toBe('undo');
  });
});

describe('CheckupService.scheduleAfterChange', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('never starts a run on its own any more (stage 4: saved tests run only on request)', () => {
    const service = new CheckupService(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
    const start = jest.spyOn(service, 'start').mockResolvedValue({} as never);
    service.scheduleAfterChange('bot');
    jest.advanceTimersByTime(10 * 60_000);
    expect(start).not.toHaveBeenCalled();
  });

  // TF1 F8: before go-live the greeting is in the working copy; the preview said "—" and Apply
  // wrote only the live row, so the change was lost at Go live.
  it('reads and writes the working copy the owner sees and publishes', async () => {
    const h = build({ introduction: '' });
    (h.draft as Record<string, unknown>).draftConfig = {
      introduction: "Hi, I'm the assistant for Saathi.",
      tone: 'warm',
    };
    h.ai.proposeChange.mockResolvedValue({
      reply: 'ok',
      refused: false,
      changes: [],
    });
    await h.service.propose('bot', 'say calls are free');
    expect(h.ai.proposeChange.mock.calls[0][0].current.introduction).toBe(
      "Hi, I'm the assistant for Saathi.",
    );

    await h.service.apply('bot', [
      {
        field: 'introduction',
        before: "Hi, I'm the assistant for Saathi.",
        after: "Hi, I'm the assistant for Saathi. Calls are free.",
      },
    ]);
    expect(
      (
        (h.draft as Record<string, unknown>).draftConfig as Record<
          string,
          unknown
        >
      ).introduction,
    ).toBe("Hi, I'm the assistant for Saathi. Calls are free.");
    expect(h.state.introduction).toBe(
      "Hi, I'm the assistant for Saathi. Calls are free.",
    );
  });
});
