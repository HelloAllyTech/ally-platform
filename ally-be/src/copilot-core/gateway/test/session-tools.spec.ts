import { checkSession } from '../screen-tools/session-tools';

/** AF2 step 4: check_session checks a guided session as saving it would, and saves nothing. */
describe('AF2 check_session', () => {
  const env = process.env.ASSISTANT_SESSIONS_ENABLED;
  afterEach(() => {
    if (env === undefined) delete process.env.ASSISTANT_SESSIONS_ENABLED;
    else process.env.ASSISTANT_SESSIONS_ENABLED = env;
  });

  it('says what is wrong with a script, as JSON text or an object', () => {
    process.env.ASSISTANT_SESSIONS_ENABLED = 'true';
    const bad = checkSession({ value: '{"title": "Sleep"}' });
    expect(bad.can_save).toBe(false);
    expect((bad.problems as string[]).length).toBeGreaterThan(0);
    expect(checkSession({}).can_save).toBe(false);
  });

  it('is refused while guided sessions are off', () => {
    process.env.ASSISTANT_SESSIONS_ENABLED = 'false';
    expect(checkSession({ value: {} })).toMatchObject({ code: 'refused' });
  });
});
