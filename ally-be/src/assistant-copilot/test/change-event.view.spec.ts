import { toView, badgeOf } from '../service/change-event.service';
import {
  ChangeActor,
  ChangeArea,
  ChangeOrigin,
  ChangeState,
} from '../enum/assistant-copilot.enum';
import { AssistantChangeEvent } from '../entity/assistant-change-event.entity';

const event = (over: Partial<AssistantChangeEvent>): AssistantChangeEvent =>
  ({
    id: 'e1',
    chatbotId: 'c1',
    at: new Date('2026-11-03T10:00:00Z'),
    area: ChangeArea.SETTING,
    origin: ChangeOrigin.FORM,
    actor: ChangeActor.PERSON,
    userId: 7,
    field: 'tone',
    label: 'Tone',
    before: 'warm',
    after: 'formal',
    summary: 'Tone updated',
    state: ChangeState.LIVE,
    ...over,
  }) as AssistantChangeEvent;

describe('History rows', () => {
  it('offers Undo on the newest change to a field and Restore on older ones', () => {
    const newest = new Map([['tone', 'e2']]);
    const names = new Map([[7, 'Asha']]);
    expect(toView(event({ id: 'e2' }), names, newest).action).toBe('undo');
    expect(toView(event({ id: 'e1' }), names, newest).action).toBe('restore');
    expect(toView(event({ id: 'e2' }), names, newest).who).toBe('Asha');
  });

  it('never offers Undo on an undo itself or on knowledge', () => {
    const newest = new Map([['tone', 'e1']]);
    expect(toView(event({ undoes: 'e0' }), new Map(), newest).action).toBe(
      'restore',
    );
    expect(
      toView(
        event({ area: ChangeArea.KNOWLEDGE, field: null }),
        new Map(),
        newest,
      ).action,
    ).toBeNull();
  });

  it('labels knowledge "Live now" and staged settings "Waiting"', () => {
    expect(
      badgeOf({ area: ChangeArea.KNOWLEDGE, state: ChangeState.LIVE }),
    ).toBe('live_now');
    expect(
      badgeOf({ area: ChangeArea.SETTING, state: ChangeState.WAITING }),
    ).toBe('waiting');
    expect(
      badgeOf({ area: ChangeArea.SETTING, state: ChangeState.LIVE }),
    ).toBeNull();
  });
});
