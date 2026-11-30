import { RoadmapItemBuildController } from '../roadmap-item-build.controller';

const user = { id: 5 } as any;

function build() {
  const service = {
    brief: jest.fn(async () => ({ markdown: '#' })),
    recordExternalBuild: jest.fn(async () => ({ code: 'OPP-0388' })),
  };
  return {
    controller: new RoadmapItemBuildController(service as never),
    service,
  };
}

describe('RoadmapItemBuildController', () => {
  it('passes the caller through', async () => {
    const { controller, service } = build();
    await controller.brief('OPP-0388', user);
    await controller.externalBuild('OPP-0388', { tool: 'claude_code' }, user);
    expect(service.brief).toHaveBeenCalledWith(5, 'OPP-0388');
    expect(service.recordExternalBuild).toHaveBeenCalledWith(5, 'OPP-0388');
  });
});
