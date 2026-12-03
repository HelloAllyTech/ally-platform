import { RoadmapPeopleController } from '../roadmap-people.controller';

const user = { id: 5 } as any;

function build() {
  const roleAdmin = {
    list: jest.fn(async () => ({ users: [] })),
    get: jest.fn(async () => ({})),
    set: jest.fn(async () => ({})),
  };
  const controller = new RoadmapPeopleController(roleAdmin as never);
  return { controller, roleAdmin };
}

describe('RoadmapPeopleController', () => {
  it('passes the caller through', async () => {
    const { controller, roleAdmin } = build();
    await controller.setRole(2, { role: 'owner' }, user);
    expect(roleAdmin.set).toHaveBeenCalledWith(5, 2, 'owner');
  });

  it('has no preferences endpoints: the weekly ideas email they held is gone', () => {
    const { controller } = build();
    expect(controller).not.toHaveProperty('myPreferences');
    expect(controller).not.toHaveProperty('setMyPreferences');
  });
});
