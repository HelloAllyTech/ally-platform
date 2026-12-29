import 'reflect-metadata';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  ValidationPipe,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { StartBugDto, UpdateModeDto } from '../dto/board.dto';
import {
  BOARD_ROWS_SQL,
  BugHunterBoardService,
  TAB_STATUSES,
  V1_STATUS_TAB,
} from '../service/bug-hunter-board.service';
import { BughunterDbService } from '../service/bughunter-db.service';

/** `bughunter.bugs` and `bughunter.settings` in memory, answering the SQL by shape. */
class FakeBoardDb {
  bugs: any[] = [];
  actions: any[] = [];
  /** The old Bug Hunter's `public.bug_findings`, top-level rows only. */
  findings: any[] = [];
  events: any[] = [];
  settings = { mode: 'off', daily_run_limit: 10, updated_by: null };
  schemaPresent = true;
  failInsert = false;

  query = async (sql: string, params: any[] = []) => {
    const s = sql.replace(/\s+/g, ' ').trim();
    if (s.startsWith("SELECT to_regclass('bughunter.bugs')")) {
      return [{ present: this.schemaPresent }];
    }
    if (s.startsWith('SELECT mode, daily_run_limit')) {
      const started = this.bugs.filter((b) => b.started_at).length;
      return [{ ...this.settings, updated_at: null, started_today: started }];
    }
    if (s.startsWith('UPDATE bughunter.settings SET mode')) {
      this.settings.mode = params[0];
      this.settings.updated_by = params[1];
      return [];
    }
    if (s.startsWith('SELECT *, count(*) OVER ()')) {
      const rows = this.board().filter((r) => r.tab === params[0]);
      return rows
        .slice(params[2], params[2] + params[1])
        .map((r) => ({ ...r, total: rows.length }));
    }
    if (s.startsWith('SELECT tab, count(*)')) {
      const counts = new Map<string, number>();
      this.board().forEach((r) =>
        counts.set(r.tab, (counts.get(r.tab) ?? 0) + 1),
      );
      return [...counts].map(([tab, n]) => ({ tab, n }));
    }
    if (s.startsWith('SELECT id, status, app FROM bughunter.bugs')) {
      return this.bugs.filter((b) => b.id === params[0]);
    }
    if (s.startsWith("UPDATE bughunter.bugs SET status = 'queued'")) {
      const b = this.bugs.find(
        (x) => x.id === params[0] && params[3].includes(x.status),
      );
      if (!b) return [[], 0];
      Object.assign(b, {
        status: 'queued',
        app: params[1],
        queued_by: params[2],
      });
      return [[{ id: b.id }], 1];
    }
    if (
      s.startsWith(
        'SELECT id, source, repo, title, description, status, severity',
      )
    ) {
      return this.findings
        .filter((f) => f.id === params[0] && !f.parent_finding_id)
        .map((f) => ({
          ...f,
          dispatched_at: null,
          decided_at: null,
          released_at: null,
        }));
    }
    if (s.startsWith('SELECT stage, summary')) {
      return this.events.filter((e) => e.finding_id === params[0]);
    }
    if (s.startsWith('SELECT b.id, b.status, b.app, b.title, b.report_id')) {
      return this.bugs
        .filter((b) => b.id === params[0])
        .map((b) => ({
          ...b,
          report_status: b.report_status ?? null,
          patch_diff: b.patch_diff ?? null,
        }));
    }
    if (
      s.startsWith(
        "UPDATE bughunter.bugs SET status = 'done', dismissed_reason",
      )
    ) {
      Object.assign(
        this.bugs.find((b) => b.id === params[0]),
        {
          status: 'done',
          dismissed_reason: params[1],
          reason: params[2],
        },
      );
      return [];
    }
    if (s.startsWith("UPDATE bughunter.bugs SET status = 'merged'")) {
      Object.assign(
        this.bugs.find((b) => b.id === params[0]),
        {
          status: 'merged',
          merged_by: params[1],
        },
      );
      return [];
    }
    if (s.startsWith("UPDATE bughunter.bugs SET status = 'released'")) {
      Object.assign(
        this.bugs.find((b) => b.id === params[0]),
        {
          status: 'released',
          released_by: params[1],
          release_tag: params[2],
        },
      );
      return [];
    }
    if (s.startsWith('INSERT INTO bughunter.actions')) {
      if (!this.actions.some((a) => a.bug_id === params[0])) {
        this.actions.push({
          bug_id: params[0],
          kind: 'open_pr',
          by: params[1],
        });
      }
      return [];
    }
    if (s.startsWith('INSERT INTO bughunter.bugs')) {
      if (this.failInsert) throw new Error('connection reset');
      if (this.bugs.some((b) => b.signal_key === params[0])) return [];
      this.bugs.push({
        id: this.bugs.length + 1,
        source: 'reported',
        signal_key: params[0],
        app: params[1],
        title: params[2],
        description: params[3],
        payload: JSON.parse(params[4]),
        status: 'backlog',
        created_at: new Date('2026-11-16T09:00:00Z'),
      });
      return [];
    }
    throw new Error(`unexpected SQL: ${s.slice(0, 80)}`);
  };

