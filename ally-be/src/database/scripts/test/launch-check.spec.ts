import {
  formatLaunchReport,
  jobsOnRouter,
  launchExitCode,
  runLaunchChecks,
  type LaunchCheckInput,
} from '../launch-check.lib';

// FX21 (TA-9): `npm run launch:check`.
describe('launch:check', () => {
  const ready: LaunchCheckInput = {
    pendingMigrations: [],
    env: {},
    settings: { whatsapp_bot: { enabled: true } },
    today: new Date('2026-12-22T00:00:00Z'),
    uses: [],
  };
  const level = (input: LaunchCheckInput, id: string) =>
    runLaunchChecks(input).find((r) => r.id === id)!.level;

  it('a ready deploy passes with every check', () => {
    const results = runLaunchChecks(ready);
    expect(results.map((r) => [r.id, r.level])).toEqual([
      ['migrations', 'pass'],
      ['switches', 'pass'],
      ['whatsapp', 'pass'],
      ['retiring-models', 'pass'],
      ['crisis-direct', 'pass'],
      ['routing', 'pass'],
    ]);
    expect(launchExitCode(results)).toBe(0);
  });

  it('a migration not run fails', () => {
    const input = { ...ready, pendingMigrations: ['AddThing1999'] };
    expect(level(input, 'migrations')).toBe('fail');
    expect(launchExitCode(runLaunchChecks(input))).toBe(1);
  });

  it('a Good Bots switch turned off is a warning naming it', () => {
    const input = {
      ...ready,
      env: { GOOD_BOTS_OUTPUT_SCREEN_ENABLED: 'false' },
    };
    const result = runLaunchChecks(input).find((r) => r.id === 'switches')!;
    expect(result.level).toBe('warn');
    expect(result.detail.join(' ')).toContain(
      'GOOD_BOTS_OUTPUT_SCREEN_ENABLED',
    );
  });

  it('WhatsApp off warns; no settings row fails', () => {
    expect(
      level(
        { ...ready, settings: { whatsapp_bot: { enabled: false } } },
        'whatsapp',
      ),
    ).toBe('warn');
    expect(level({ ...ready, settings: {} }, 'whatsapp')).toBe('fail');
  });

  it('a job on a model retiring within 30 days fails (no waiver is left after FX21)', () => {
    const uses = [
      { model: 'gpt-4.1-mini', where: 'job some-new-job', kind: 'job' },
    ] as never;
    expect(level({ ...ready, uses }, 'retiring-models')).toBe('fail');
    const old = [
      { model: 'gpt-4o-mini', where: 'job exact-answers-match', kind: 'job' },
    ] as never;
    expect(level({ ...ready, uses: old }, 'retiring-models')).toBe('fail');
  });

  it("the code's own model uses retire nowhere near (FX21 Stop 5)", () => {
    expect(level({ ...ready, uses: undefined }, 'retiring-models')).toBe(
      'pass',
    );
  });

  it('crisis always stays direct: a safety job on OpenRouter fails', () => {
    const input = {
      ...ready,
      settings: {
        ...ready.settings,
        model_router_jobs: { jobs: ['whatsapp-answer', 'output-screen'] },
      },
    };
    expect(jobsOnRouter(input)).toEqual(['whatsapp-answer', 'output-screen']);
    const result = runLaunchChecks(input).find(
      (r) => r.id === 'crisis-direct',
    )!;
    expect(result.level).toBe('fail');
    expect(result.detail).toEqual(['output-screen']);
    expect(
      level(
        {
          ...ready,
          env: { MODEL_ROUTER_JOBS: 'apply-safety-judge,whatsapp-answer' },
        },
        'crisis-direct',
      ),
    ).toBe('fail');
    expect(
      level(
        { ...ready, env: { MODEL_ROUTER_JOBS: 'whatsapp-crisis-check' } },
        'crisis-direct',
      ),
    ).toBe('fail');
  });

  it('routing on without a key fails; with one it is a warning to follow LAUNCH-MESH.md', () => {
    expect(
      level({ ...ready, env: { MODEL_ROUTER_ENABLED: 'true' } }, 'routing'),
    ).toBe('fail');
    expect(
      level(
        {
          ...ready,
          env: { MODEL_ROUTER_ENABLED: 'true' },
          settings: { ...ready.settings, model_router_key: { enc: 'x' } },
        },
        'routing',
      ),
    ).toBe('warn');
  });

  it('the report never prints a key', () => {
    const report = formatLaunchReport(
      runLaunchChecks({
        ...ready,
        env: { OPENROUTER_API_KEY: 'sk-or-secret-value' },
      }),
    );
    expect(report).not.toContain('sk-or-secret-value');
    expect(report).toContain('OpenRouter key: set');
  });
});
