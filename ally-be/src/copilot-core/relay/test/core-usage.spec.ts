import { routerJob } from 'src/llm/router/router-table.constants';
import { coreUsageHeaders } from '../copilot-relay.service';

/** FX21 TA-19: every model call the Copilot core makes is metered with its job. */
describe('Copilot core metering (FX21 TA-19)', () => {
  const usage = { chatbotId: 'bot-1', creatorUserId: 7, runId: 'run-1' };

  it.each([
    '/api/v1/copilot/runs',
    '/api/v1/copilot/resume',
    '/api/v1/copilot/relanguage',
  ])('sends the builder attribution to %s', (path) => {
    const header = JSON.parse(coreUsageHeaders(path, usage)['X-Ally-Usage']);
    expect(header).toMatchObject({
      run_id: 'run-1',
      kind: 'change_by_chat',
      channel: 'owner',
      chatbot_id: 'bot-1',
      creator_user_id: 7,
    });
  });

  it.each([
    'copilot-graph-classify',
    'copilot-graph-plan',
    'copilot-graph-relanguage',
  ])('%s is in the call log and never routed', (id) => {
    expect(routerJob(id)).toMatchObject({ path: 'direct', judgeSample: 0 });
  });
});
