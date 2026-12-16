import {
  endUserNames,
  HubPrivacyFence,
  scrubNames,
} from '../privacy/hub-privacy-fence';

/**
 * The Hub's data fence (12-16): no end user's personal data reaches a model. The cases are
 * invented, shaped like what prod held (an end user's work email in a Roadmap idea, a team
 * member's test account, a roleplay character's name).
 */
const ROWS = [
  // End users (a customer's domain, webmail).
  { name: 'Meera Kulkarni', email: 'meera.k@customer-org.org' },
  { name: 'Rahul Dev Sharma', email: 'rahul.sharma@gmail.com' },
  // A team member, with a second account outside the team domain: still the team's.
  { name: 'Gauri Lokhande', email: 'gauri.lokhande@helloally.ai' },
  { name: 'Gauri Lokhande', email: 'gauri.test@gmail.com' },
  // Too short or one word: never a name to match.
  { name: 'Ira', email: 'ira@customer-org.org' },
  { name: 'Al Bo', email: 'albo@customer-org.org' },
  { name: null, email: 'nobody@customer-org.org' },
];

function fence(rows = ROWS) {
  const db = { query: jest.fn(async () => rows) };
  return { f: new HubPrivacyFence(db as never), db };
}

describe('Hub privacy fence (12-16)', () => {
  it("lists end users' full names, never a team member's, a first name or a short one", () => {
    expect([...endUserNames(ROWS)].sort()).toEqual([
      'meera kulkarni',
      'rahul dev sharma',
    ]);
  });

  it("replaces an end user's name and email, keeps the team's name and the product words", async () => {
    const { f } = fence();
    await f.ready();
    const idea =
      'No new votes are available to Meera Kulkarni (user: meera.k@customer-org.org). ' +
      'Gauri Lokhande saw it too. Call +91 98765 43210.';
    expect(f.scrub(idea)).toBe(
      'No new votes are available to [person] (user: [email]). ' +
        'Gauri Lokhande saw it too. Call [phone].',
    );
  });

  it('matches names whatever the case or spacing, and three-word names, but not across punctuation', () => {
    const names = endUserNames(ROWS);
    expect(scrubNames('ask MEERA  KULKARNI today', names)).toBe(
      'ask [person] today',
    );
    expect(scrubNames('from Rahul Dev Sharma.', names)).toBe('from [person].');
    expect(scrubNames('Meera, Kulkarni and Ira', names)).toBe(
      'Meera, Kulkarni and Ira',
    );
    expect(scrubNames('Meera asked', names)).toBe('Meera asked');
  });

  it("keeps a roleplay character's name nobody has as an account, ids and ordinary numbers", async () => {
    const { f } = fence();
    await f.ready();
    const text =
      'The Priya Sharma character drifts. Run 4a70f249-dbea-4356-ac7c-a47b814cfb30, ' +
      '12% of 4,500 sessions, v1.382.0.';
    expect(f.scrub(text)).toBe(text);
    // The shared fence's rule: a run of 10+ digits reads as a phone number, ids or not.
    expect(f.scrub('migration 1995960000000')).toBe('migration [phone]');
  });

  it('scrubs every string of a request body but never its token, gateway address, prompts or tools', async () => {
    const { f } = fence();
    const body = {
      runToken: 'eyJ.1234567890123.meera.k@customer-org.org',
      gatewayUrl: 'http://be/api/v1/internal/agent-gateway',
      role: { system: 'Write to Meera Kulkarni' },
      tools: [{ name: 'x', description: 'Rahul Dev Sharma' }],
      notes: [
        {
          id: 'n1',
          authorName: 'Gauri Lokhande',
          body: 'Meera Kulkarni asked',
          createdAt: new Date('2026-12-16T00:00:00Z'),
        },
      ],
      maxDrafts: 5,
    };
    const out = await f.scrubBody(body);
    expect(out).toEqual({
      ...body,
      notes: [
        {
          id: 'n1',
          authorName: 'Gauri Lokhande',
          body: '[person] asked',
          createdAt: '2026-12-16T00:00:00.000Z',
        },
      ],
    });
    expect(body.notes[0].body).toBe('Meera Kulkarni asked'); // a copy: stored text unchanged
  });

  it('reads the names once per 10 minutes, and a failed read still scrubs emails and phones', async () => {
    const { f, db } = fence();
    await f.ready();
    await f.ready();
    expect(db.query).toHaveBeenCalledTimes(1);
    const broken = new HubPrivacyFence({
      query: jest.fn(async () => {
        throw new Error('db down');
      }),
    } as never);
    await broken.ready();
    expect(broken.scrub('Meera Kulkarni, meera.k@customer-org.org')).toBe(
      'Meera Kulkarni, [email]',
    );
  });

  it('stays fast: 100,000 names over a large run's request (200 KB)', async () => {
    const rows = Array.from({ length: 100_000 }, (_, i) => ({
      name: `Learner${i} Surname${i}`,
      email: `l${i}@customer-org.org`,
    }));
    const { f } = fence([...rows, ...ROWS]);
    await f.ready();
    const note =
      'Counsellors lose practice work when the network drops; Meera Kulkarni says the offline mode should save drafts. ';
    const text = note.repeat(Math.ceil(200_000 / note.length));
    const started = Date.now();
    const out = f.scrub(text);
    const ms = Date.now() - started;
    expect(out).not.toContain('Meera Kulkarni');
    // ~0.15 s on a laptop; CI's shared runners are up to 10x slower. A quadratic slip would
    // take minutes here.
    expect(ms).toBeLessThan(5000);
  });
});

describe('the Hub clients post only fenced bodies (12-16)', () => {
  const axios = require('axios');
  const config = { ai: { apiUrl: 'http://ai', outboundApiKey: 'k' } };
  let posted: unknown[] = [];
  beforeEach(() => {
    posted = [];
    jest
      .spyOn(axios, 'post')
      .mockImplementation(async (_url: unknown, body: unknown) => {
        posted.push(body);
        return {
          data: { status: 'finished', steps: [], estimated_cost_usd: 0 },
        };
      });
  });
  afterEach(() => jest.restoreAllMocks());

  it('the Hub agent run, the Home agent and the interview', async () => {
    const { GeneratorAiClient } = require('../generator/generator-ai.client');
    const { HubAgentAiClient } = require('../front-door/hub-agent-ai.client');
    const { InterviewAiClient } = require('../interview/interview-ai.client');
    const { f } = fence();
    const leak = 'Meera Kulkarni (meera.k@customer-org.org)';
    await new GeneratorAiClient(config, f).start({
      runToken: 't',
      notes: [{ body: leak }],
    });
    await new HubAgentAiClient(config, f).run({ token: 't', words: leak });
    await new InterviewAiClient(config, f).run({ token: 't', words: leak });
    expect(posted).toHaveLength(3);
    for (const body of posted) {
      const sent = JSON.stringify(body);
      expect(sent).not.toContain('Meera Kulkarni');
      expect(sent).not.toContain('meera.k@');
      expect(sent).toContain('[person] ([email])');
    }
  });
});
