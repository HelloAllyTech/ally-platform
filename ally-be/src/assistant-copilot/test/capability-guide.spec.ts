import { PurposeId } from '../../bot-draft/enum/bot-draft.enum';
import {
  BuilderFeatures,
  builderFeatures,
  builderIndex,
  explainBuilder,
  FIELD_GUIDE,
  fieldAbout,
  PURPOSE_GUIDE,
  TOOL_GUIDE,
  TOPIC_GUIDE,
} from '../config/capability-guide';
import { availableConfigFields, CONFIG_FIELDS } from '../config/config-fields';
import { AssistantCopilotToolsService } from '../service/assistant-copilot-tools.service';
import { AssistantCopilotActionsService } from '../service/assistant-copilot-actions.service';

const OFF: BuilderFeatures = {
  sessions: false,
  sessionCrisis: false,
  sessionResults: false,
  sessionCheckIn: false,
};
const ON: BuilderFeatures = {
  sessions: true,
  sessionCrisis: true,
  sessionResults: true,
  sessionCheckIn: true,
};

/** Every tool the copilot can be given, with every option and feature on. */
function allToolNames(): string[] {
  const previous = process.env.ASSISTANT_SESSIONS_ENABLED;
  process.env.ASSISTANT_SESSIONS_ENABLED = 'true';
  try {
    const dep = {} as never;
    const service = new AssistantCopilotToolsService(
      dep,
      dep,
      dep,
      dep,
      dep,
      dep,
      dep,
      dep,
      dep,
      dep,
      dep,
      dep,
      // SS1 S10: the template upgrade, for check_upgrade.
      dep,
      undefined,
      // OX1 P1a and Good Bots phase 2: every tool over a screen's own service.
      new AssistantCopilotActionsService(
        dep,
        dep,
        dep,
        dep,
        dep,
        dep,
        dep,
        dep,
        dep,
        dep,
        dep,
        dep,
      ),
    );
    return service
      .definitions({ book: true, interview: true })
      .map((tool) => tool.name);
  } finally {
    if (previous === undefined) delete process.env.ASSISTANT_SESSIONS_ENABLED;
    else process.env.ASSISTANT_SESSIONS_ENABLED = previous;
  }
}

describe('the copilot knows the whole builder (SS1)', () => {
  it('has a guide entry for every config field, and none for a field that is gone or retired', () => {
    // Good Bots phase 1: a retired field is never offered, so the copilot has no guide to it.
    const offered = CONFIG_FIELDS.filter((f) => !f.retired);
    const names = offered.map((f) => f.name);
    expect(names.filter((n) => !FIELD_GUIDE[n])).toEqual([]);
    expect(Object.keys(FIELD_GUIDE).filter((n) => !names.includes(n))).toEqual(
      [],
    );
    for (const field of offered) {
      expect(fieldAbout(field.name)).toBeTruthy();
      // A field that waits for a switch says so in the guide too.
      expect(FIELD_GUIDE[field.name].needs).toBe(field.needs);
    }
  });

  it('has a guide entry for every purpose', () => {
    expect(Object.values(PurposeId).filter((p) => !PURPOSE_GUIDE[p])).toEqual(
      [],
    );
  });

  it('has a guide entry for every copilot tool', () => {
    const tools = allToolNames();
    expect(tools).toEqual(
      expect.arrayContaining([
        'explain_builder',
        'check_session',
        'check_upgrade',
      ]),
    );
    expect(tools.filter((t) => !TOOL_GUIDE[t])).toEqual([]);
  });

  it('offers the session fields and tool only while sessions are on', () => {
    expect(availableConfigFields(OFF).map((f) => f.name)).not.toEqual(
      expect.arrayContaining(['session']),
    );
    expect(availableConfigFields(ON).map((f) => f.name)).toEqual(
      expect.arrayContaining(['session', 'alwaysRead']),
    );
    expect(builderFeatures({})).toEqual(ON);
    expect(
      builderFeatures({
        ASSISTANT_SESSIONS_ENABLED: 'false',
        ASSISTANT_SESSION_CRISIS_ENABLED: 'false',
        ASSISTANT_SESSION_RESULTS_ENABLED: 'false',
        ASSISTANT_SESSION_CHECKIN_ENABLED: 'false',
      }),
    ).toEqual(OFF);
  });

  it('says in its index what is switched on, and never lists an off purpose', () => {
    const off = builderIndex(OFF);
    expect(off).toMatch(/guided sessions off/);
    expect(off).not.toMatch(/- session:/);
    expect(off).not.toMatch(/sessions \(Guided sessions\)/);
    const on = builderIndex(ON);
    expect(on).toMatch(/guided sessions on/);
    expect(on).toMatch(/- session:/);
    for (const topic of Object.keys(TOPIC_GUIDE).filter(
      (t) => !TOPIC_GUIDE[t].needs,
    )) {
      expect(off).toContain(topic);
    }
  });

  it('explains a topic, a field, or both, and refuses what is switched off', () => {
    const both = explainBuilder({ topic: 'safety', field: 'audienceAge' }, OFF);
    expect(both.ok).toBe(true);
    if (both.ok) {
      expect(both.topic?.title).toBe('Safety');
      expect(both.field?.name).toBe('audienceAge');
    }
    expect(explainBuilder({ topic: 'sessions' }, OFF).ok).toBe(false);
    expect(explainBuilder({ field: 'session' }, OFF).ok).toBe(false);
    const sessions = explainBuilder({ topic: 'sessions' }, ON);
    expect(sessions.ok && sessions.topic?.text).toMatch(/exactly as written/);
    expect(explainBuilder({}, ON).ok).toBe(false);
  });
});
