import { sampleScript } from '../../chatbot/sessions/test/session-fixtures';
import { DEFAULT_WHATSAPP_SETTINGS } from '../../whatsapp/type/whatsapp-settings.type';
import { ChatbotMemberRole } from '../../chatbot/enum/chatbot.enum';
import { availableConfigFields, configField } from '../config/config-fields';
import { FIELD_GUIDE } from '../config/capability-guide';
import { toolForField } from '../config/grouped-tools';
import { mergeFor } from '../config/lever-merges';
import {
  ChangeActor,
  ChangeArea,
  ChangeOrigin,
  ChangeState,
} from '../enum/assistant-copilot.enum';
import { DESCRIBED_FIELDS, headlineOf } from '../history/change-sentence';
import { leverEntry } from '../levers/lever-catalogue';
import { isLever } from '../levers/lever.types';
import { summaryOfInput } from '../service/change-event.service';
import {
  ConfigRegistryService,
  parseValue,
} from '../service/config-registry.service';

const sleep = sampleScript({ key: 'sleep', title: 'Sleeping better' });
const worry = sampleScript({ key: 'worry', title: 'Worrying less' });
const LIBRARY = {
  sessions: [
    { title: 'Feeling hopeful' },
    { title: 'Sleeping better', script: sleep },
  ],
};
const ctx = { live: false };
const refusedFor = (errorCode: string) => ({ response: { errorCode } });

/** The registry over one bot's settings, with guided sessions on or off. */
function setup({ live = false } = {}) {
  const chatbot: Record<string, any> = {
    id: 'bot',
    createdBy: 1,
    model: null,
    settings: { session: sampleScript() },
    safetyPack: 'general',
  };
  const events: any[] = [];
  const settings = {
    get: jest.fn(async () => DEFAULT_WHATSAPP_SETTINGS),
    updateChatbotSettings: jest.fn(async (_c, overrides) => {
      chatbot.settings = overrides;
    }),
  };
  const changes = {
    record: jest.fn(async (input) => {
      const event = {
        id: `e${events.length + 1}`,
        at: new Date(),
        ...input,
        summary: summaryOfInput(input),
      };
      events.push(event);
      return event;
    }),
    latestFor: jest.fn(async () => null),
    waiting: jest.fn(async () => []),
    setState: jest.fn(async () => undefined),
  };
  const service = new ConfigRegistryService(
    {
      getRepository: () => ({ findOne: async () => ({ costLocked: false }) }),
      query: jest.fn(),
    } as never,
    {
      assertCan: jest.fn(async () => ({
        chatbot,
        roles: [ChatbotMemberRole.OWNER],
      })),
    } as never,
    {
      forChatbot: jest.fn(async () => ({
        draft: { draftConfig: {} },
        chatbot,
        live,
      })),
    } as never,
    {} as never,
    {} as never,
    settings as never,
    changes as never,
    undefined,
    undefined,
    undefined,
    { get: () => undefined } as never,
  );
  return { service, chatbot, settings, events };
}

const person = {
  actor: ChangeActor.PERSON,
  origin: ChangeOrigin.FORM,
  userId: 5,
};

