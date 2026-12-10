import { ASSISTANT_CHANGE } from '../../../assistant-copilot/type/change-event.type';
import { RunModeStaffService } from '../run-mode-staff.service';

describe('RunModeStaffService (Good Bots phase 5)', () => {
  const setup = (settings: Record<string, unknown> | null = {}) => {
    const query = jest.fn(async (sql: string) =>
      sql.startsWith('SELECT') ? [{ settings }] : [],
    );
    const emitter = { emit: jest.fn() };
    const service = new RunModeStaffService(
      { query } as never,
      emitter as never,
    );
    return { service, query, emitter };
  };

  it('forces a safer mode at once, and the History says why', async () => {
    const { service, query, emitter } = setup({ runMode: 'normal' });
    const view = await service.force(
      'bot',
      'safety_only',
      ' A harmful reply was reported ',
      7,
    );
    expect(view).toMatchObject({
      mode: 'safety_only',
      own: 'normal',
      forced: {
        mode: 'safety_only',
        reason: 'A harmful reply was reported',
        by: 7,
      },
    });
    expect(query.mock.calls[1][0]).toMatch(/jsonb_set/);
    expect(emitter.emit).toHaveBeenCalledWith(
      ASSISTANT_CHANGE,
      expect.objectContaining({
        field: 'run_mode_forced',
        summary:
          'Ally set this good bot to safety only: A harmful reply was reported',
      }),
    );
  });

  it('lifts a forced mode', async () => {
    const { service, query, emitter } = setup({
      runModeForced: { mode: 'scripted_only', reason: 'r', by: 1, at: 'now' },
    });
    const view = await service.force('bot', null, 'Fixed and checked', 7);
    expect(view).toMatchObject({ mode: 'normal', forced: null });
    expect(query.mock.calls[1][0]).toMatch(/- 'runModeForced'/);
    expect(emitter.emit.mock.calls[0][1].summary).toBe(
      'Ally lifted the scripted only mode it had set: Fixed and checked',
    );
  });

  it('404s an unknown bot', async () => {
    const query = jest.fn(async () => []);
    const service = new RunModeStaffService({ query } as never);
    await expect(service.view('nope')).rejects.toMatchObject({
      response: { errorCode: 'chatbot_not_found' },
    });
  });
});
