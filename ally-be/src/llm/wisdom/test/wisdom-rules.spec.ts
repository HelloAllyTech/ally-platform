import { ROUTER_TABLE } from '../../router/router-table.constants';
import {
  EVIDENCE_RULE,
  proposalFor,
  shownScore,
  wisdomJobs,
  type WisdomScore,
} from '../wisdom-rules';

const row = (over: Partial<WisdomScore>): WisdomScore => ({
  day: '2026-12-17',
  job: 'agent-answer',
  model: 'openai/gpt-5.4-mini',
  privacyLevel: null,
  language: null,
  source: 'bench',
  replies: 40,
  accounts: 0,
  quality: 0.8,
  costPerReplyMicros: 1000,
  latencyP50Ms: 900,
  latencyP95Ms: 2000,
  askedAgainRate: null,
  handedOverRate: null,
  thumbsUp: 0,
  thumbsDown: 0,
  ...over,
});

const JOB = wisdomJobs()[0];

describe('MESH5 wisdom rules', () => {
  it('never takes a crisis, safety or grader job', () => {
    const jobs = new Set(wisdomJobs());
    for (const j of ROUTER_TABLE) {
      if (j.crisis || j.safety) expect(jobs.has(j.id)).toBe(false);
    }
    for (const id of [
      'checkup-judge',
      'model-call-judge',
      'copilot-eval-judge',
    ])
      expect(jobs.has(id)).toBe(false);
    expect(jobs.size).toBeGreaterThan(0);
  });

  it('the evidence rule is 500 scored replies from 5 accounts', () => {
    expect(EVIDENCE_RULE).toEqual({ minReplies: 500, minAccounts: 5 });
  });

  it('below the rule a live score keeps its counts and loses every number', () => {
    const shown = shownScore(
      row({
        source: 'live',
        replies: 499,
        accounts: 9,
        quality: 0.9,
        thumbsUp: 3,
      }),
    );
    expect(shown).toMatchObject({
      enough: false,
      replies: 499,
      accounts: 9,
      quality: null,
      costPerReplyMicros: null,
      latencyP50Ms: null,
      thumbsUp: 0,
    });
    expect(
      shownScore(row({ source: 'live', replies: 500, accounts: 4 })).enough,
    ).toBe(false);
    expect(
      shownScore(row({ source: 'live', replies: 500, accounts: 5 })).quality,
    ).toBe(0.8);
    expect(shownScore(row({ source: 'bench', replies: 3 })).quality).toBe(0.8);
  });

  it('proposes a cheaper model of the same quality, with its evidence and the expected change', () => {
    const now = row({
      job: JOB,
      id: 'a',
      model: 'm/now',
      quality: 0.8,
      costPerReplyMicros: 1000,
    });
    const cheap = row({
      job: JOB,
      id: 'b',
      model: 'm/cheap',
      quality: 0.79,
      costPerReplyMicros: 600,
    });
    expect(proposalFor(JOB, 'm/now', [now, cheap])).toEqual({
      job: JOB,
      fromModel: 'm/now',
      toModel: 'm/cheap',
      evidence: [
        { id: 'a', day: '2026-12-17', source: 'bench', model: 'm/now' },
        { id: 'b', day: '2026-12-17', source: 'bench', model: 'm/cheap' },
      ],
      expected: { quality: -0.01, costPerReplyMicros: -400, latencyP50Ms: 0 },
      why: 'cheaper',
    });
  });

  it('a public benchmark alone is never enough', () => {
    const now = row({ job: JOB, model: 'm/now', source: 'public' });
    const better = row({
      job: JOB,
      model: 'm/new',
      source: 'public',
      quality: 0.99,
    });
    expect(proposalFor(JOB, 'm/now', [now, better])).toBeNull();
  });

  it('live use below the rule is not evidence', () => {
    const now = row({
      job: JOB,
      model: 'm/now',
      source: 'live',
      replies: 600,
      accounts: 6,
    });
    const better = row({
      job: JOB,
      model: 'm/new',
      source: 'live',
      quality: 0.99,
      replies: 100,
      accounts: 2,
    });
    expect(proposalFor(JOB, 'm/now', [now, better])).toBeNull();
  });

  it('nothing for a safety job, whatever the scores', () => {
    const safetyJob = ROUTER_TABLE.find((j) => j.safety)!.id;
    const now = row({ job: safetyJob, model: 'm/now' });
    const better = row({
      job: safetyJob,
      model: 'm/new',
      quality: 0.99,
      costPerReplyMicros: 1,
    });
    expect(proposalFor(safetyJob, 'm/now', [now, better])).toBeNull();
  });

  it('nothing when the candidate is not clearly better or cheaper', () => {
    const now = row({ job: JOB, model: 'm/now' });
    const close = row({
      job: JOB,
      model: 'm/close',
      quality: 0.81,
      costPerReplyMicros: 950,
    });
    expect(proposalFor(JOB, 'm/now', [now, close])).toBeNull();
  });
});
