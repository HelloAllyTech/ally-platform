import {
  OPT_IN_SWITCHES,
  optInSwitchFromEnv,
  sessionsEnabled,
  SWITCHES,
  switchFromEnv,
} from '../switches';

/** SS1's four switches are live: on unless set to `false`, `0` or `off`. */
const SESSION_SWITCHES = [
  SWITCHES.sessions,
  SWITCHES.sessionCrisis,
  SWITCHES.sessionResults,
  SWITCHES.sessionCheckIn,
];

describe('switches', () => {
  it.each(SESSION_SWITCHES)('%s is on when it is not set', (name) => {
    expect(switchFromEnv(name, {})).toBe(true);
    expect(switchFromEnv(name, { [name]: '' })).toBe(true);
    expect(switchFromEnv(name, { [name]: 'true' })).toBe(true);
  });

  it.each(SESSION_SWITCHES)('%s turns off with false, 0 or off', (name) => {
    for (const value of ['false', '0', 'off', ' OFF ']) {
      expect(switchFromEnv(name, { [name]: value })).toBe(false);
    }
  });

  it('reads guided sessions the same way', () => {
    expect(sessionsEnabled({})).toBe(true);
    expect(sessionsEnabled({ ASSISTANT_SESSIONS_ENABLED: 'false' })).toBe(
      false,
    );
  });

  it('keeps the opt-in switches off until set', () => {
    for (const name of Object.values(OPT_IN_SWITCHES)) {
      expect(optInSwitchFromEnv(name, {})).toBe(false);
      expect(optInSwitchFromEnv(name, { [name]: 'true' })).toBe(true);
    }
  });
});
