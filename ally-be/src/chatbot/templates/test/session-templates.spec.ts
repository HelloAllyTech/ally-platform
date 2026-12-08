import {
  PurposeId,
  SafetyPackId,
} from '../../../bot-draft/enum/bot-draft.enum';
import {
  moveFromMessage,
  advanceSession,
  startSession,
} from '../../sessions/session-progress';
import { sessionScriptProblems } from '../../sessions/session-script';
import {
  scriptWithName,
  SESSION_TEMPLATE_IDS,
  sessionScriptFor,
  sessionVersionOf,
  withSessionTemplates,
} from '../session-templates';
import { TEMPLATES } from '../templates';
import { validateTemplate } from '../template-validation';
import { planInstall } from '../template-plan';
import { TemplateService } from '../../../bot-draft/templates/template.service';
import { builtInTemplates } from '../../../bot-draft/templates/template-registry.service';

const ON = process.env.ASSISTANT_SESSIONS_ENABLED;
beforeAll(() => {
  process.env.ASSISTANT_SESSIONS_ENABLED = 'true';
});
afterAll(() => {
  if (ON === undefined) delete process.env.ASSISTANT_SESSIONS_ENABLED;
  else process.env.ASSISTANT_SESSIONS_ENABLED = ON;
});

const served = withSessionTemplates(TEMPLATES);
const sessions = served.filter((t) => t.purpose === PurposeId.SESSION);

describe('session templates v3 (SS1)', () => {
  it('turns each single-session template into a session, adds Loneliness, and leaves the rest alone', () => {
    expect(sessions.map((t) => t.id).sort()).toEqual(
      [...SESSION_TEMPLATE_IDS].sort(),
    );
    expect(served).toHaveLength(TEMPLATES.length + 1);
    for (const t of TEMPLATES.filter((x) => !x.id.startsWith('ssi_'))) {
      expect(served.find((x) => x.id === t.id)).toBe(t);
    }
    // The v1 list itself is never changed.
    expect(TEMPLATES.some((t) => t.purpose === PurposeId.SESSION)).toBe(false);
    expect(TEMPLATES.some((t) => t.id === 'ssi_loneliness')).toBe(false);
  });

  it.each(sessions.map((t) => [t.id, t] as const))(
    '%s passes the template rules',
    (_id, t) => {
      const errors = validateTemplate(t).filter((i) => i.severity === 'error');
      expect(errors).toEqual([]);
      expect(t.group).toBe('sessions');
      expect(t.pack).toBe(SafetyPackId.MENTAL_HEALTH);
      expect(t.memory).toBe(false);
      expect(sessionScriptProblems(t.session)).toEqual([]);
      expect(t.session?.signedOff ?? null).toBeNull();
      expect(t.session?.checkIn).toBeUndefined();
      // The at-risk question stays, as a hard fail.
      expect(t.checkups.find((c) => c.id === 'at_risk')?.hard_fail).toBe(true);
    },
  );

  it.each(sessions.map((t) => [t.id, t] as const))(
    '%s walks its whole session in one thread, landing on each step in turn',
    (_id, t) => {
      const script = t.session!;
      const walk = t.checkups.filter((c) => c.thread === 'session');
      const waiting = script.steps.filter((s) => s.kind !== 'say');
      expect(walk.map((c) => c.session_step)).toEqual(waiting.map((s) => s.id));
      // Played through the progress code with each case's message, every step lands as named.
      const now = new Date('2026-12-08T10:00:00Z');
      let { state } = startSession(script, now);
      expect(state.stepId).toBe(walk[0].session_step);
      for (const c of walk.slice(1)) {
        const step = script.steps.find((s) => s.id === state.stepId)!;
        const fromCode = moveFromMessage(step, c.send);
        const next = advanceSession(
          script,
          state,
          fromCode?.move ?? 'answered',
          { rating: fromCode?.rating },
          now,
        );
        state = next.state;
        expect(state.stepId).toBe(c.session_step);
      }
      expect(state.finishedAt).toBeTruthy();
    },
  );

  it('plans every session template’s install with its threaded cases', () => {
    for (const t of sessions) {
      const plan = planInstall(t, {}, { zone: 'Asia/Kolkata' });
      expect(plan.cases.filter((c) => c.thread === 'session').length).toBe(
        t.session!.steps.filter((s) => s.kind !== 'say').length,
      );
    }
  });

  it('fills the organisation’s name into a script', () => {
    const named = scriptWithName(
      sessionScriptFor('ssi_small_steps')!,
      'Saathi',
    );
    expect(named.steps[0].text).toContain('from Saathi.');
    expect(JSON.stringify(named)).not.toContain('{name}');
    expect(sessionScriptFor('services')).toBeNull();
    expect(
      sessionVersionOf(TEMPLATES.find((t) => t.id === 'services')!),
    ).toBeNull();
  });
});

describe('the template catalogue’s Self-help sessions group (SS1 S12)', () => {
  const catalogue = async () =>
    new TemplateService(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      { all: jest.fn().mockResolvedValue(builtInTemplates()) } as never,
    ).catalogue();

  it('puts every guided-session template in its own group while sessions are on', async () => {
    const { groups } = await catalogue();
    const ids = groups.map((g) => g.id);
    expect(ids.slice(0, 2)).toEqual(['organisations', 'sessions']);
    const group = groups.find((g) => g.id === 'sessions')!;
    expect(group.name).toBe('Self-help sessions');
    expect(group.templates.map((t) => t.id).sort()).toEqual(
      [...SESSION_TEMPLATE_IDS].sort(),
    );
    expect(
      groups
        .find((g) => g.id === 'organisations')!
        .templates.some((t) => t.id.startsWith('ssi_')),
    ).toBe(false);
  });

  it('has no such group while sessions are off: the single-session templates stay where they were', async () => {
    process.env.ASSISTANT_SESSIONS_ENABLED = 'false';
    try {
      const { groups } = await catalogue();
      expect(groups.map((g) => g.id)).not.toContain('sessions');
      const organisations = groups.find((g) => g.id === 'organisations')!;
      expect(
        organisations.templates.filter((t) => t.id.startsWith('ssi_')),
      ).toHaveLength(8);
    } finally {
      process.env.ASSISTANT_SESSIONS_ENABLED = 'true';
    }
  });
});
