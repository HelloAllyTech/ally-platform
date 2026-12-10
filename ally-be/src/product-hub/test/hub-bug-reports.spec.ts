import * as fs from 'fs';
import * as path from 'path';
import { HubBugReports } from '../front-door/hub-bug-reports';
import { LlmHubClassifier } from '../front-door/hub-classifier';

/**
 * Chunk 10l: Home's "something's broken" is filed through the SAME bug-reports service the admin
 * sidebar's "Report a bug" posts to, and the classifier's wording lives in the Skills Store
 * prompt it already uses (`product_hub_composer_intent`), with code filling only the label list.
 */
describe('HubBugReports (chunk 10l)', () => {
  it('files through RoadmapOpportunityService.createBugReport with the words and the context', async () => {
    const createBugReport = jest.fn(async () => ({
      id: 'report-1',
      code: 'OPP-1004',
      stage: 'new',
      queued: false,
    }));
    const reports = new HubBugReports(
      { query: jest.fn() } as never,
      { createBugReport } as never,
    );
    const context = { screen: '/product-hub', os: 'macOS', device: 'Chrome' };
    expect(
      await reports.file({
        userId: 7,
        tenantId: 't-1',
        words: 'Export gives a 500',
        context,
      }),
    ).toEqual({ id: 'report-1', code: 'OPP-1004', queued: false });
    expect(createBugReport).toHaveBeenCalledWith(7, 't-1', {
      description: 'Export gives a 500',
      context,
    });
  });

  it('reads the Hub setting, off when the row has none', async () => {
    const query = jest
      .fn()
      .mockResolvedValueOnce([{ composerReportsBugs: true }])
      .mockResolvedValueOnce([]);
    const reports = new HubBugReports({ query } as never, {} as never);
    expect(await reports.on()).toBe(true);
    expect(await reports.on()).toBe(false);
    expect(query.mock.calls[0][0]).toContain('"composerReportsBugs"');
  });
});

describe('the classifier offers "broken" only when asked (chunk 10l)', () => {
  const template = fs.readFileSync(
    path.join(__dirname, '../../prompts/product_hub/composer_intent.txt'),
    'utf8',
  );
  const run = async (labels?: readonly string[], answer = 'broken') => {
    const complete = jest.fn(async () => ({
      text: JSON.stringify({ label: answer, confidence: 0.9 }),
      model: 'gpt-4o-mini',
    }));
    const classifier = new LlmHubClassifier(
      { getPromptByCode: async () => template } as never,
      { complete } as never,
    );
    const out = await classifier.classify(
      'composer_intent',
      'The export button gives a 500',
      labels ? { labels: labels as never } : undefined,
    );
    return { out, system: (complete.mock.calls[0] as any)[0].system as string };
  };

  it('off: the answer format lists the three labels, and "broken" reads as a question', async () => {
    const { out, system } = await run();
    expect(system).toContain(
      '{"label": "idea" | "question" | "request", "confidence"',
    );
    expect(out.label).toBe('question');
  });

  it('on: the answer format lists "broken", and it is read', async () => {
    const { out, system } = await run([
      'idea',
      'question',
      'request',
      'broken',
    ]);
    expect(system).toContain(
      '{"label": "idea" | "question" | "request" | "broken", "confidence"',
    );
    expect(out.label).toBe('broken');
  });
});