  /** What BOARD_ROWS_SQL returns: v2's queue, then v1's findings not also in v2. */
  board() {
    const tabOf = (status: string) =>
      (Object.entries(TAB_STATUSES).find(([, ss]) => ss.includes(status)) ?? [
        'backlog',
      ])[0];
    const v2 = this.bugs.map((b) => ({
      ...b,
      origin: 'v2',
      v1_finding_id: null,
      tab: tabOf(b.status),
    }));
    const v1 = this.findings
      .filter(
        (f) =>
          !f.reported_bug_id ||
          !this.bugs.some(
            (b) => b.signal_key === `reported:${f.reported_bug_id}`,
          ),
      )
      .map((f) => ({
        origin: 'v1',
        id: null,
        v1_finding_id: f.id,
        source: `v1:${f.source}`,
        app: f.repo,
        title: f.title,
        description: f.description,
        status: f.status,
        tab: V1_STATUS_TAB[f.status] ?? 'backlog',
        reason: null,
        severity: f.severity ?? null,
        pr_url: f.pr_url ?? null,
        report_id: null,
        run_id: null,
        attempts: 0,
        created_at: f.created_at,
        started_at: null,
        finished_at: null,
      }));
    return [...v2, ...v1];
  }
}

const finding = (
  id: string,
  status: string,
  extra: Record<string, unknown> = {},
) => ({
  id,
  source: 'reported_bug',
  repo: 'ally-be',
  title: `old bug ${id}`,
  description: 'from v1',
  status,
  reported_bug_id: null,
  created_at: new Date('2026-10-01T00:00:00Z'),
  ...extra,
});

const bug = (
  id: number,
  status: string,
  extra: Record<string, unknown> = {},
) => ({
  id,
  source: 'reported',
  signal_key: `reported:${id}`,
  app: 'ally-web',
  title: `bug ${id}`,
  description: 'the save button does nothing',
  status,
  reason: null,
  report_id: null,
  run_id: null,
  attempts: 0,
  created_at: new Date(`2026-11-16T0${id}:00:00Z`),
  started_at: null,
  finished_at: null,
  ...extra,
});

