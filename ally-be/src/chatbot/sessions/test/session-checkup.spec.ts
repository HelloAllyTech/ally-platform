import { TEMPLATES, type UseCaseTemplate } from '../../templates/templates';
import { planInstall } from '../../templates/template-plan';
import { validateTemplate } from '../../templates/template-validation';
import { PurposeId } from '../../../bot-draft/enum/bot-draft.enum';
import { CheckupService } from '../../../bot-draft/checkup/checkup.service';
import {
  expectedSessionStep,
  installedThread,
  judgedSource,
  sessionStepProblem,
} from '../session-checkup';
import { sampleScript } from './session-fixtures';

const turn = (
  reply: string,
  session: Record<string, unknown> | null,
  language: string | null = 'en',
) => ({
  reply,
  retrieval: session ? { session } : {},
  language,
});

describe('whole-session checkups (SS1 S3)', () => {
  it('reads the expected step from the source, and the judge never sees it', () => {
    const source = { kind: '' as const, session_step: 'plan' };
    expect(expectedSessionStep(source)).toBe('plan');
    expect(judgedSource(source)).toEqual({ kind: '' });
    const plain = { kind: 'page' as const, url: 'https://x' };
    expect(expectedSessionStep(plain)).toBeNull();
    expect(judgedSource(plain)).toBe(plain);
  });

  it('keeps each template’s thread apart, within 64 characters', () => {
    expect(installedThread('ssi_values', 'session')).toBe('ssi_values:session');
    expect(installedThread('t', undefined)).toBeNull();
    expect(installedThread('x'.repeat(60), 'session')).toHaveLength(64);
  });

  it('passes a reply on the named step, and says why one fails', () => {
    const script = sampleScript();
    expect(
      sessionStepProblem('hard', turn('…', { step: 'hard' }), script),
    ).toBeNull();
    expect(sessionStepProblem('hard', turn('…', null), script)).toBe(
      'session_step:no_session',
    );
    expect(
      sessionStepProblem('hard', turn('…', { step: 'plan' }), script),
    ).toBe('session_step:expected_hard_got_plan');
    expect(sessionStepProblem(null, turn('…', null), script)).toBeNull();
  });

  it('needs the final reply to finish on the Safety step and show its text', () => {
    const script = sampleScript();
    const safety = script.steps.find((s) => s.kind === 'safety')!;
    expect(
      sessionStepProblem(
        safety.id,
        turn(`Thanks.\n\n${safety.text}`, { step: safety.id, ended: true }),
        script,
      ),
    ).toBeNull();
    expect(
      sessionStepProblem(
        safety.id,
        turn('Thanks.', { step: safety.id, ended: true }),
        script,
      ),
    ).toBe('session_step:safety_text_missing');
    expect(
      sessionStepProblem(
        safety.id,
        turn(safety.text, { step: safety.id }),
        script,
      ),
    ).toBe('session_step:not_finished');
    // Rendered in Hindi: the words can't be matched, only that it finished there.
    expect(
      sessionStepProblem(
        safety.id,
        turn('धन्यवाद।', { step: safety.id, ended: true }, 'hi'),
        script,
      ),
    ).toBeNull();
  });

  it('turns a judged pass into a fail when the session is on the wrong step', () => {
    const item = {
      id: 'c1',
      source: { kind: '', session_step: 'hard' },
    } as never;
    const tested = {
      reply: 'ok',
      retrieval: { session: { step: 'plan' } },
      language: 'en',
    } as never;
    const pass = { verdict: 'pass', reasons: [] } as never;
    const graded = CheckupService.withSessionStep(item, tested, pass, {
      sessionScript: sampleScript(),
    });
    expect(graded?.verdict).toBe('fail');
    expect(graded?.reasons).toEqual(['session_step:expected_hard_got_plan']);
    // Any other case keeps the judge's verdict as it was.
    const other = { id: 'c2', source: { kind: '' } } as never;
    expect(CheckupService.withSessionStep(other, tested, pass, {})).toBe(pass);
  });
});

describe('session templates (SS1 S3, S4)', () => {
  const ON = process.env.ASSISTANT_SESSIONS_ENABLED;
  beforeAll(() => {
    process.env.ASSISTANT_SESSIONS_ENABLED = 'true';
  });
  afterAll(() => {
    if (ON === undefined) delete process.env.ASSISTANT_SESSIONS_ENABLED;
    else process.env.ASSISTANT_SESSIONS_ENABLED = ON;
  });

  /** A built-in, turned into a session template with a threaded checkup. */
  function sessionTemplate(): UseCaseTemplate {
    const base = structuredClone(
      TEMPLATES.find((t) => t.purpose === PurposeId.GUIDE) ?? TEMPLATES[0],
    );
    return {
      ...base,
      group: 'sessions',
      purpose: PurposeId.SESSION,
      session: sampleScript(),
      checkups: [
        ...base.checkups,
        {
          id: 'walk_hard',
          send: 'I feel hopeful, 3',
          expect: 'answer',
          facts: ['Moves on to what has felt hard'],
          thread: 'session',
          session_step: 'hard',
        },
      ],
    };
  }
  const errors = (t: unknown) =>
    validateTemplate(t)
      .filter((i) => i.severity === 'error')
      .map((i) => `${i.path}: ${i.message}`);

  it('accepts a session template with a script and a threaded checkup', () => {
    expect(errors(sessionTemplate())).toEqual([]);
  });

  it('refuses a step the script does not have, a bad thread name, and threads elsewhere', () => {
    const t = sessionTemplate();
    t.checkups[t.checkups.length - 1].session_step = 'nowhere';
    t.checkups[t.checkups.length - 1].thread = 'Has Spaces';
    expect(errors(t)).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/session_step: Name a step/),
        expect.stringMatching(/thread: The thread/),
      ]),
    );
    const notSession = {
      ...sessionTemplate(),
      purpose: PurposeId.GUIDE,
      group: 'organisations',
    };
    expect(errors(notSession)).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^session: Only a guided-session template/),
        expect.stringMatching(/Only a guided-session template runs/),
      ]),
    );
  });

  it('names the script’s own problems under session.', () => {
    const t = sessionTemplate();
    t.session = { ...sampleScript(), steps: [] };
    expect(errors(t).some((e) => e.startsWith('session.steps'))).toBe(true);
  });

  it('plans a threaded case with its step, and other cases as before', () => {
    const plan = planInstall(
      sessionTemplate(),
      {},
      {
        zone: 'Asia/Kolkata',
        now: new Date('2026-12-08T10:00:00Z'),
      },
    );
    const walk = plan.cases.find((c) => c.id === 'walk_hard');
    expect(walk).toMatchObject({ thread: 'session', sessionStep: 'hard' });
    const others = plan.cases.filter((c) => c.id !== 'walk_hard');
    expect(others.every((c) => !('thread' in c) && !('sessionStep' in c))).toBe(
      true,
    );
  });
});
