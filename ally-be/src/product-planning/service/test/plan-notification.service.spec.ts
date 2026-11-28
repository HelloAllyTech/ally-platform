import { PlanNotificationKind } from '../../enum/product-planning.enum';
import { PlanNotificationService } from '../plan-notification.service';

/** US-40: one notice store. Plan notices go to the Roadmap inbox only, never plan_notifications. */
describe('PlanNotificationService', () => {
  const build = () => {
    const repository = {
      findOne: jest.fn(),
      update: jest.fn(),
      save: jest.fn(),
      create: jest.fn((row) => row),
    };
    const inbox = { fromPlanNotification: jest.fn().mockResolvedValue([]) };
    const service = new PlanNotificationService(
      repository as never,
      inbox as never,
    );
    return { service, repository, inbox };
  };

  it('delivers to the Roadmap inbox and no longer writes plan_notifications', async () => {
    const { service, repository, inbox } = build();
    await service.notify(4, 's1', PlanNotificationKind.TAKEN_ON, 'Taken on.');
    expect(inbox.fromPlanNotification).toHaveBeenCalledWith(
      4,
      's1',
      PlanNotificationKind.TAKEN_ON,
      'Taken on.',
    );
    expect(repository.save).not.toHaveBeenCalled();
    expect(repository.update).not.toHaveBeenCalled();
  });

  it('tells nobody when there is no recipient', async () => {
    const { service, inbox } = build();
    await service.notify(null, 's1', PlanNotificationKind.NUDGE, 'x');
    expect(inbox.fromPlanNotification).not.toHaveBeenCalled();
  });

  it('sends nothing when the action sends its own Roadmap notice (inbox: false)', async () => {
    const { service, inbox } = build();
    await service.notify(4, 's1', PlanNotificationKind.LAUNCHED, 'x', {
      inbox: false,
    });
    expect(inbox.fromPlanNotification).not.toHaveBeenCalled();
  });

  it('works without the inbox (fixtures)', async () => {
    const service = new PlanNotificationService({} as never);
    await expect(
      service.notify(4, 's1', PlanNotificationKind.NUDGE, 'x'),
    ).resolves.toBeUndefined();
  });
});
