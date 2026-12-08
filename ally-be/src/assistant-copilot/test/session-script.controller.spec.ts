import { ConflictException, NotFoundException } from '@nestjs/common';
import { sampleScript } from '../../chatbot/sessions/test/session-fixtures';
import {
  ChangeActor,
  ChangeArea,
  ChangeOrigin,
} from '../enum/assistant-copilot.enum';
import { SessionScriptController } from '../session/session-script.controller';

const KEY = 'ASSISTANT_SESSIONS_ENABLED';
const before = process.env[KEY];
beforeEach(() => {
  process.env[KEY] = 'true';
});
afterAll(() => {
  if (before === undefined) delete process.env[KEY];
  else process.env[KEY] = before;
});

const consentItem = { item: 'session_consent', done: false, message: 'm' };

function build(
  stored: unknown = sampleScript(),
  items: { item: string; done: boolean; message: string }[] = [consentItem],
) {
  const registry = {
    read: jest.fn(async () => ({ value: stored, version: 'v1' })),
    write: jest.fn(async () => ({
      event: { id: 'e1' },
      version: 'v2',
      after: { signedOff: { by: 'Asha' } },
      staged: false,
    })),
  };
  const changes = {
    namesOf: jest.fn(async () => new Map([[7, 'Asha']])),
    record: jest.fn(async () => ({ id: 'e2' })),
  };
  const gate = {
    checklist: jest.fn(async () => ({ ok: false, items })),
  };
  const dataSource = { query: jest.fn(async () => []) };
  const controller = new SessionScriptController(
    registry as never,
    changes as never,
    gate as never,
    dataSource as never,
  );
  return { controller, registry, changes, gate, dataSource };
}
const user = { id: 7, username: 'asha@example.org', tenantId: 't' };

describe('SessionScriptController (SS1 S11)', () => {
  it('lists a draft script’s problems, and none for a good one', () => {
    const { controller } = build();
    expect(controller.check({ session: sampleScript() })).toEqual({
      problems: [],
    });
    const { problems } = controller.check({
      session: sampleScript({ title: '' }),
    });
    expect(problems.map((p) => p.path)).toContain('title');
  });

  it('is not there while guided sessions are off', async () => {
    process.env[KEY] = 'false';
    const { controller, registry } = build();
    expect(() => controller.check({ session: sampleScript() })).toThrow(
      NotFoundException,
    );
    await expect(controller.signOff('bot', {}, user)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    await expect(controller.confirmConsent('bot', user)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(registry.write).not.toHaveBeenCalled();
  });

  it('stamps the owner’s name and the time on the saved script, at the version they reviewed', async () => {
    const { controller, registry } = build();
    const result = await controller.signOff('bot', { version: 'v1' }, user);
    expect(result).toMatchObject({ eventId: 'e1', version: 'v2' });
    const [id, field, , options] = registry.write.mock.calls[0] as unknown as [
      string,
      string,
      unknown,
      Record<string, unknown>,
    ];
    expect([id, field]).toEqual(['bot', 'session']);
    expect(options).toMatchObject({
      actor: ChangeActor.PERSON,
      origin: ChangeOrigin.FORM,
      userId: 7,
      version: 'v1',
      signOff: { by: 'Asha' },
    });
    expect(Date.parse((options.signOff as { at: string }).at)).not.toBeNaN();
  });

  it('refuses when there is no saved session to sign off', async () => {
    const { controller, registry } = build(null);
    await expect(controller.signOff('bot', {}, user)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(registry.write).not.toHaveBeenCalled();
  });
});

describe('SessionScriptController: consent for people under 18 (SS1 S7)', () => {
  it('stores who confirmed and when, without touching other settings, and records it in the History', async () => {
    const { controller, dataSource, changes, gate } = build();
    await controller.confirmConsent('bot', user);
    const [sql, params] = dataSource.query.mock.calls[0] as unknown as [
      string,
      [string, string],
    ];
    expect(sql).toContain(
      "jsonb_set(COALESCE(settings, '{}'::jsonb), '{sessionConsent}'",
    );
    expect(params[0]).toBe('bot');
    const consent = JSON.parse(params[1]) as Record<string, unknown>;
    expect(consent).toMatchObject({ by: 'Asha', byUserId: 7 });
    expect(Date.parse(consent.at as string)).not.toBeNaN();
    expect(changes.record).toHaveBeenCalledWith(
      expect.objectContaining({
        chatbotId: 'bot',
        area: ChangeArea.ACTIVITY,
        actor: ChangeActor.PERSON,
        field: 'sessionConsent',
        userId: 7,
      }),
    );
    // The checklist before (to see the step is needed) and after (returned).
    expect(gate.checklist).toHaveBeenCalledTimes(2);
  });

  it('refuses when the checklist has no consent step (adults, or not a session)', async () => {
    const { controller, dataSource } = build(sampleScript(), [
      { item: 'audience_age', done: true, message: 'm' },
    ]);
    await expect(controller.confirmConsent('bot', user)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(dataSource.query).not.toHaveBeenCalled();
  });
});