describe('the Session library lever (Good Bots phase 5)', () => {
  const was = process.env.ASSISTANT_SESSIONS_ENABLED;
  beforeEach(() => {
    process.env.ASSISTANT_SESSIONS_ENABLED = 'true';
  });
  afterAll(() => {
    if (was === undefined) delete process.env.ASSISTANT_SESSIONS_ENABLED;
    else process.env.ASSISTANT_SESSIONS_ENABLED = was;
  });

  it('is live, written through its own setting, offered only with guided sessions on', () => {
    const entry = leverEntry('session_library');
    if (!entry || !isLever(entry)) throw new Error('no session_library lever');
    expect(entry.status).toMatchObject({
      kind: 'live',
      reach: { by: 'field' },
      fields: ['sessionLibrary'],
    });
    expect(entry.needsSwitch).toBe('sessions');
    expect(configField('sessionLibrary')).toMatchObject({
      source: 'settings',
      needs: 'sessions',
      affectsAnswers: true,
    });
    expect(toolForField('sessionLibrary')?.name).toBe('set_answer_style');
    expect(FIELD_GUIDE.sessionLibrary?.needs).toBe('sessions');
    expect(DESCRIBED_FIELDS).toContain('sessionLibrary');
    expect(
      availableConfigFields({
        sessions: false,
        sessionCrisis: false,
        sessionResults: false,
        sessionCheckIn: false,
        practiceStep: false,
      }).map((f) => f.name),
    ).not.toContain('sessionLibrary');
  });

  describe('its merge: what the form and the copilot edit', () => {
    const merge = mergeFor('sessionLibrary')!;

    it('reads the stored library, with the menu names and the suggest switch', () => {
      expect(merge.form?.map((p) => [p.key, p.kind])).toEqual([
        ['suggest', 'toggle'],
        ['titles', 'lines'],
      ]);
      expect(merge.compose({}, ctx)).toEqual({
        suggest: false,
        titles: [],
        sessions: [],
      });
      expect(
        merge.compose({ sessionLibrary: { ...LIBRARY, suggest: true } }, ctx),
      ).toMatchObject({
        suggest: true,
        titles: ['Feeling hopeful', 'Sleeping better'],
      });
    });

    it('turns suggestions on, and renames sessions in order', () => {
      const stored = { sessionLibrary: LIBRARY };
      expect(merge.split({ suggest: true }, stored, ctx)).toEqual({
        sessionLibrary: { ...LIBRARY, suggest: true },
      });
      expect(
        merge.split({ titles: ['Hope', 'Better sleep'] }, stored, ctx),
      ).toEqual({
        sessionLibrary: {
          sessions: [
            { title: 'Hope' },
            { title: 'Better sleep', script: sleep },
          ],
        },
      });
      // A renaming can't add or drop a session: that needs its script.
      expect(() => merge.split({ titles: ['Hope'] }, stored, ctx)).toThrow(
        /one menu name for each of the 2 sessions/,
      );
      expect(merge.split({ suggest: false }, stored, ctx)).toEqual({});
    });

    it('takes a list of sessions as the library, and null back to its one session', () => {
      expect(merge.split(LIBRARY.sessions, {}, ctx)).toEqual({
        sessionLibrary: LIBRARY,
      });
      expect(merge.split(null, { sessionLibrary: LIBRARY }, ctx)).toEqual({
        sessionLibrary: null,
      });
      expect(merge.split(null, {}, ctx)).toEqual({});
      expect(() => merge.split({ suggest: 'yes' }, {}, ctx)).toThrow(
        /on or off/,
      );
    });

    it('turns a stored value back into a lever value (Undo, Restore)', () => {
      expect(merge.asLever('sessionLibrary', LIBRARY)).toEqual({
        ...LIBRARY,
        suggest: false,
      });
      expect(merge.asLever('session', LIBRARY)).toBeNull();
    });
  });

  describe('through the registry', () => {
    it('saves a library, each script checked by the guided session’s rules', async () => {
      const t = setup();
      await t.service.write(
        'bot',
        'sessionLibrary',
        {
          sessions: [
            ...LIBRARY.sessions,
            { title: 'Worrying less', script: worry },
          ],
          suggest: true,
        },
        person,
      );
      expect(t.chatbot.settings.sessionLibrary).toEqual({
        sessions: [
          { title: 'Feeling hopeful' },
          { title: 'Sleeping better', script: sleep },
          { title: 'Worrying less', script: worry },
        ],
        suggest: true,
      });
      expect(t.events[0]).toMatchObject({ field: 'sessionLibrary' });
      expect(t.events[0].summary).toMatch(
        /^Session library: added 3 sessions, suggestions turned on/,
      );
    });

    it('refuses a long name, a repeated key and a script with problems', async () => {
      const t = setup();
      for (const sessions of [
        [{ title: 'A name far too long for a list row', script: sleep }],
        [
          { title: 'Sleep', script: sleep },
          { title: 'Sleep again', script: sleep },
        ],
        [{ title: 'Short', script: { ...sleep, steps: [] } }],
      ]) {
        await expect(
          t.service.write('bot', 'sessionLibrary', { sessions }, person),
        ).rejects.toMatchObject(refusedFor('invalid_value'));
      }
      expect(t.settings.updateChatbotSettings).not.toHaveBeenCalled();
    });

    it('waits for Apply on a live good bot', async () => {
      const t = setup({ live: true });
      await t.service.write('bot', 'sessionLibrary', LIBRARY, person);
      expect(t.chatbot.settings.sessionLibrary).toBeUndefined();
      expect(t.events[0]).toMatchObject({
        field: 'sessionLibrary',
        state: ChangeState.WAITING,
      });
    });

    it('parses a value as the settings save stores it', () => {
      const field = configField('sessionLibrary')!;
      expect(parseValue(field, null)).toBeNull();
      expect(parseValue(field, LIBRARY.sessions)).toEqual(LIBRARY);
      expect(() =>
        parseValue(field, [{ title: 'Menu', script: sleep }]),
      ).toThrow(/menu’s own words/);
    });
  });

  describe('in the History', () => {
    const say = (before: unknown, after: unknown) =>
      headlineOf({
        area: ChangeArea.SETTING,
        field: 'sessionLibrary',
        before,
        after,
      }).text;

    it('says what changed: added, removed, renamed, reordered, edited, suggestions', () => {
      expect(say(null, LIBRARY)).toBe('Session library: added 2 sessions');
      expect(
        say(LIBRARY, {
          sessions: [
            ...LIBRARY.sessions,
            { title: 'Worrying less', script: worry },
          ],
        }),
      ).toBe('Session library: added “Worrying less”');
      expect(
        say(LIBRARY, { sessions: [LIBRARY.sessions[0]], suggest: true }),
      ).toBe(
        'Session library: removed “Sleeping better”, suggestions turned on',
      );
      expect(
        say(LIBRARY, {
          sessions: [{ title: 'Hope' }, LIBRARY.sessions[1]],
        }),
      ).toBe('Session library: renamed “Feeling hopeful” → “Hope”');
      expect(
        say(LIBRARY, { sessions: [LIBRARY.sessions[1], LIBRARY.sessions[0]] }),
      ).toBe('Session library: reordered');
      expect(
        say(LIBRARY, {
          sessions: [
            LIBRARY.sessions[0],
            {
              title: 'Sleeping better',
              script: { ...sleep, takeaway: 'Rest is a skill.' },
            },
          ],
        }),
      ).toBe('Session library: edited “Sleeping better”');
      expect(say(LIBRARY, null)).toBe(
        'Session library cleared (back to its one guided session)',
      );
    });
  });
});
