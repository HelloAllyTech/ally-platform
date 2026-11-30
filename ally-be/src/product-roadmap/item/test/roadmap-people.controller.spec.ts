import { RoadmapPeopleController } from '../roadmap-people.controller';

const user = { id: 5 } as any;

function build() {
  const roleAdmin = {
    list: jest.fn(async () => ({ users: [] })),
    get: jest.fn(async () => ({})),
    set: jest.fn(async () => ({})),
  };
  const preferences = {
    get: jest.fn(async () => ({ weeklyDigest: false })),
    set: jest.fn(async () => ({ weeklyDigest: true })),
  };
  const controller = new RoadmapPeopleController(
    roleAdmin as never,
    preferences as never,
  );
  return { controller, roleAdmin, preferences };
}

describe('RoadmapPeopleController', () => {
  it('passes the caller through', async () => {
    const { controller, roleAdmin, preferences } = build();
    await controller.setRole(2, { role: 'owner' }, user);
    await controller.setMyPreferences({ weeklyDigest: true }, user);
    expect(roleAdmin.set).toHaveBeenCalledWith(5, 2, 'owner');
    expect(preferences.set).toHaveBeenCalledWith(5, { weeklyDigest: true });
  });
});