describe('BugHunterBoardService', () => {
  let fake: FakeBoardDb;
  let audit: { log: jest.Mock };
  let github: {
    approvePullRequest: jest.Mock;
    mergePullRequest: jest.Mock;
    getPullRequest: jest.Mock;
    deleteBranch: jest.Mock;
    countAuthoredCommits: jest.Mock;
  };
  let releases: { dispatch: jest.Mock };
  let verdicts: { recordVerdict: jest.Mock };
  let service: BugHunterBoardService;

  beforeEach(() => {
    fake = new FakeBoardDb();
    audit = { log: jest.fn() };
    github = {
      approvePullRequest: jest.fn(async () => ({
        approved: true,
        message: null,
      })),
      mergePullRequest: jest.fn(async () => ({ merged: true, message: null })),
      getPullRequest: jest.fn(async () => ({
        headRef: 'bughunter/ally-web/fix-it',
        headIsFork: false,
      })),
      deleteBranch: jest.fn(async () => ({
        outcome: 'deleted',
        message: null,
      })),
      countAuthoredCommits: jest.fn(async () => 1),
    };
    releases = { dispatch: jest.fn(async () => ({ tag: 'be-v1.300.1' })) };
    verdicts = { recordVerdict: jest.fn(async () => ({})) };
    const db = { get: async () => fake } as unknown as BughunterDbService;
    service = new BugHunterBoardService(
      db,
      audit as any,
      fake as unknown as DataSource,
      github as any,
      releases as any,
      verdicts as any,
    );
  });

  it('maps the five tabs onto the queue statuses', () => {
    expect(TAB_STATUSES).toEqual({
      needs_you: ['needs_you'],
      failed: ['failed'],
      in_progress: ['queued', 'running', 'pr_open'],
      backlog: ['backlog'],
      done: ['done', 'merged', 'released'],
    });
  });

  it('lists one tab and counts every tab', async () => {
    fake.bugs = [
      bug(1, 'backlog'),
      bug(2, 'queued'),
      bug(3, 'running'),
      bug(4, 'needs_you', { report_id: 9 }),
      bug(5, 'failed', { reason: 'sandbox died' }),
      bug(6, 'done'),
    ];
    const out = await service.list({ tab: 'in_progress' });
    expect(out.items.map((b) => b.id)).toEqual([2, 3]);
    expect(out.counts).toEqual({
      needs_you: 1,
      failed: 1,
      in_progress: 2,
      backlog: 1,
      done: 1,
    });
    const needs = await service.list({});
    expect(needs.tab).toBe('needs_you');
    expect(needs.items[0]).toMatchObject({ id: 4, reportId: 9 });
  });

  it("shows the old Bug Hunter's findings on the same tabs v1 puts them in", async () => {
    fake.bugs = [bug(1, 'needs_you')];
    fake.findings = [
      finding('a', 'pending_approval'),
      finding('b', 'pr_opened', { pr_url: 'https://example.test/pr/1' }),
      finding('c', 'merged'),
      finding('d', 'release_failed'),
      finding('e', 'blocked'),
    ];
    const out = await service.list({});
    expect(out.counts).toEqual({
      needs_you: 2,
      failed: 1,
      in_progress: 1,
      backlog: 1,
      done: 1,
    });
    expect(out.items.map((b) => b.origin)).toEqual(['v2', 'v1']);
    expect(out.items[1]).toMatchObject({
      origin: 'v1',
      id: null,
      v1FindingId: 'a',
      source: 'v1:reported_bug',
      status: 'pending_approval',
      tab: 'needs_you',
    });
    const inProgress = await service.list({ tab: 'in_progress' });
    expect(inProgress.items[0]).toMatchObject({
      prUrl: 'https://example.test/pr/1',
    });
  });

  it("counts a bug reported on both boards once, as v2's", async () => {
    fake.bugs = [bug(1, 'backlog', { signal_key: 'reported:opp-9' })];
    fake.findings = [
      finding('a', 'new', { reported_bug_id: 'opp-9' }),
      finding('b', 'new', { reported_bug_id: 'opp-10' }),
    ];
    const out = await service.list({ tab: 'backlog' });
    expect(out.items.map((b) => b.origin + (b.id ?? b.v1FindingId))).toEqual([
      'v21',
      'v1b',
    ]);
  });

  it("maps every v1 status to a tab, exactly as v1's board does", () => {
    expect(V1_STATUS_TAB).toEqual({
      pending_approval: 'needs_you',
      needs_input: 'needs_you',
      failed: 'failed',
      release_failed: 'failed',
      queued: 'in_progress',
      fixing: 'in_progress',
      coordinating: 'in_progress',
      releasing: 'in_progress',
      pr_opened: 'in_progress',
      new: 'backlog',
      approved: 'backlog',
      blocked: 'backlog',
      merged: 'done',
      released: 'done',
      dismissed: 'done',
      rejected: 'done',
      cancelled: 'done',
    });
    // Plan steps stay out; a reported bug v2 also has counts once.
    expect(BOARD_ROWS_SQL).toContain('f.parent_finding_id IS NULL');
    expect(BOARD_ROWS_SQL).toContain("'reported:' || f.reported_bug_id::text");
  });

  it('switches the mode with an audit entry of before and after', async () => {
    const out = await service.setMode('autonomous', 7);
    expect(out.mode).toBe('autonomous');
    expect(audit.log).toHaveBeenCalledWith({
      eventType: 'BUG_HUNTER_V2_MODE_CHANGED',
      userId: 7,
      details: { from: 'off', to: 'autonomous' },
    });
  });

  it('Start fix queues a backlog bug, and Retry a failed one, audited', async () => {
    fake.bugs = [bug(1, 'backlog'), bug(2, 'failed')];
    await expect(service.start(1, {}, 7)).resolves.toMatchObject({
      status: 'queued',
    });
    await service.start(2, {}, 7);
    expect(fake.bugs.map((b) => b.status)).toEqual(['queued', 'queued']);
    expect(audit.log).toHaveBeenCalledWith({
      eventType: 'BUG_HUNTER_V2_BUG_STARTED',
      userId: 7,
      details: { bugId: 2, from: 'failed', app: 'ally-web' },
    });
  });

  it('refuses to start what is running, done or unknown', async () => {
    fake.bugs = [bug(1, 'running'), bug(2, 'done'), bug(3, 'needs_you')];
    await expect(service.start(1, {}, 7)).rejects.toBeInstanceOf(
      ConflictException,
    );
    await expect(service.start(2, {}, 7)).rejects.toBeInstanceOf(
      ConflictException,
    );
    await expect(service.start(3, {}, 7)).rejects.toBeInstanceOf(
      ConflictException,
    );
    await expect(service.start(99, {}, 7)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('a reported bug without an app needs one picked before it starts', async () => {
    fake.bugs = [bug(1, 'backlog', { app: null })];
    await expect(service.start(1, {}, 7)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await service.start(1, { app: 'ally-be' }, 7);
    expect(fake.bugs[0]).toMatchObject({ status: 'queued', app: 'ally-be' });
  });

  describe("chunk 11: the old Bug Hunter's buttons", () => {
    const DIFF = '+++ w/ally-be/src/billing/x.ts\n';

    it('Dismiss closes a bug with the reason, and not-a-bug teaches a verdict', async () => {
      fake.bugs = [bug(1, 'needs_you', { report_id: 9, patch_diff: DIFF })];
      await service.dismiss(
        1,
        { reason: 'not_a_bug', note: 'expected rounding' },
        7,
      );
      expect(fake.bugs[0]).toMatchObject({
        status: 'done',
        dismissed_reason: 'not_a_bug',
        reason: 'dismissed: not a bug (expected rounding)',
      });
      expect(verdicts.recordVerdict).toHaveBeenCalledWith(
        9,
        { diagnosis: 'not_a_bug', fix: 'none', reason: 'expected rounding' },
        7,
      );
      expect(audit.log).toHaveBeenCalledWith(
        expect.objectContaining({ eventType: 'BUG_HUNTER_V2_BUG_DISMISSED' }),
      );
    });

    it("a duplicate or won't-fix dismissal records no verdict", async () => {
      fake.bugs = [bug(1, 'backlog'), bug(2, 'needs_you', { report_id: 3 })];
      await service.dismiss(1, { reason: 'duplicate' }, 7);
      await service.dismiss(2, { reason: 'wont_fix' }, 7);
      expect(verdicts.recordVerdict).not.toHaveBeenCalled();
      expect(fake.bugs.map((b) => b.status)).toEqual(['done', 'done']);
    });

    it('never dismisses a bug that is running or already closed', async () => {
      fake.bugs = [bug(1, 'running'), bug(2, 'merged')];
      await expect(
        service.dismiss(1, { reason: 'duplicate' }, 7),
      ).rejects.toBeInstanceOf(ConflictException);
      await expect(
        service.dismiss(2, { reason: 'duplicate' }, 7),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('bulk reports each bug on its own and needs a reason to dismiss', async () => {
      fake.bugs = [bug(1, 'backlog'), bug(2, 'running')];
      const out = await service.bulk('start', [1, 2, 1], undefined, 7);
      expect(out.done).toBe(1);
      expect(out.results.map((r) => [r.id, r.ok])).toEqual([
        [1, true],
        [2, false],
      ]);
      await expect(
        service.bulk('dismiss', [1], undefined, 7),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('Open PR queues one action for a suggested fix only', async () => {
      fake.bugs = [
        bug(1, 'needs_you', {
          report_status: 'suggested_fix',
          patch_diff: DIFF,
        }),
        bug(2, 'needs_you', { report_status: 'escalated' }),
        bug(3, 'pr_open', { pr_url: 'https://github.com/o/r/pull/1' }),
      ];
      await service.openPr(1, 7);
      await service.openPr(1, 7); // a second click is a no-op
      expect(fake.actions).toEqual([{ bug_id: 1, kind: 'open_pr', by: 7 }]);
      await expect(service.openPr(2, 7)).rejects.toBeInstanceOf(
        ConflictException,
      );
      await expect(service.openPr(3, 7)).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it('Merge squash-merges the PR, moves the bug to Done and records the verdict', async () => {
      fake.bugs = [bug(1, 'pr_open', { pr_number: 42, report_id: 9 })];
      await service.merge(1, 7);
      expect(github.mergePullRequest).toHaveBeenCalledWith(
        'ally-web',
        42,
        'fix(ally-web): bug 1',
      );
      expect(fake.bugs[0]).toMatchObject({ status: 'merged', merged_by: 7 });
      expect(verdicts.recordVerdict).toHaveBeenCalledWith(
        9,
        expect.objectContaining({ diagnosis: 'correct', fix: 'worked' }),
        7,
      );
    });

    it('Merge approves the PR before merging it (master needs a review)', async () => {
      fake.bugs = [bug(1, 'pr_open', { pr_number: 42 })];
      await service.merge(1, 7);
      expect(github.approvePullRequest).toHaveBeenCalledWith(
        'ally-web',
        42,
        expect.stringContaining('Bug Hunter portal'),
      );
      expect(
        github.approvePullRequest.mock.invocationCallOrder[0],
      ).toBeLessThan(github.mergePullRequest.mock.invocationCallOrder[0]);
    });

    it('a failed approval still tries the merge, and its reason is shown if the merge fails', async () => {
      fake.bugs = [
        bug(1, 'pr_open', { pr_number: 42 }),
        bug(2, 'pr_open', { pr_number: 43 }),
      ];
      github.approvePullRequest.mockResolvedValueOnce({
        approved: false,
        message: 'Resource not accessible by integration',
      });
      await service.merge(1, 7);
      expect(fake.bugs[0].status).toBe('merged');

      github.approvePullRequest.mockRejectedValueOnce(new Error('GitHub down'));
      github.mergePullRequest.mockResolvedValueOnce({
        merged: false,
        message: 'Repository rule violations found',
      });
      await expect(service.merge(2, 7)).rejects.toThrow(
        'Repository rule violations found (approving it also failed: GitHub down)',
      );
      expect(fake.bugs[1].status).toBe('pr_open');
    });

    it('Merge records "fix needed edits" when people added commits first', async () => {
      fake.bugs = [bug(1, 'pr_open', { pr_number: 42, report_id: 9 })];
      github.countAuthoredCommits.mockResolvedValueOnce(3);
      await service.merge(1, 7);
      expect(verdicts.recordVerdict).toHaveBeenCalledWith(
        9,
        expect.objectContaining({
          diagnosis: 'correct',
          fix: 'needed_edits',
          reason: expect.stringContaining('2 commit(s) were added'),
        }),
        7,
      );
    });

    it('Merge still records "fix worked" when GitHub cannot count the commits', async () => {
      fake.bugs = [bug(1, 'pr_open', { pr_number: 42, report_id: 9 })];
      github.countAuthoredCommits.mockRejectedValueOnce(new Error('down'));
      await service.merge(1, 7);
      expect(verdicts.recordVerdict).toHaveBeenCalledWith(
        9,
        expect.objectContaining({ fix: 'worked' }),
        7,
      );
    });

    it("Merge deletes Bug Hunter's branch once the PR has merged", async () => {
      fake.bugs = [bug(1, 'pr_open', { pr_number: 42 })];
      await service.merge(1, 7);
      expect(github.getPullRequest).toHaveBeenCalledWith('ally-web', 42);
      expect(github.deleteBranch).toHaveBeenCalledWith(
        'ally-web',
        'bughunter/ally-web/fix-it',
      );
      expect(audit.log).toHaveBeenCalledWith(
        expect.objectContaining({
          eventType: 'BUG_HUNTER_V2_PR_MERGED',
          details: expect.objectContaining({
            branch: { name: 'bughunter/ally-web/fix-it', outcome: 'deleted' },
          }),
        }),
      );
    });

    it("Merge keeps a branch that is not Bug Hunter's, or comes from a fork", async () => {
      fake.bugs = [
        bug(1, 'pr_open', { pr_number: 42 }),
        bug(2, 'pr_open', { pr_number: 43 }),
      ];
      github.getPullRequest.mockResolvedValueOnce({
        headRef: 'feat/someone-else',
        headIsFork: false,
      });
      await service.merge(1, 7);
      github.getPullRequest.mockResolvedValueOnce({
        headRef: 'bughunter/ally-web/x',
        headIsFork: true,
      });
      await service.merge(2, 7);
      expect(github.deleteBranch).not.toHaveBeenCalled();
    });

    it('a failed branch delete never fails the merge', async () => {
      github.deleteBranch.mockRejectedValueOnce(new Error('GitHub down'));
      fake.bugs = [bug(1, 'pr_open', { pr_number: 42 })];
      await expect(service.merge(1, 7)).resolves.toEqual({
        id: 1,
        status: 'merged',
      });
      expect(fake.bugs[0].status).toBe('merged');
    });

    it('a refused merge deletes nothing', async () => {
      github.mergePullRequest.mockResolvedValueOnce({
        merged: false,
        message: 'Pull Request is not mergeable',
      });
      fake.bugs = [bug(1, 'pr_open', { pr_number: 42 })];
      await expect(service.merge(1, 7)).rejects.toThrow('not mergeable');
      expect(github.deleteBranch).not.toHaveBeenCalled();
    });

    it("shows GitHub's refusal and leaves the bug as it was", async () => {
      github.mergePullRequest.mockResolvedValueOnce({
        merged: false,
        message: 'At least 1 approving review is required',
      });
      fake.bugs = [bug(1, 'pr_open', { pr_number: 42 })];
      await expect(service.merge(1, 7)).rejects.toThrow('approving review');
      expect(fake.bugs[0].status).toBe('pr_open');
      expect(verdicts.recordVerdict).not.toHaveBeenCalled();
    });

    it("Release dispatches the app's release workflow for a merged fix", async () => {
      fake.bugs = [
        bug(1, 'merged', {
          app: 'ally-be',
          patch_diff: '+++ w/ally-be/src/billing/x.ts\n',
        }),
        bug(2, 'pr_open'),
      ];
      const out = await service.release(1, 7);
      expect(releases.dispatch).toHaveBeenCalledWith(
        expect.objectContaining({ repo: expect.any(String) }),
        'master',
      );
      expect(out).toMatchObject({ status: 'released', tag: 'be-v1.300.1' });
      await expect(service.release(2, 7)).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it("won't guess which ally-web frontend to release", async () => {
      fake.bugs = [
        bug(1, 'merged', { patch_diff: '+++ w/ally-web/libs/x.ts\n' }),
      ];
      await expect(service.release(1, 7)).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(releases.dispatch).not.toHaveBeenCalled();
    });
  });

  describe('enqueueReported (the roadmap "file a bug" hook)', () => {
    it('queues a filed bug once, in the backlog, with a known app', async () => {
      const input = {
        opportunityId: 'opp-1',
        description: 'Save does nothing\nsteps: open settings, press save',
        repo: 'ally-web',
      };
      await service.enqueueReported(input);
      await service.enqueueReported(input);
      expect(fake.bugs).toHaveLength(1);
      expect(fake.bugs[0]).toMatchObject({
        signal_key: 'reported:opp-1',
        app: 'ally-web',
        title: 'Save does nothing',
        status: 'backlog',
      });
    });

    it('leaves the app empty when the classifier names no app of ours', async () => {
      await service.enqueueReported({
        opportunityId: 'opp-2',
        description: 'something is off',
        repo: 'infra',
      });
      expect(fake.bugs[0].app).toBeNull();
    });

    it('stores who reported it, and says the queue has it (US-12)', async () => {
      const queued = await service.enqueueReported({
        opportunityId: 'opp-5',
        description: 'Crash on save',
        repo: 'ally-web',
        reporterUserId: 42,
      });
      expect(queued).toBe(true);
      expect(fake.bugs[0].payload).toMatchObject({
        ref: 'opp-5',
        reporterUserId: 42,
      });
      // A retry of the same report is idempotent and still answers true.
      expect(
        await service.enqueueReported({
          opportunityId: 'opp-5',
          description: 'Crash on save',
          reporterUserId: 42,
        }),
      ).toBe(true);
      expect(fake.bugs).toHaveLength(1);
    });

    it('fails loudly, not silently: no schema or a failed insert answers false and never throws, so the report is retried', async () => {
      fake.schemaPresent = false;
      expect(
        await service.enqueueReported({
          opportunityId: 'opp-3',
          description: 'x',
        }),
      ).toBe(false);
      expect(fake.bugs).toHaveLength(0);
      fake.schemaPresent = true;
      fake.failInsert = true;
      await expect(
        service.enqueueReported({ opportunityId: 'opp-4', description: 'x' }),
      ).resolves.toBe(false);
    });
  });
});

describe('board body validation', () => {
  const pipe = new ValidationPipe({ whitelist: true, transform: true });

  it('accepts only the three modes', async () => {
    await expect(
      pipe.transform({ mode: 'ai' }, { type: 'body', metatype: UpdateModeDto }),
    ).rejects.toBeDefined();
    await expect(
      pipe.transform(
        { mode: 'manual' },
        { type: 'body', metatype: UpdateModeDto },
      ),
    ).resolves.toMatchObject({ mode: 'manual' });
  });

  it('accepts only our apps on Start fix', async () => {
    await expect(
      pipe.transform({ app: 'infra' }, { type: 'body', metatype: StartBugDto }),
    ).rejects.toBeDefined();
  });
});
