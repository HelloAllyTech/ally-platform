import { CampaignDraftService } from '../campaign-draft.service';

describe('WA-C "Describe it"', () => {
  const approved = {
    id: 't1',
    name: 'event_update',
    language: 'en',
    category: 'MARKETING',
    status: 'approved',
    content: { body: 'Hi {{1}}, the drive is on {{2}}.' },
  };
  const make = (answer: unknown, creditsOk = true) => {
    const ds = {
      query: jest.fn(async (sql: string) => {
        if (sql.includes('FROM chatbots'))
          return [{ name: 'Bot', settings: {}, createdBy: 7 }];
        if (sql.includes('unnest(tags)'))
          return [{ tag: 'Volunteers' }, { tag: 'donors' }];
        if (sql.includes('FROM collections'))
          return [
            { key: 'drive', name: 'Saturday drive', statuses: ['registered'] },
          ];
        return [];
      }),
    };
    const campaigns = {
      create: jest.fn(async (_bot: string, input: unknown) => ({
        id: 'c1',
        status: 'draft',
        ...(input as object),
      })),
    };
    const templates = {
      list: jest.fn(async () => [
        approved,
        { ...approved, name: 'other', category: 'UTILITY' },
      ]),
    };
    const llm = {
      complete: jest.fn(async () => ({ text: JSON.stringify(answer) })),
    };
    const prompts = { getPromptByCode: jest.fn(async () => '{{description}}') };
    const credits = { creditsAvailable: jest.fn(async () => creditsOk) };
    const service = new CampaignDraftService(
      ds as never,
      campaigns as never,
      templates as never,
      llm as never,
      prompts as never,
      credits as never,
    );
    return { service, campaigns, llm };
  };

  it('drafts from an approved template and known tags and lists only, and sends nothing', async () => {
    const { service, campaigns } = make({
      name: 'Drive reminder',
      template: { name: 'event_update', language: 'en' },
      details: { '1': { source: 'person_name' }, '2': { text: '9 am' } },
      audience: {
        tags: ['volunteers', 'made-up'],
        listEntries: {
          collectionKey: 'drive',
          statuses: ['registered', 'invented'],
          startsOn: '2026-12-05',
        },
      },
    });
    const result = await service.describe(
      'bot',
      "Remind everyone registered for Saturday's drive that it starts at 9 am",
      3,
    );
    expect(campaigns.create).toHaveBeenCalledWith(
      'bot',
      expect.objectContaining({
        name: 'Drive reminder',
        template: { name: 'event_update', language: 'en', id: 't1' },
        variables: {
          '1': { source: 'person_name' },
          '2': { text: '9 am' },
        },
        audience: {
          tags: ['Volunteers'],
          listEntries: {
            collectionKey: 'drive',
            statuses: ['registered'],
            startsOn: '2026-12-05',
          },
        },
      }),
      3,
    );
    expect(result.campaign.status).toBe('draft');
    expect(result.suggestedBody).toBeNull();
  });

  it('drops a template that is not approved Marketing, keeping a suggested body', async () => {
    const { service, campaigns } = make({
      name: 'x',
      template: { name: 'other', language: 'en' },
      suggestedBody: 'Hi {{1}}, new camp dates.',
      audience: { listEntries: { collectionKey: 'nope' } },
    });
    const result = await service.describe('bot', 'Tell donors about the camp');
    expect(campaigns.create).toHaveBeenCalledWith(
      'bot',
      expect.objectContaining({ template: null, variables: {}, audience: {} }),
      undefined,
    );
    expect(result.suggestedBody).toBe('Hi {{1}}, new camp dates.');
  });

  it('needs credits', async () => {
    const { service, llm } = make({}, false);
    await expect(
      service.describe('bot', 'Tell everyone about Saturday'),
    ).rejects.toMatchObject({ response: { errorCode: 'credits_required' } });
    expect(llm.complete).not.toHaveBeenCalled();
  });
});
