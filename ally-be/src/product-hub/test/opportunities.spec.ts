import type { JobHolder } from '../roles/hub-roles.rules';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { PieceStateService } from '../pieces/piece-state.service';
import { ProductHubSettingsService } from '../service/product-hub-settings.service';
import {
  caseParagraph,
  documentFileName,
  documentMarkdown,
  evidenceNumbers,
  feedStatus,
  mayChooseLeader,
  opportunityMove,
  opportunityReady,
  shaping,
  type CaseEvidence,
} from '../opportunities/opportunities.rules';
import type {
  AnswerRow,
  CommentRow,
  LeaderSettings,
  LifecycleColumns,
  OpportunityEventRow,
  OpportunityStorePort,
} from '../opportunities/opportunities.store';
import { OpportunitiesService } from '../opportunities/opportunities.service';
import type {
  OldItemView,
  OldRoadmapLinkPort,
} from '../opportunities/old-roadmap-link';
import {
  bornStage,
  stageSince,
  hubStageOf,
  needsLeader,
} from '../opportunities/opportunity-stage.rules';
import { OpportunityLifecycleService } from '../opportunities/opportunity-lifecycle.service';
import {
  OpportunityBuilderService,
  proposeRepos,
} from '../opportunities/opportunity-builder.service';
import type {
  HubBuildState,
  HubBuilderPort,
} from '../opportunities/opportunity-builder.port';
import { rowIdeaStage } from '../opportunities/old-roadmap-link';
import {
  deciderFrom,
  OpportunityGenerator,
} from '../opportunities/opportunity-generator';
import type { NewNotification } from '../needs-you/needs-you.store';
import {
  crit,
  FakeJudge,
  IDEA,
  ME,
  MemoryOpportunityTx,
  MemoryStore,
  OTHER,
  PO,
  World,
  testJobs,
} from './piece-world';
import { INTERVIEW_AGENTS } from '../interview/interview.constants';
import { InterviewService } from '../interview/interview.service';
import type { StrategyLinkPort } from '../interview/strategy-link.service';
import { FakeAi, MemoryInterviewStore } from './interview-world';

const OUTSIDER = 11;
const GOAL = '00000000-0000-4000-8000-000000000a10';
const settingsService = () =>
  Object.assign(new ProductHubSettingsService(null as never, null as never), {
    peopleOptions: async () =>
      [ME, OTHER, PO, OUTSIDER].map((userId) => ({
        userId,
        name: `P${userId}`,
      })),
  });

const PO_ROLE: JobHolder = { kind: 'role', roleId: 'r-po' };
const defaultLeaderSettings = (
  over: Record<string, JobHolder[]> = {},
): LeaderSettings => ({ jobs: testJobs(over), productOwnerUserId: PO });

/** chunk 08's reads over the in-memory World (the same rows OpportunityStore reads). */
class MemoryOpportunityStore implements OpportunityStorePort {
  /** Hub-fixes 12-10: the latest PRD Summary per idea. */
  summaries = new Map<string, string>();
  async prdSummary(ideaId: string) {
    return this.summaries.get(ideaId) ?? null;
  }
  leader = defaultLeaderSettings();
  answerRows: AnswerRow[] = [];
  events: OpportunityStorePort['events'] = async (id) =>
    this.w.oppEvents
      .filter((e) => e.opportunityId === id)
      .slice()
      .reverse()
      .map(
        (e): OpportunityEventRow => ({
          ...e,
          actorName: e.actorUserId ? `P${e.actorUserId}` : null,
          createdAt: new Date(),
        }),
      );
  /** Codes the old Roadmap import landed as Opportunities (the SQL: code = idea's old code). */
  importedCodes = new Set<string>();
  /** Chunk 10d: a Hub-born Opportunity's lifecycle columns, by its id. */
  life = new Map<string, LifecycleColumns>();
  commentRows: (CommentRow & { opportunityId: string })[] = [];
  goalRows = [{ id: GOAL, name: 'Engagement & Usability' }];
  constructor(private readonly w: World) {}
  /** 12-15: a New Opportunity's own words, by idea. */
  wordsBy = new Map<string, string>();
  async createManual(input: {
    ownerUserId: number;
    title: string;
    words: string;
    leaderUserId: number | null;
  }) {
    const ideaId = this.w.id('idea');
    this.w.ideas.set(ideaId, {
      ...[...this.w.ideas.values()][0],
      id: ideaId,
      ownerUserId: input.ownerUserId,
      state: 'opportunity',
    });
    this.w.titles.set(ideaId, input.title);
    this.wordsBy.set(ideaId, input.words);
    const tx = new MemoryOpportunityTx(this.w, ideaId);
    const code = await tx.nextCode();
    const row = await tx.insert(code, new Date());
    await tx.event(row.id, 'generated', input.ownerUserId, {
      pieces: [],
      manual: true,
    });
    if (input.leaderUserId != null) {
      row.leaderUserId = input.leaderUserId;
      row.leaderChosenBy = input.ownerUserId;
    }
    return { code, ideaId, opportunityId: row.id };
  }
  async feed() {
    return this.w.opps
      .slice()
      .reverse()
      .map((o) => ({
        id: o.id,
        ideaId: o.ideaId,
        code: o.code,
        title: this.w.titles.get(o.ideaId) ?? 'An idea',
        typeName: 'Feature',
        area: null,
        status: o.status,
        leaderUserId: o.leaderUserId,
        leaderName: o.leaderUserId ? `P${o.leaderUserId}` : null,
        ownerUserId: this.w.ideas.get(o.ideaId)?.ownerUserId ?? 0,
        ownerName: `P${this.w.ideas.get(o.ideaId)?.ownerUserId ?? 0}`,
        imported: this.importedCodes.has(o.code),
        ...this.life.get(o.id),
        becameAt: o.becameAt,
        updatedAt: o.updatedAt,
        // As the SQL: only pieces an agent interviews count.
        needed: this.interviewed(o.ideaId).filter((p) => p.needed).length,
        locked: this.interviewed(o.ideaId).filter(
          (p) => p.needed && p.state === 'locked',
        ).length,
      }));
  }
  private interviewed(ideaId: string) {
    const agents: readonly string[] = INTERVIEW_AGENTS;
    return this.w.ideaPieces.filter(
      (p) =>
        p.ideaId === ideaId &&
        agents.includes(this.w.pieces.find((x) => x.id === p.pieceId)!.agent),
    );
  }
  async byCode(code: string) {
    const o = this.w.opps.find((x) => x.code === code.toUpperCase());
    if (!o) return null;
    const idea = this.w.ideas.get(o.ideaId)!;
    const life = this.life.get(o.id) ?? {};
    return {
      ...o,
      ...life,
      imported: this.importedCodes.has(o.code),
      goalName: this.goalRows.find((g) => g.id === life.goalId)?.name ?? null,
      title: this.w.titles.get(o.ideaId) ?? 'An idea',
      words: this.wordsBy.get(o.ideaId) ?? 'words',
      typeName: 'Feature',
      area: 'Courses',
      ownerUserId: idea.ownerUserId,
      ideaCreatedAt: new Date(Date.now() - 6 * 86_400_000),
      ideaState: idea.state,
    };
  }
  async answers() {
    return this.answerRows;
  }
  async generatedDraftOf() {
    return null;
  }
  async linkedIdeaOwners() {
    return [OTHER];
  }
  async leaderSettings() {
    return this.leader;
  }
  async names(ids: number[]) {
    return new Map(ids.map((id) => [id, `P${id}`] as const));
  }
  /** Set to simulate someone else choosing first. */
  raceWith: number | null = null;
  async setLeader(input: {
    opportunityId: string;
    expectedLeader: number | null;
    leaderUserId: number;
    by: number;
  }) {
    const o = this.w.opps.find((x) => x.id === input.opportunityId)!;
    if (this.raceWith != null) o.leaderUserId = this.raceWith;
    if ((o.leaderUserId ?? null) !== input.expectedLeader) return false;
    o.leaderUserId = input.leaderUserId;
    o.leaderChosenBy = input.by;
    o.leaderChosenAt = new Date();
    this.w.oppEvents.push({
      opportunityId: o.id,
      kind: input.expectedLeader == null ? 'leader_chosen' : 'leader_changed',
      actorUserId: input.by,
      detail: { from: input.expectedLeader, to: input.leaderUserId },
    });
    return true;
  }
  async applyChange(input: Parameters<OpportunityStorePort['applyChange']>[0]) {
    const o = this.w.opps.find((x) => x.id === input.opportunityId)!;
    if (this.raceWith != null) o.leaderUserId = this.raceWith;
    if (
      input.expectedLeader !== undefined &&
      (o.leaderUserId ?? null) !== input.expectedLeader
    ) {
      return false;
    }
    // 12-15: Send to Builder claims the link only while none is set.
    if (input.unlinkedBuilder && this.life.get(o.id)?.builderSessionId) {
      return false;
    }
    const { leaderUserId, ...rest } = input.patch;
    if ('leaderUserId' in input.patch) {
      o.leaderUserId = leaderUserId ?? null;
      o.leaderChosenBy = input.by;
    }
    this.life.set(o.id, { ...this.life.get(o.id), ...rest });
    if (input.title !== undefined) this.w.titles.set(o.ideaId, input.title);
    this.w.oppEvents.push({
      opportunityId: o.id,
      kind: input.event.kind,
      actorUserId: input.by,
      detail: input.event.detail,
    });
    return true;
  }
  async comments(opportunityId: string) {
    return this.commentRows.filter((c) => c.opportunityId === opportunityId);
  }
  async addComment(input: Parameters<OpportunityStorePort['addComment']>[0]) {
    const row = {
      id: `c${this.commentRows.length + 1}`,
      opportunityId: input.opportunityId,
      userId: input.userId,
      name: `P${input.userId}`,
      body: input.body,
      mentionUserIds: input.mentionUserIds,
      createdAt: new Date(),
    };
    this.commentRows.push(row);
    return row;
  }
  async goals() {
    return this.goalRows;
  }
  async notify(row: NewNotification) {
    this.w.notifications.push(row);
  }
}

/** Chunk 10d: the old Roadmap items behind imported codes, as the old read model returns them. */
class FakeOldLink implements OldRoadmapLinkPort {
  items = new Map<string, OldItemView>();
  set(code: string, v: Partial<OldItemView>) {
    const ideaStage = v.ideaStage ?? 'released';
    this.items.set(code.toUpperCase(), {
      oldId: `old-${code}`,
      code,
      title: 'Old title',
      ideaStage,
      stage: hubStageOf(ideaStage),
      lead: null,
      leadFromOwner: false,
      goal: null,
      plannedMonth: null,
      size: null,
      releasedAt: null,
      source: 'read_model',
      ...v,
    });
  }
  async views(_userId: number, codes: string[]) {
    const out = new Map<string, OldItemView>();
    for (const c of codes) {
      const v = this.items.get(c.toUpperCase());
      if (v) out.set(c.toUpperCase(), v);
    }
    return out;
  }
}

describe('Opportunities, the Roadmap feed and documents (chunk 08)', () => {
  describe('rules', () => {
    it("chunk 10d: maps every old Roadmap stage to the Hub's five", () => {
      expect(
        (
          [
            'rough_idea',
            'drafted',
            'planning',
            'planned',
            'building',
            'released',
            'not_pursuing',
            'archived',
          ] as const
        ).map(hubStageOf),
      ).toEqual([
        'to_build',
        'to_build',
        'to_build',
        'to_build',
        'building',
        'released',
        'not_pursuing',
        'archived',
      ]);
    });

    it("chunk 10d: reads a stage from the old row alone, in the old Roadmap's order", () => {
      const row = (r: Partial<Parameters<typeof rowIdeaStage>[0]>) =>
        rowIdeaStage({
          stage: 'new',
          stageOverride: null,
          reviewState: null,
          ...r,
        });
      expect(row({ stage: 'released' })).toBe('released');
      expect(row({ stage: 'archived' })).toBe('archived');
      expect(row({ reviewState: 'declined', stage: 'released' })).toBe(
        'not_pursuing',
      );
      expect(row({ stageOverride: 'building', stage: 'released' })).toBe(
        'building',
      );
      expect(row({ stageOverride: 'not-a-stage' })).toBe('planned');
      expect(row({})).toBe('planned');
    });

    it('chunk 10d: a Hub-born stage, and who needs a leader', () => {
      const at = new Date();
      expect(bornStage({})).toBe('to_build');
      expect(bornStage({ stageOverride: 'building' })).toBe('building');
      expect(bornStage({ stageOverride: 'building', releasedAt: at })).toBe(
        'released',
      );
      expect(bornStage({ releasedAt: at, notPursuingAt: at })).toBe(
        'not_pursuing',
      );
      expect(bornStage({ notPursuingAt: at, archivedAt: at })).toBe('archived');
      const became = new Date('2026-12-01T00:00:00Z');
      expect(stageSince({ becameAt: became })).toBe(became);
      expect(
        stageSince({
          becameAt: became,
          stageOverride: 'accepted',
          stageOverrideAt: at,
        }),
      ).toBe(at);
      expect(stageSince({ becameAt: became, releasedAt: at })).toBe(at);
      // Revamp R4b: Accepted for building is a hand-set step before Building.
      expect(bornStage({ stageOverride: 'accepted' })).toBe('accepted');
      expect(needsLeader('accepted', false)).toBe(true);
      expect(needsLeader('to_build', false)).toBe(true);
      expect(needsLeader('building', false)).toBe(true);
      expect(needsLeader('building', true)).toBe(false);
      for (const settled of ['released', 'not_pursuing', 'archived'] as const) {
        expect(needsLeader(settled, false)).toBe(false);
      }
    });

    it('is ready only when every needed piece is locked and no need is still unknown', () => {
      expect(opportunityReady([])).toBe(false);
      expect(
        opportunityReady([
          { needed: true, state: 'locked' },
          { needed: false, state: 'open' },
        ]),
      ).toBe(true);
      expect(
        opportunityReady([
          { needed: true, state: 'locked' },
          { needed: null, state: 'open' },
        ]),
      ).toBe(false);
      expect(
        opportunityReady([
          { needed: true, state: 'locked' },
          { needed: true, state: 'open' },
        ]),
      ).toBe(false);
    });

    it('generates, returns or moves back only from the right states', () => {
      const m = (ideaState: never, ready: boolean, hasOpportunity: boolean) =>
        opportunityMove({ ideaState, ready, hasOpportunity });
      expect(m('in_interview' as never, true, false)).toBe('generate');
      expect(m('in_interview' as never, true, true)).toBe('return');
      expect(m('opportunity' as never, false, true)).toBe('move_back');
      expect(m('opportunity' as never, true, true)).toBeNull();
      expect(m('in_interview' as never, false, false)).toBeNull();
      expect(m('not_started' as never, true, false)).toBeNull();
      expect(m('closed' as never, true, true)).toBeNull();
    });

    it('names the feed status from the row', () => {
      expect(feedStatus({ status: 'active', leaderUserId: null })).toBe(
        'needs_leader',
      );
      expect(feedStatus({ status: 'active', leaderUserId: ME })).toBe('led');
      expect(feedStatus({ status: 'revisiting', leaderUserId: ME })).toBe(
        'revisiting',
      );
    });

    it('lets the idea owner choose by default, and anyone Settings lists instead', () => {
      const facts = { ideaOwnerId: ME, leaderUserId: null };
      const owner = deciderFrom(defaultLeaderSettings(), facts);
      expect([owner.userId, owner.reason]).toEqual([ME, 'idea_owner']);
      const some = deciderFrom(
        defaultLeaderSettings({
          pick_leader: [{ kind: 'person', userId: OTHER }, PO_ROLE],
        }),
        facts,
      );
      expect([some.userIds, some.reason]).toEqual([[OTHER, PO], 'person']);
      expect(mayChooseLeader(PO, some)).toBe(true);
      expect(mayChooseLeader(ME, some)).toBe(false);
      const none = deciderFrom(
        defaultLeaderSettings({ pick_leader: [] }),
        facts,
      );
      expect(none.userId).toBeNull();
      expect(mayChooseLeader(ME, none)).toBe(false);
    });

    it("assembles the case from met evidence that counts: people's answers first, in Settings' order, once", () => {
      const at = (n: number) => new Date(2026, 11, n);
      const ev = (
        criterionKey: string,
        quote: string,
        extra: Partial<CaseEvidence> = {},
      ): CaseEvidence => ({
        criterionKey,
        kind: 'answer',
        grade: 'met',
        quote,
        counts: true,
        withdrawn: false,
        createdAt: at(1),
        ...extra,
      });
      const criteria = [
        { key: 'outcome', label: 'o', required: true, position: 2 },
        { key: 'who', label: 'w', required: true, position: 0 },
        { key: 'pain', label: 'p', required: true, position: 1 },
        { key: 'extra', label: 'x', required: false, position: 3 },
      ];
      const text = caseParagraph(criteria, [
        ev('outcome', 'they paste totals into the template'),
        ev('who', 'from a survey', { kind: 'source', createdAt: at(0) }),
        ev('who', 'programme managers at partner orgs'),
        ev('pain', 'withdrawn words', { withdrawn: true }),
        ev('pain', "a colleague's answer", { counts: false }),
        ev('pain', 'partly', { grade: 'partly_met' }),
        ev('pain', 'They rebuild results by hand!'),
        ev('extra', 'optional words'),
      ]);
      expect(text).toBe(
        'Programme managers at partner orgs. They rebuild results by hand! They paste totals into the template.',
      );
      expect(caseParagraph(criteria, [])).toBe('');
    });

    it('drops repeated or near-repeated sentences across answers, keeping the first', () => {
      const ev = (criterionKey: string, quote: string) => ({
        criterionKey,
        kind: 'answer' as const,
        grade: 'met' as const,
        quote,
        counts: true,
        withdrawn: false,
        createdAt: new Date(2026, 11, 1),
      });
      const criteria = [
        { key: 'who', label: 'w', required: true, position: 0 },
        { key: 'pain', label: 'p', required: true, position: 1 },
        { key: 'outcome', label: 'o', required: true, position: 2 },
      ];
      const text = caseParagraph(criteria, [
        ev(
          'who',
          "Trainers can't export quiz scores for their funders. So they retype them into spreadsheets every month.",
        ),
        ev(
          'pain',
          "trainers can't export quiz scores for their funders! It takes a day.",
        ),
        ev(
          'outcome',
          'So they retype them into spreadsheets every month. A CSV export ends it',
        ),
      ]);
      expect(text).toBe(
        "Trainers can't export quiz scores for their funders. So they retype them into spreadsheets every month. It takes a day. A CSV export ends it.",
      );
    });

    it('drops a bare who-fragment that the next sentence already says', () => {
      const ev = (criterionKey: string, quote: string) => ({
        criterionKey,
        kind: 'answer' as const,
        grade: 'met' as const,
        quote,
        counts: true,
        withdrawn: false,
        createdAt: new Date(2026, 11, 1),
      });
      const criteria = [
        { key: 'who', label: 'w', required: true, position: 0 },
        { key: 'pain', label: 'p', required: true, position: 1 },
      ];
      expect(
        caseParagraph(criteria, [
          ev('who', 'Trainers'),
          ev('pain', "Trainers can't export quiz scores for their funders."),
        ]),
      ).toBe("Trainers can't export quiz scores for their funders.");
      expect(
        caseParagraph(criteria, [
          ev('who', 'field trainers'),
          ev('pain', "Our field trainers can't export quiz scores."),
        ]),
      ).toBe("Our field trainers can't export quiz scores.");
      // Kept when the next sentence doesn't say it.
      expect(
        caseParagraph(criteria, [
          ev('who', 'Trainers'),
          ev('pain', 'They retype scores by hand.'),
        ]),
      ).toBe('Trainers. They retype scores by hand.');
    });

    it('counts the three evidence numbers from Hub rows', () => {
      expect(
        evidenceNumbers({
          sourceRefs: ['ref:a', 'ref:a ', 'note:x', ''],
          linkedIdeaOwners: [OTHER, OTHER],
          ideaOwnerUserId: ME,
        }),
      ).toEqual([
        { key: 'sources', value: 2, label: 'sources behind the case' },
        { key: 'similar_ideas', value: 2, label: 'similar ideas linked' },
        { key: 'people_raised', value: 2, label: 'people raised it' },
      ]);
      expect(
        evidenceNumbers({
          sourceRefs: ['ref:a'],
          linkedIdeaOwners: [],
          ideaOwnerUserId: ME,
        }).map((n) => n.label),
      ).toEqual([
        'source behind the case',
        'similar ideas linked',
        'person raised it',
      ]);
    });

    it('says who shaped it, how many answers and how many days to the locked case', () => {
      const names = new Map<number, string | null>([
        [ME, 'Ankita'],
        [OTHER, 'Shubham'],
        [PO, 'Priya'],
      ]);
      const s = shaping({
        ideaOwnerUserId: ME,
        firstMessageAt: new Date('2026-12-01T05:00:00Z'),
        caseLockedAt: new Date('2026-12-07T06:00:00Z'),
        answers: [
          { userId: ME },
          { userId: OTHER },
          { userId: PO },
          { userId: OTHER },
          { userId: null },
        ],
        names,
      });
      expect(s.people.map((p) => [p.name, p.raisedIt])).toEqual([
        ['Ankita', true],
        ['Priya', false],
        ['Shubham', false],
      ]);
      expect(s.answers).toBe(5);
      expect(s.days).toBe(6);
    });

    it('writes a document as Markdown with only the evidence that counts', () => {
      const md = documentMarkdown({
        code: 'OPP-0142',
        title: 'Quiz scores for funder reports',
        pieceKey: 'opportunity_case',
        pieceName: 'Opportunity case',
        state: 'locked',
        lockedAt: new Date('2026-12-03T05:00:00Z'),
        criteriaVersion: 2,
        met: 1,
        total: 2,
        sections: [
          {
            key: 'who',
            label: 'Names the user group it affects',
            check: 'A named group',
            required: true,
            verdict: 'met',
            evidence: [
              {
                kind: 'answer',
                grade: 'met',
                text: 'Programme managers',
                sourceLabel: null,
                sourceRef: null,
                by: 'Priya',
                at: new Date('2026-12-02T05:00:00Z'),
                counts: true,
              },
              {
                kind: 'answer',
                grade: 'met',
                text: 'not counted',
                sourceLabel: null,
                sourceRef: null,
                by: 'X',
                at: new Date('2026-12-02T05:00:00Z'),
                counts: false,
              },
            ],
          },
          {
            key: 'scope',
            label: 'Draws the scope line',
            check: 'In and out',
            required: false,
            verdict: 'missing',
            evidence: [],
          },
        ],
      });
      expect(md).toBe(
        [
          '# OPP-0142 · Quiz scores for funder reports',
          '',
          '## Opportunity case',
          '',
          'Locked 2026-12-03 · 1 of 2 checks met · criteria version 2',
          '',
          '### Names the user group it affects',
          '',
          '_Check: A named group_ · Met',
          '',
          '- Programme managers (Priya, 2026-12-02)',
          '',
          '### Draws the scope line (optional)',
          '',
          '_Check: In and out_ · Missing',
          '',
          'Nothing recorded yet.',
          '',
        ].join('\n'),
      );
      expect(documentFileName('OPP-0142', 'Engineering doc')).toBe(
        'OPP-0142-engineering-doc.md',
      );
    });
  });

  describe('generating an Opportunity, in code', () => {
    let w: World;
    let holders: number[];
    let oppStore: MemoryOpportunityStore;
    let pieces: PieceStateService;
    let service: OpportunitiesService;
    let oldLink: FakeOldLink;

    const toggles = () =>
      ({
        hasToggle: jest.fn(async (u: number) => holders.includes(u)),
        listEnabledHolderIds: jest.fn(async () => holders),
      }) as never;

    beforeEach(() => {
      w = new World();
      w.ideas.set(IDEA, {
        id: IDEA,
        ownerUserId: ME,
        state: 'in_interview',
        typeId: 't-feature',
      });
      w.titles.set(IDEA, 'Quiz scores for funder reports');
      holders = [ME, OTHER, PO];
      oppStore = new MemoryOpportunityStore(w);
      const settings = settingsService();
      const generator = new OpportunityGenerator(oppStore, toggles());
      const store = new MemoryStore(w);
      pieces = new PieceStateService(store, new FakeJudge(), generator);
      oldLink = new FakeOldLink();
      service = new OpportunitiesService(
        oppStore,
        store,
        settings,
        toggles(),
        oldLink,
      );
    });

    const casePiece = () => w.ideaPieces.find((p) => p.pieceId === 'p-case')!;
    const design = () => w.ideaPieces.find((p) => p.pieceId === 'p-design')!;
    const lockCase = async () => {
      await pieces.pin(ME, IDEA);
      await pieces.recordEvidence(ME, IDEA, casePiece().id, {
        criterionKey: 'who_it_affects',
        kind: 'answer',
        quote: 'programme managers rebuild quiz results by hand',
      });
      await pieces.recordEvidence(ME, IDEA, casePiece().id, {
        criterionKey: 'how_we_know',
        kind: 'source',
        sourceRef: 'https://example.org/tickets',
      });
    };
    /** Every needed piece locked: ready, waiting for its owner (chunk 10s). */
    const ready = async () => {
      await lockCase();
      await pieces.setNeeded(ME, IDEA, design().id, false);
    };
    /** Chunk 10s: ready, then its owner accepts in the chat. */
    const generate = async () => {
      await ready();
      return pieces.acceptOpportunity(ME, IDEA);
    };

    it('waits while a needed piece is open or a need is still unknown', async () => {
      await lockCase();
      expect(casePiece().state).toBe('locked');
      expect(w.opps).toEqual([]);
      expect(w.ideas.get(IDEA)!.state).toBe('in_interview');
    });

    it('chunk 10s: waits, ready, until its owner accepts; then makes it an Opportunity with the next OPP- code and says they choose its leader', async () => {
      await ready();
      // Every needed piece is locked, but nothing is made without the owner's word.
      expect(w.opps).toEqual([]);
      expect(w.ideas.get(IDEA)!.state).toBe('in_interview');
      expect(w.notifications).toEqual([]);
      expect(await pieces.opportunityPending(IDEA)).toBe(true);
      // The tick, and "nothing left to ask", don't make one either.
      expect(await pieces.settleOpportunity(IDEA)).toBe(false);
      expect(w.opps).toEqual([]);

      expect(await pieces.acceptOpportunity(ME, IDEA)).toEqual({
        code: 'OPP-0142',
        created: true,
        ownerChoosesLeader: true,
      });
      expect(await pieces.opportunityPending(IDEA)).toBe(false);
      expect(w.ideas.get(IDEA)!.state).toBe('opportunity');
      expect(w.opps.map((o) => [o.code, o.status, o.leaderUserId])).toEqual([
        ['OPP-0142', 'active', null],
      ]);
      // Who accepted is the event's actor.
      expect(w.oppEvents.map((e) => [e.kind, e.actorUserId])).toEqual([
        ['generated', ME],
      ]);
      // The owner just accepted it in the chat: no update about it.
      expect(w.notifications).toEqual([]);
      // Another write changes nothing: it is generated once.
      await pieces.recordEvidence(ME, IDEA, casePiece().id, {
        criterionKey: 'nice_to_have',
        kind: 'answer',
        quote: 'more words',
      });
      expect(w.opps).toHaveLength(1);
      expect(w.seq).toBe(142);
    });

    it('HP11: a product owner accepts and assigns: it starts Accepted for building with that leader, nobody asked to choose one', async () => {
      await ready();
      const generator = new OpportunityGenerator(oppStore, toggles());
      const out = await new MemoryStore(w).write(IDEA, (tx) =>
        generator.afterWrite(tx, {
          acceptedBy: PO,
          assign: { leaderUserId: OTHER },
        }),
      );
      expect(out).toMatchObject({ code: 'OPP-0142', move: 'generate' });
      expect(w.ideas.get(IDEA)!.state).toBe('opportunity');
      expect(w.opps[0]).toMatchObject({
        leaderUserId: OTHER,
        leaderChosenBy: PO,
        stageOverride: 'accepted',
        stageOverrideBy: PO,
      });
      // The creator hears it was accepted; nobody gets a "choose its leader" card.
      const kinds = w.notifications.map((n) => [n.userId, n.kind]);
      expect(kinds).toContainEqual([ME, 'opportunity']);
      expect(kinds.some(([, k]) => k === 'choose_leader')).toBe(false);
      expect(w.notifications.find((n) => n.userId === ME)!.text).toContain(
        'was accepted',
      );
    });

    it('withdraws cards still out and tells their holders, but only holders with the Hub', async () => {
      await lockCase();
      w.cards.push(
        { id: 'q-asked', ideaId: IDEA, status: 'asked', holderUserId: null },
        { id: 'q-other', ideaId: IDEA, status: 'passed', holderUserId: OTHER },
        {
          id: 'q-outsider',
          ideaId: IDEA,
          status: 'passed',
          holderUserId: OUTSIDER,
        },
        { id: 'q-done', ideaId: IDEA, status: 'answered', holderUserId: null },
      );
      await pieces.setNeeded(ME, IDEA, design().id, false);
      await pieces.acceptOpportunity(ME, IDEA);
      expect(w.cards.map((c) => [c.id, c.status, c.holderUserId])).toEqual([
        ['q-asked', 'withdrawn', null],
        ['q-other', 'withdrawn', null],
        ['q-outsider', 'withdrawn', null],
        ['q-done', 'answered', null],
      ]);
      expect(w.moves).toEqual([
        { questionId: 'q-other', kind: 'withdrawn', fromUserId: OTHER },
        { questionId: 'q-outsider', kind: 'withdrawn', fromUserId: OUTSIDER },
      ]);
      const withdrawn = w.notifications.filter((n) => n.kind === 'withdrawn');
      expect(withdrawn.map((n) => [n.userId, n.questionId])).toEqual([
        [OTHER, 'q-other'],
      ]);
      expect(withdrawn[0].text).toContain('became an Opportunity (OPP-0142)');
    });

    it('withdraws a card still out on a piece once it locks, before any Opportunity (audit #6)', async () => {
      await pieces.pin(ME, IDEA);
      w.cards.push(
        {
          id: 'q-case',
          ideaId: IDEA,
          status: 'passed',
          holderUserId: OTHER,
          ideaPieceId: casePiece().id,
        },
        {
          id: 'q-design',
          ideaId: IDEA,
          status: 'passed',
          holderUserId: OTHER,
          ideaPieceId: design().id,
        },
      );
      await lockCase();
      expect(casePiece().state).toBe('locked');
      expect(w.opps).toEqual([]);
      expect(w.cards.map((c) => [c.id, c.status, c.holderUserId])).toEqual([
        ['q-case', 'withdrawn', null],
        ['q-design', 'passed', OTHER],
      ]);
      expect(w.moves).toEqual([
        { questionId: 'q-case', kind: 'withdrawn', fromUserId: OTHER },
      ]);
      const withdrawn = w.notifications.filter((n) => n.kind === 'withdrawn');
      expect(withdrawn.map((n) => [n.userId, n.questionId])).toEqual([
        [OTHER, 'q-case'],
      ]);
      expect(withdrawn[0].text).toMatch(
        /^No longer needed: .+ on "Quiz scores for funder reports" is complete\./,
      );
    });

    it('tells the product owner to choose when Settings gives them the decision', async () => {
      oppStore.leader = defaultLeaderSettings({ pick_leader: [PO_ROLE] });
      expect((await generate()).ownerChoosesLeader).toBe(false);
      // Chunk 10s: the owner accepted it themselves, so only the product owner is told.
      expect(w.notifications.map((n) => [n.userId, n.kind])).toEqual([
        [PO, 'choose_leader'],
      ]);
      // The update carries the Opportunity it names, so Needs you links by id, not by idea.
      expect(w.notifications.map((n) => n.opportunityId)).toEqual([
        w.opps[0].id,
      ]);
    });

    it('moves back when a person reopens a piece, and keeps its code when it locks again', async () => {
      await generate();
      await pieces.reopen(ME, IDEA, casePiece().id, {
        criterionKeys: ['how_we_know'],
        reason: 'The tickets were about another export.',
      });
      expect(w.ideas.get(IDEA)!.state).toBe('in_interview');
      expect(w.opps[0].status).toBe('revisiting');
      expect((await service.feed(ME)).items[0].status).toBe('revisiting');
      await pieces.recordEvidence(ME, IDEA, casePiece().id, {
        criterionKey: 'how_we_know',
        kind: 'source',
        sourceRef: 'https://example.org/usage',
      });
      expect(w.ideas.get(IDEA)!.state).toBe('opportunity');
      expect(w.opps.map((o) => [o.code, o.status])).toEqual([
        ['OPP-0142', 'active'],
      ]);
      expect(w.seq).toBe(142);
      expect(w.oppEvents.map((e) => e.kind)).toEqual([
        'generated',
        'moved_back',
        'returned',
      ]);
      expect(w.notifications.slice(-1)[0].text).toBe(
        'Your idea "Quiz scores for funder reports" is an Opportunity again (OPP-0142).',
      );
    });

    it('takes consecutive codes for consecutive Opportunities', async () => {
      await generate();
      w.ideas.set('idea-2', {
        id: 'idea-2',
        ownerUserId: ME,
        state: 'in_interview',
        typeId: 't-feature',
      });
      await pieces.pin(ME, 'idea-2');
      const p2 = w.ideaPieces.filter((p) => p.ideaId === 'idea-2');
      const c2 = p2.find((p) => p.pieceId === 'p-case')!;
      await pieces.recordEvidence(ME, 'idea-2', c2.id, {
        criterionKey: 'who_it_affects',
        kind: 'answer',
        quote: 'supervisors',
      });
      await pieces.recordEvidence(ME, 'idea-2', c2.id, {
        criterionKey: 'how_we_know',
        kind: 'source',
        sourceRef: 'https://example.org/x',
      });
      await pieces.setNeeded(
        ME,
        'idea-2',
        p2.find((p) => p.pieceId === 'p-design')!.id,
        false,
      );
      await pieces.acceptOpportunity(ME, 'idea-2');
      expect(w.opps.map((o) => o.code)).toEqual(['OPP-0142', 'OPP-0143']);
      expect((await service.feed(ME)).items.map((i) => i.code)).toEqual([
        'OPP-0143',
        'OPP-0142',
      ]);
    });

    describe('chunk 10s: the owner accepts in the chat', () => {
      it('lets only the idea owner accept (403), and changes nothing for anyone else', async () => {
        await ready();
        await expect(
          pieces.acceptOpportunity(OTHER, IDEA),
        ).rejects.toBeInstanceOf(ForbiddenException);
        expect(w.opps).toEqual([]);
        expect(w.ideas.get(IDEA)!.state).toBe('in_interview');
      });

      it('refuses with a 409 when a needed piece is not locked (it reopened, or never locked)', async () => {
        await lockCase();
        // The Design doc's need is still unknown: not ready.
        await expect(pieces.acceptOpportunity(ME, IDEA)).rejects.toBeInstanceOf(
          ConflictException,
        );
        await pieces.setNeeded(ME, IDEA, design().id, false);
        await pieces.reopen(ME, IDEA, casePiece().id, {
          criterionKeys: ['how_we_know'],
          reason: 'The tickets were about another export.',
        });
        expect(await pieces.opportunityPending(IDEA)).toBe(false);
        const refused = pieces.acceptOpportunity(ME, IDEA);
        await expect(refused).rejects.toBeInstanceOf(ConflictException);
        await expect(refused).rejects.toThrow(/changed since you looked/);
        expect(w.opps).toEqual([]);
        expect(w.seq).toBe(141);
      });

      it('is idempotent: accepting again answers with the same code and makes nothing new', async () => {
        await generate();
        expect(await pieces.acceptOpportunity(ME, IDEA)).toEqual({
          code: 'OPP-0142',
          created: false,
          ownerChoosesLeader: true,
        });
        expect(w.opps).toHaveLength(1);
        expect(w.seq).toBe(142);
        expect(w.oppEvents.map((e) => e.kind)).toEqual(['generated']);
      });

      it('refuses a Not started or Closed idea, and one that is not there', async () => {
        await ready();
        w.ideas.get(IDEA)!.state = 'closed';
        await expect(pieces.acceptOpportunity(ME, IDEA)).rejects.toBeInstanceOf(
          ConflictException,
        );
        await expect(
          pieces.acceptOpportunity(ME, 'idea-missing'),
        ).rejects.toBeInstanceOf(NotFoundException);
        expect(w.opps).toEqual([]);
      });

      it('returns a moved-back Opportunity by itself, with no accept, and tells its owner', async () => {
        await generate();
        await pieces.reopen(ME, IDEA, casePiece().id, {
          criterionKeys: ['how_we_know'],
          reason: 'Recheck.',
        });
        // While it is being revisited it isn't offered again: it comes back by itself.
        await pieces.recordEvidence(ME, IDEA, casePiece().id, {
          criterionKey: 'how_we_know',
          kind: 'source',
          sourceRef: 'https://example.org/usage',
        });
        expect(w.ideas.get(IDEA)!.state).toBe('opportunity');
        expect(w.oppEvents.map((e) => [e.kind, e.actorUserId])).toEqual([
          ['generated', ME],
          ['moved_back', null],
          ['returned', null],
        ]);
        expect(w.notifications.map((n) => n.kind)).toEqual(['opportunity']);
      });
    });

    it('generates nothing for an owner without the toggle', async () => {
      holders = [OTHER];
      await expect(generate()).rejects.toBeInstanceOf(ForbiddenException);
      expect(w.opps).toEqual([]);
      expect(w.ideas.get(IDEA)!.state).toBe('in_interview');
      expect(w.notifications).toEqual([]);
    });

    describe('the Roadmap feed, the Opportunity and its documents', () => {
      beforeEach(async () => {
        await generate();
        oppStore.answerRows = [
          {
            questionId: 'q-1',
            text: 'Who rebuilds the results?',
            answer: 'Totals per batch, not per learner.',
            userId: OTHER,
            name: `P${OTHER}`,
            pieceName: 'Opportunity case',
            at: new Date(),
          },
        ];
      });

      it('lists Opportunities with their leader, pieces and status', async () => {
        const feed = await service.feed(ME);
        expect(feed.items).toEqual([
          expect.objectContaining({
            code: 'OPP-0142',
            title: 'Quiz scores for funder reports',
            status: 'needs_leader',
            leader: null,
            pieces: { locked: 1, needed: 1 },
          }),
        ]);
        expect(feed.counts).toEqual({
          all: 1,
          needsLeader: 1,
          revisiting: 0,
          to_build: 1,
          accepted: 0,
          building: 0,
          released: 0,
          not_pursuing: 0,
          archived: 0,
        });
        // 12-22: ideas are not on the Roadmap; it holds only Opportunities.
        expect(feed).not.toHaveProperty('ideas');
      });

      it('says whose idea it was and whether choosing its leader waits on me', async () => {
        const [mine] = (await service.feed(ME)).items;
        expect(mine.owner.userId).toBe(w.ideas.get(mine.ideaId)!.ownerUserId);
        const ownerChooses = mine.owner.userId === ME;
        expect(mine.youChoose).toBe(ownerChooses);
        const [theirs] = (await service.feed(OTHER)).items;
        expect(theirs.youChoose).toBe(mine.owner.userId === OTHER);
      });

      it('never waits on anyone for an Opportunity the old Roadmap import landed (HP9)', async () => {
        const hubBorn = await Promise.all(
          [ME, OTHER, PO].map(async (u) => (await service.feed(u)).items[0]),
        );
        expect(hubBorn.some((i) => i.youChoose)).toBe(true);

        // Chunk 10d: its old item, still being built and with no builder, is the source of truth.
        oppStore.importedCodes.add('OPP-0142');
        oldLink.set('OPP-0142', { ideaStage: 'planned', title: 'Old title' });
        for (const u of [ME, OTHER, PO]) {
          const [item] = (await service.feed(u)).items;
          expect(item.youChoose).toBe(false);
          expect(item.status).toBe('needs_leader');
        }
        expect((await service.feed(ME)).counts.needsLeader).toBe(1);
        // Its leader is the old Roadmap's builder, chosen there, never a Hub copy.
        const d = await service.detail(ME, 'opp-0142');
        expect(d.leader.canChoose).toBe(false);
        expect(d.leader.fromOldRoadmap).toBe(true);
        await expect(
          service.chooseLeader(ME, 'OPP-0142', OTHER),
        ).rejects.toBeInstanceOf(BadRequestException);
        expect(w.opps[0].leaderUserId).toBeNull();
      });

      describe('chunk 10d: an imported Opportunity reads its old Roadmap item', () => {
        beforeEach(() => {
          oppStore.importedCodes.add('OPP-0142');
        });

        it('shows a released import as Released, led by the old owner, never needing a leader', async () => {
          oldLink.set('OPP-0142', {
            ideaStage: 'released',
            title: 'Funder reports (old)',
            lead: { userId: OTHER, name: `P${OTHER}` },
            leadFromOwner: true,
            releasedAt: '2026-06-01T00:00:00.000Z',
          });
          const feed = await service.feed(ME);
          expect(feed.items[0]).toEqual(
            expect.objectContaining({
              title: 'Funder reports (old)',
              stage: 'released',
              status: 'led',
              imported: true,
              leader: { userId: OTHER, name: `P${OTHER}` },
              youChoose: false,
              // 12-15: its old item's release date, so the board's Released column can order it.
              releasedAt: '2026-06-01T00:00:00.000Z',
              stageSince: null,
            }),
          );
          expect(feed.counts).toEqual(
            expect.objectContaining({ needsLeader: 0, released: 1 }),
          );
          // No leader was copied into the Hub's row.
          expect(w.opps[0].leaderUserId).toBeNull();
        });

        it.each(['released', 'not_pursuing', 'archived'] as const)(
          'never asks for a leader once the old item is %s',
          async (ideaStage) => {
            oldLink.set('OPP-0142', { ideaStage });
            const feed = await service.feed(ME);
            expect(feed.items[0].stage).toBe(ideaStage);
            expect(feed.items[0].status).toBe('settled');
            expect(feed.counts.needsLeader).toBe(0);
            const d = await service.detail(ME, 'OPP-0142');
            expect(d.status).toBe('settled');
          },
        );

        it('follows the old item when it changes there: title, stage and leader', async () => {
          oldLink.set('OPP-0142', { ideaStage: 'planned', title: 'Before' });
          let [item] = (await service.feed(ME)).items;
          expect([item.title, item.stage, item.leader]).toEqual([
            'Before',
            'to_build',
            null,
          ]);
          // Someone edits it on the old Roadmap: retitles it, a PR opens, a builder is assigned.
          oldLink.set('OPP-0142', {
            ideaStage: 'building',
            title: 'After',
            lead: { userId: PO, name: `P${PO}` },
          });
          [item] = (await service.feed(ME)).items;
          expect([item.title, item.stage, item.leader]).toEqual([
            'After',
            'building',
            { userId: PO, name: `P${PO}` },
          ]);
          const d = await service.detail(ME, 'OPP-0142');
          expect(d.title).toBe('After');
          expect(d.old).toEqual(
            expect.objectContaining({
              code: 'OPP-0142',
              ideaStage: 'building',
            }),
          );
          // The Hub's own copy of the title is not shown.
          expect(w.titles.get(IDEA)).toBe('Quiz scores for funder reports');
        });

        it('refuses every Hub-side change: those go through the old Roadmap', async () => {
          oldLink.set('OPP-0142', { ideaStage: 'building' });
          const life = new OpportunityLifecycleService(service, oppStore);
          for (const call of [
            () => life.patch(ME, 'OPP-0142', { title: 'Hub copy' }),
            () => life.setStage(ME, 'OPP-0142', 'to_build'),
            () => life.markReleased(ME, 'OPP-0142'),
            () => life.notPursuing(ME, 'OPP-0142', 'No'),
            () => life.archive(ME, 'OPP-0142'),
            () => life.handOver(ME, 'OPP-0142', OTHER),
            () => life.removeLeader(ME, 'OPP-0142'),
            () => life.comment(ME, 'OPP-0142', 'hi', []),
          ]) {
            await expect(call()).rejects.toBeInstanceOf(BadRequestException);
          }
          expect(oppStore.life.size).toBe(0);
          expect(w.titles.get(IDEA)).toBe('Quiz scores for funder reports');
        });
      });

      it("summarises with the PRD's Summary once one is written, so a correction shows (hub-fixes 12-10)", async () => {
        oppStore.summaries.set(
          IDEA,
          'Learners in Hindi and Kannada roleplays get weaker characters.',
        );
        const d = await service.detail(ME, 'opp-0142');
        expect(d.case).toBe(
          'Learners in Hindi and Kannada roleplays get weaker characters.',
        );
        oppStore.summaries.delete(IDEA);
      });

      it('leads with the case and its evidence, then who shaped it, the leader and the documents', async () => {
        const d = await service.detail(ME, 'opp-0142');
        expect(d.case).toBe('Programme managers rebuild quiz results by hand.');
        expect(d.evidence.map((n) => [n.key, n.value])).toEqual([
          ['sources', 1],
          ['similar_ideas', 1],
          ['people_raised', 2],
        ]);
        expect(d.shapedBy.people.map((p) => [p.userId, p.raisedIt])).toEqual([
          [ME, true],
          [OTHER, false],
        ]);
        // One answered card plus the owner's recorded answer.
        expect(d.shapedBy.answers).toBe(2);
        expect(d.leader).toEqual(
          expect.objectContaining({
            current: null,
            canChoose: true,
            decider: { userId: ME, name: `P${ME}`, reason: 'idea_owner' },
          }),
        );
        expect(
          d.documents.map((x) => [x.pieceKey, x.state, x.met, x.total]),
        ).toEqual([['opportunity_case', 'locked', 2, 3]]);
        expect(d.decisions[0].answer).toBe(
          'Totals per batch, not per learner.',
        );
      });

      it('shows and downloads a document; an unknown one is a 404', async () => {
        const doc = await service.document(ME, 'OPP-0142', 'opportunity_case');
        expect(doc.fileName).toBe('OPP-0142-opportunity-case.md');
        // Settings' order (all at position 0 here, so by key).
        expect(doc.sections.map((s) => [s.key, s.verdict])).toEqual([
          ['how_we_know', 'met'],
          ['nice_to_have', 'missing'],
          ['who_it_affects', 'met'],
        ]);
        expect(doc.markdown).toContain('- https://example.org/tickets');
        const md = await service.markdown(ME, 'OPP-0142', 'opportunity_case');
        expect(md.markdown).toBe(doc.markdown);
        await expect(
          service.document(ME, 'OPP-0142', 'design_doc'),
        ).rejects.toBeInstanceOf(NotFoundException);
        await expect(service.detail(ME, 'OPP-9999')).rejects.toBeInstanceOf(
          NotFoundException,
        );
      });

      it('lets the idea owner choose a leader from the platform admins, logs it and tells the leader', async () => {
        const options = await service.leaderOptions(ME, 'OPP-0142');
        // 12-14: a platform admin without the Hub is offered too, after those who have it.
        expect(
          options.people.map((p) => [p.userId, p.suggested, p.why]),
        ).toEqual([
          [ME, true, 'raised it and answered 1'],
          [OTHER, true, 'answered 1 question'],
          [PO, false, null],
          [OUTSIDER, false, 'Product Hub not on for them yet'],
        ]);
        const d = await service.chooseLeader(ME, 'OPP-0142', OTHER);
        expect(d.status).toBe('led');
        expect(d.leader.current).toEqual({ userId: OTHER, name: `P${OTHER}` });
        expect(w.notifications.slice(-1)[0]).toEqual(
          expect.objectContaining({
            userId: OTHER,
            kind: 'leading',
            actorUserId: ME,
            opportunityId: w.opps[0].id,
          }),
        );
        await service.chooseLeader(ME, 'OPP-0142', PO);
        expect(
          w.oppEvents
            .filter((e) => e.kind.startsWith('leader'))
            .map((e) => [e.kind, e.detail]),
        ).toEqual([
          ['leader_chosen', { from: null, to: OTHER }],
          ['leader_changed', { from: OTHER, to: PO }],
        ]);
        // Choosing yourself tells nobody.
        const before = w.notifications.length;
        await service.chooseLeader(ME, 'OPP-0142', ME);
        expect(w.notifications).toHaveLength(before);
      });

      it('refuses anyone Settings does not name, and a lost race; an admin without the Hub leads untold', async () => {
        await expect(
          service.chooseLeader(OTHER, 'OPP-0142', OTHER),
        ).rejects.toThrow(/Only the idea's owner chooses/);
        await expect(
          service.leaderOptions(PO, 'OPP-0142'),
        ).rejects.toBeInstanceOf(ForbiddenException);
        await expect(
          service.chooseLeader(ME, 'OPP-0142', 999),
        ).rejects.toBeInstanceOf(BadRequestException);
        // A platform admin whose Hub is still off may lead; nobody is told until they have it.
        const told = w.notifications.length;
        const led = await service.chooseLeader(ME, 'OPP-0142', OUTSIDER);
        expect(led.leader.current).toEqual(
          expect.objectContaining({ userId: OUTSIDER }),
        );
        expect(w.notifications).toHaveLength(told);
        await expect(
          service.chooseLeader(ME, 'OPP-0142', 'x'),
        ).rejects.toBeInstanceOf(BadRequestException);
        oppStore.raceWith = PO;
        await expect(
          service.chooseLeader(ME, 'OPP-0142', OTHER),
        ).rejects.toBeInstanceOf(ConflictException);
      });

      it('hands the choice to the product owner when Settings lists their role', async () => {
        oppStore.leader = defaultLeaderSettings({ pick_leader: [PO_ROLE] });
        await expect(
          service.chooseLeader(ME, 'OPP-0142', OTHER),
        ).rejects.toThrow(/Only whoever Settings names chooses/);
        const d = await service.chooseLeader(PO, 'OPP-0142', OTHER);
        expect(d.leader.chosenBy).toEqual({ userId: PO, name: `P${PO}` });
        expect((await service.detail(ME, 'OPP-0142')).leader.canChoose).toBe(
          false,
        );
      });

      it('refuses every read and write without the toggle', async () => {
        holders = [OTHER];
        for (const call of [
          () => service.feed(ME),
          () => service.detail(ME, 'OPP-0142'),
          () => service.document(ME, 'OPP-0142', 'opportunity_case'),
          () => service.markdown(ME, 'OPP-0142', 'opportunity_case'),
          () => service.leaderOptions(ME, 'OPP-0142'),
          () => service.chooseLeader(ME, 'OPP-0142', OTHER),
        ]) {
          await expect(call()).rejects.toBeInstanceOf(ForbiddenException);
        }
      });

      describe('12-15: New Opportunity, made by hand', () => {
        it('skips the interview: To build, its words as the case, its leader told', async () => {
          const d = await service.createManual(ME, {
            title: '  Export   quiz scores ',
            problem: 'Programme managers rebuild quiz results by hand.',
            scope: 'CSV from the track page.',
            leaderUserId: OTHER,
          });
          expect(d.code).toMatch(/^OPP-\d{4}$/);
          expect(d.title).toBe('Export quiz scores');
          expect(d.stage).toBe('to_build');
          expect(d.case).toContain('rebuild quiz results by hand');
          expect(d.case).toContain('In scope: CSV from the track page.');
          expect(d.leader.current?.userId).toBe(OTHER);
          expect(
            w.notifications.filter(
              (n) => n.userId === OTHER && n.kind === 'leading',
            ),
          ).toHaveLength(1);
        });

        it('needs a title and the problem, and a leader who may lead', async () => {
          await expect(
            service.createManual(ME, { title: 'ab', problem: 'x' }),
          ).rejects.toBeInstanceOf(BadRequestException);
          await expect(
            service.createManual(ME, { title: 'A real title', problem: '  ' }),
          ).rejects.toBeInstanceOf(BadRequestException);
          await expect(
            service.createManual(ME, {
              title: 'A real title',
              problem: 'Something',
              leaderUserId: 4242,
            }),
          ).rejects.toBeInstanceOf(BadRequestException);
        });
      });

      describe('12-15: Send to Builder', () => {
        let life: OpportunityLifecycleService;
        let sender: OpportunityBuilderService;
        let opened: { userId: number; input: Record<string, unknown> }[];
        let state: HubBuildState | null;
        let mayBuild: boolean;
        beforeEach(() => {
          life = new OpportunityLifecycleService(service, oppStore);
          opened = [];
          state = null;
          mayBuild = true;
          const port: HubBuilderPort = {
            repos: () => [
              { repo: 'ally-be', description: 'Backend.' },
              { repo: 'ally-web', description: 'Web.' },
            ],
            mayBuild: async () => mayBuild,
            open: async (userId, input) => {
              opened.push({ userId, input });
              return `session-${opened.length}`;
            },
            archive: async () => undefined,
            states: async (ids) =>
              new Map(
                state
                  ? ids.map((id) => [id, { ...state!, sessionId: id }])
                  : [],
              ),
          };
          (service as unknown as { builder: HubBuilderPort }).builder = port;
          oppStore.leader = defaultLeaderSettings({ told_build: [PO_ROLE] });
          sender = new OpportunityBuilderService(service, oppStore, port);
        });

        it('proposes repos from what the PRD names, with ally-be whenever anything is', () => {
          const known = [
            'ally-be',
            'ally-web',
            'ally-mobile',
            'ally-ai-learn',
            'ally-ai',
          ];
          expect(
            proposeRepos('A new admin dashboard panel for leaders.', known),
          ).toEqual(['ally-be', 'ally-web']);
          expect(
            proposeRepos(
              'Counsellors see it in the mobile app on Android.',
              known,
            ),
          ).toEqual(['ally-be', 'ally-mobile']);
          expect(proposeRepos('Nothing here names a surface.', known)).toEqual(
            [],
          );
        });

        it('is refused until the Opportunity is accepted for building', async () => {
          await expect(sender.send(ME, 'OPP-0142')).rejects.toBeInstanceOf(
            ConflictException,
          );
          expect(opened).toEqual([]);
        });

        it("needs Builder access and the owner, leader or chooser's rights; no repos are asked (12-15)", async () => {
          await life.setStage(ME, 'OPP-0142', 'accepted');
          mayBuild = false;
          await expect(sender.send(ME, 'OPP-0142')).rejects.toBeInstanceOf(
            ForbiddenException,
          );
          mayBuild = true;
          await expect(sender.send(4242, 'OPP-0142')).rejects.toBeInstanceOf(
            ForbiddenException,
          );
          expect(opened).toEqual([]);
        });

        it('tells only watchers who hold the Hub (rule 9)', async () => {
          oppStore.leader = defaultLeaderSettings({
            told_build: [PO_ROLE, { kind: 'person', userId: 4242 }],
          });
          await life.setStage(ME, 'OPP-0142', 'accepted');
          await sender.send(ME, 'OPP-0142');
          const told = w.notifications.filter((n) => n.kind === 'building');
          expect(told.map((n) => n.userId)).toEqual([PO]);
        });

        it('opens one Builder session with the PRD, links it, tells the people Settings names, and is idempotent', async () => {
          await life.setStage(ME, 'OPP-0142', 'accepted');
          const sent = await sender.send(ME, 'OPP-0142');
          expect(sent).toEqual({
            sessionId: 'session-1',
            created: true,
            openingMessage: expect.stringContaining('OPP-0142'),
          });
          expect(opened).toHaveLength(1);
          expect(opened[0].input).toEqual(
            expect.objectContaining({
              ref: 'OPP-0142',
              title: expect.stringContaining('OPP-0142'),
              handoff: expect.stringContaining(
                'Your plan decides which repos change',
              ),
            }),
          );
          // Builder's plan picks the repos: none are saved on the session (12-15).
          expect(opened[0].input).not.toHaveProperty('repos');
          expect(w.oppEvents.map((e) => e.kind)).toContain('sent_to_builder');
          const told = w.notifications.filter((n) => n.kind === 'building');
          expect(told.map((n) => n.userId)).toEqual([PO]);
          // A second press returns the same session and opens nothing new.
          const again = await sender.send(ME, 'OPP-0142');
          expect([again.sessionId, again.created]).toEqual([
            'session-1',
            false,
          ]);
          expect(opened).toHaveLength(1);
        });

        it('reads as Building once Builder dispatched a build, and offers Mark released when its PRs merge', async () => {
          await life.setStage(ME, 'OPP-0142', 'accepted');
          await sender.send(ME, 'OPP-0142');
          state = {
            sessionId: '',
            status: 'INTERVIEWING',
            started: false,
            prs: [],
          };
          let d = await service.detail(ME, 'OPP-0142');
          expect([d.stage, d.build?.status, d.build?.releaseReady]).toEqual([
            'accepted',
            'INTERVIEWING',
            false,
          ]);
          state = {
            sessionId: '',
            status: 'COMPLETED',
            started: true,
            prs: [
              {
                repo: 'ally-be',
                number: 7,
                url: 'u',
                state: 'closed',
                merged: true,
              },
            ],
          };
          d = await service.detail(ME, 'OPP-0142');
          expect([d.stage, d.build?.releaseReady]).toEqual(['building', true]);
          const item = (await service.feed(ME)).items.find(
            (i) => i.code === 'OPP-0142',
          )!;
          expect([item.stage, item.build?.prs.length]).toEqual(['building', 1]);
        });

        it('tells the idea owner why it was set aside', async () => {
          await service.chooseLeader(ME, 'OPP-0142', OTHER);
          await life.notPursuing(OTHER, 'OPP-0142', 'Not this quarter');
          const n = w.notifications.find((x) => x.kind === 'set_aside');
          expect(n).toEqual(
            expect.objectContaining({
              userId: ME,
              text: expect.stringContaining('Not this quarter'),
            }),
          );
        });
      });

      describe("chunk 10d: a Hub-born Opportunity's lifecycle", () => {
        let life: OpportunityLifecycleService;
        beforeEach(() => {
          life = new OpportunityLifecycleService(service, oppStore);
        });
        const kinds = () => w.oppEvents.map((e) => e.kind);

        it('starts To build and needing a leader', async () => {
          const d = await service.detail(ME, 'OPP-0142');
          expect([d.stage, d.status, d.old, d.can.edit]).toEqual([
            'to_build',
            'needs_leader',
            null,
            true,
          ]);
        });

        it('moves to Building by hand, then is marked released by a person, and stops needing a leader', async () => {
          let d = await life.setStage(ME, 'OPP-0142', 'building');
          expect([d.stage, d.status]).toEqual(['building', 'needs_leader']);
          expect(d.details.stageSetBy).toEqual(
            expect.objectContaining({ userId: ME }),
          );
          // 12-23: only its leader marks it released, not its owner or who chooses leaders.
          expect(d.can).toEqual({ edit: true, release: false });
          await expect(life.markReleased(ME, 'OPP-0142')).rejects.toThrow(
            'Choose a leader first',
          );
          await service.chooseLeader(ME, 'OPP-0142', OTHER);
          await expect(life.markReleased(ME, 'OPP-0142')).rejects.toThrow(
            'Only its leader can mark it released.',
          );
          await life.handOver(OTHER, 'OPP-0142', ME);
          d = await life.markReleased(ME, 'OPP-0142');
          expect([d.stage, d.status]).toEqual(['released', 'led']);
          expect(d.details.releasedBy).toEqual({ userId: ME, name: `P${ME}` });
          expect((await service.feed(ME)).counts).toEqual(
            expect.objectContaining({ needsLeader: 0, released: 1 }),
          );
          await expect(
            life.markReleased(ME, 'OPP-0142'),
          ).rejects.toBeInstanceOf(ConflictException);
          // Changing the stage back clears the release.
          d = await life.setStage(ME, 'OPP-0142', 'to_build');
          expect([d.stage, d.details.releasedAt]).toEqual(['to_build', null]);
          expect(kinds()).toEqual(
            expect.arrayContaining(['stage_set', 'released']),
          );
        });

        it('revamp R4b: is accepted for building, and the feed says since when and its goal', async () => {
          const d = await life.setStage(ME, 'OPP-0142', 'accepted');
          expect(d.stage).toBe('accepted');
          const feed = await service.feed(ME);
          const item = feed.items.find((i) => i.code === 'OPP-0142')!;
          expect(item.stage).toBe('accepted');
          expect(item.stageSince).toEqual(d.details.stageSetBy?.at);
          expect(item).toEqual(
            expect.objectContaining({ releasedAt: null, goalId: null }),
          );
          expect(feed.counts).toEqual(expect.objectContaining({ accepted: 1 }));
          await expect(
            life.setStage(ME, 'OPP-0142', 'released'),
          ).rejects.toBeInstanceOf(BadRequestException);
        });

        it('puts it aside as Not pursuing only with a reason, and reopens it', async () => {
          await expect(
            life.notPursuing(ME, 'OPP-0142', '   '),
          ).rejects.toBeInstanceOf(BadRequestException);
          await expect(
            life.notPursuing(ME, 'OPP-0142', 'x'.repeat(301)),
          ).rejects.toBeInstanceOf(BadRequestException);
          let d = await life.notPursuing(
            ME,
            'OPP-0142',
            ' Overlaps OPP-0099. ',
          );
          expect([d.stage, d.status]).toEqual(['not_pursuing', 'settled']);
          expect(d.details.notPursuing).toEqual(
            expect.objectContaining({
              reason: 'Overlaps OPP-0099.',
              by: { userId: ME, name: `P${ME}` },
            }),
          );
          await service.chooseLeader(ME, 'OPP-0142', OTHER);
          await expect(
            life.markReleased(OTHER, 'OPP-0142'),
          ).rejects.toBeInstanceOf(ConflictException);
          d = await life.reopen(ME, 'OPP-0142');
          expect([d.stage, d.details.notPursuing]).toEqual(['to_build', null]);
          await expect(life.reopen(ME, 'OPP-0142')).rejects.toBeInstanceOf(
            ConflictException,
          );
        });

        it('archives and un-archives, and is in the Archived count meanwhile', async () => {
          let d = await life.archive(ME, 'OPP-0142');
          expect([d.stage, d.status]).toEqual(['archived', 'settled']);
          expect((await service.feed(ME)).counts.archived).toBe(1);
          await expect(
            life.setStage(ME, 'OPP-0142', 'building'),
          ).rejects.toBeInstanceOf(ConflictException);
          d = await life.unarchive(ME, 'OPP-0142');
          expect(d.stage).toBe('to_build');
          expect(kinds()).toEqual(
            expect.arrayContaining(['archived', 'unarchived']),
          );
        });

        it('keeps why work stopped, and clears it when work goes on (12-25)', async () => {
          await expect(
            life.notPursuing(ME, 'OPP-0142', 'No', 'bored'),
          ).rejects.toBeInstanceOf(BadRequestException);
          let d = await life.notPursuing(
            ME,
            'OPP-0142',
            'Next year.',
            'no_time',
          );
          expect(d.details).toMatchObject({
            stopReason: 'no_time',
            notPursuing: { reason: 'Next year.' },
          });
          // Archiving and un-archiving a Not pursuing one keeps its reason.
          await life.archive(ME, 'OPP-0142', { stopReason: 'not_right_idea' });
          d = await life.unarchive(ME, 'OPP-0142');
          expect(d.details.stopReason).toBe('no_time');
          d = await life.reopen(ME, 'OPP-0142');
          expect(d.details.stopReason).toBeNull();

          await expect(
            life.archive(ME, 'OPP-0142', { note: 'x'.repeat(1001) }),
          ).rejects.toBeInstanceOf(BadRequestException);
          d = await life.archive(ME, 'OPP-0142', {
            stopReason: 'priorities_changed',
            note: ' After the audit. ',
          });
          expect(d.details).toMatchObject({
            stopReason: 'priorities_changed',
            stopNote: 'After the audit.',
          });
          d = await life.unarchive(ME, 'OPP-0142');
          expect(d.details).toMatchObject({ stopReason: null, stopNote: null });
          // An older admin sends no type.
          d = await life.archive(ME, 'OPP-0142');
          expect(d.details.stopReason).toBeNull();
        });

        it('edits the title, goal, planned month and size, checking each', async () => {
          const d = await life.patch(ME, 'OPP-0142', {
            title: ' Funder-ready quiz reports ',
            goalId: GOAL,
            plannedMonth: '2027-01',
            size: 'l',
          });
          expect(d.title).toBe('Funder-ready quiz reports');
          expect(d.details).toEqual(
            expect.objectContaining({
              plannedMonth: '2027-01',
              size: 'l',
              goal: { id: GOAL, name: 'Engagement & Usability' },
            }),
          );
          for (const bad of [
            { title: '' },
            { plannedMonth: '2027-13' },
            { size: 'xxxl' },
            { goalId: '00000000-0000-4000-8000-000000000bad' },
          ]) {
            await expect(
              life.patch(ME, 'OPP-0142', bad),
            ).rejects.toBeInstanceOf(BadRequestException);
          }
          const cleared = await life.patch(ME, 'OPP-0142', {
            plannedMonth: null,
            size: null,
          });
          expect([cleared.details.plannedMonth, cleared.details.size]).toEqual([
            null,
            null,
          ]);
        });

        it('lets only its owner, its leader or who chooses leaders change it', async () => {
          holders = [ME, OTHER, PO, OUTSIDER];
          for (const call of [
            () => life.setStage(OUTSIDER, 'OPP-0142', 'building'),
            () => life.markReleased(OUTSIDER, 'OPP-0142'),
            () => life.notPursuing(OUTSIDER, 'OPP-0142', 'No'),
            () => life.archive(OUTSIDER, 'OPP-0142'),
            () => life.patch(OUTSIDER, 'OPP-0142', { size: 's' }),
          ]) {
            await expect(call()).rejects.toBeInstanceOf(ForbiddenException);
          }
          await service.chooseLeader(ME, 'OPP-0142', OTHER);
          // Its leader may change it.
          expect(
            (await life.setStage(OTHER, 'OPP-0142', 'building')).stage,
          ).toBe('building');
          expect((await service.detail(OUTSIDER, 'OPP-0142')).can.edit).toBe(
            false,
          );
        });

        it('12-30: with builders named, its idea’s owner reads and comments, and builders change it', async () => {
          holders = [ME, OTHER, PO, OUTSIDER];
          oppStore.leader = defaultLeaderSettings({
            pick_leader: [PO_ROLE],
            update_roadmap: [
              { kind: 'auto', auto: 'opportunity_leader' },
              { kind: 'person', userId: OTHER },
            ],
          });
          for (const call of [
            () => life.setStage(ME, 'OPP-0142', 'accepted'),
            () => life.notPursuing(ME, 'OPP-0142', 'No'),
            () => life.archive(ME, 'OPP-0142'),
            () => life.patch(ME, 'OPP-0142', { size: 's' }),
            () => service.chooseLeader(ME, 'OPP-0142', ME),
            // A builder moves it, but does not choose who builds it.
            () => service.chooseLeader(OTHER, 'OPP-0142', OTHER),
          ])
            await expect(call()).rejects.toBeInstanceOf(ForbiddenException);
          expect((await service.detail(ME, 'OPP-0142')).can.edit).toBe(false);
          await life.comment(ME, 'OPP-0142', 'I would start with Hindi.', []);
          expect(
            (await life.setStage(OTHER, 'OPP-0142', 'building')).stage,
          ).toBe('building');
          // Whoever decides opportunities always can.
          expect((await life.setStage(PO, 'OPP-0142', 'to_build')).stage).toBe(
            'to_build',
          );
        });

        it('hands it over (they are told) and removes the leader, both logged', async () => {
          await service.chooseLeader(ME, 'OPP-0142', OTHER);
          await expect(
            life.handOver(PO, 'OPP-0142', ME),
          ).rejects.toBeInstanceOf(ForbiddenException);
          let d = await life.handOver(OTHER, 'OPP-0142', PO);
          expect(d.leader.current).toEqual({ userId: PO, name: `P${PO}` });
          expect(w.notifications[w.notifications.length - 1]).toEqual(
            expect.objectContaining({ userId: PO, kind: 'leading' }),
          );
          await expect(
            life.handOver(PO, 'OPP-0142', 99),
          ).rejects.toBeInstanceOf(BadRequestException);
          // In the pickers without the Hub: they can lead it, and are not told yet.
          const told = w.notifications.length;
          d = await life.handOver(PO, 'OPP-0142', OUTSIDER);
          expect(d.leader.current?.userId).toBe(OUTSIDER);
          expect(w.notifications).toHaveLength(told);
          d = await life.handOver(ME, 'OPP-0142', PO);
          d = await life.removeLeader(PO, 'OPP-0142');
          expect([d.leader.current, d.status]).toEqual([null, 'needs_leader']);
          expect(kinds()).toEqual(
            expect.arrayContaining(['handed_over', 'leader_removed']),
          );
        });

        it('takes comments and tells only @mentioned Hub holders', async () => {
          await expect(
            life.comment(ME, 'OPP-0142', '  ', []),
          ).rejects.toBeInstanceOf(BadRequestException);
          const before = w.notifications.length;
          const { comment } = await life.comment(
            OTHER,
            'OPP-0142',
            'Can @P1 and @P11 look?',
            [ME, OUTSIDER, OTHER, ME],
          );
          expect(comment.mentionUserIds).toEqual([ME, OUTSIDER]);
          const told = w.notifications.slice(before);
          expect(told).toEqual([
            expect.objectContaining({ userId: ME, kind: 'mentioned' }),
          ]);
          expect((await life.comments(PO, 'OPP-0142')).comments).toHaveLength(
            1,
          );
        });
      });
    });
  });

  describe('the PRD: adding a section the type leaves optional', () => {
    let w: World;
    let oppStore: MemoryOpportunityStore;
    let pieces: PieceStateService;
    let service: OpportunitiesService;
    let oldLink: FakeOldLink;
    let interviews: InterviewService;
    let ai: FakeAi;
    let istore: MemoryInterviewStore;
    const holders = [ME, OTHER, PO];
    const toggles = () =>
      ({
        hasToggle: jest.fn(async (u: number) => holders.includes(u)),
        listEnabledHolderIds: jest.fn(async () => holders),
      }) as never;
    const piece = (id: string) => w.ideaPieces.find((p) => p.pieceId === id)!;

    beforeEach(async () => {
      w = new World();
      w.ideas.set(IDEA, {
        id: IDEA,
        ownerUserId: ME,
        state: 'in_interview',
        typeId: 't-feature',
      });
      w.titles.set(IDEA, 'Quiz scores for funder reports');
      // An Improvement-like type: the case required, the PRD optional (the Design doc's need
      // stays unknown, and no agent writes it yet).
      w.pieces.push({
        id: 'p-prd',
        key: 'prd',
        name: 'PRD',
        agent: 'prd',
        position: 2,
      });
      w.sets.push({
        id: 's-prd-1',
        pieceId: 'p-prd',
        version: 1,
        isCurrent: true,
      });
      w.criteria.push(crit('s-prd-1', 'scope_line', 'answer'));
      w.matrix!.cells.push({
        typeId: 't-feature',
        pieceId: 'p-prd',
        requirement: 'optional',
      });
      oppStore = new MemoryOpportunityStore(w);
      const settings = settingsService();
      const generator = new OpportunityGenerator(
        oppStore,
        toggles(),
        INTERVIEW_AGENTS,
      );
      const store = new MemoryStore(w);
      pieces = new PieceStateService(store, new FakeJudge(), generator);
      oldLink = new FakeOldLink();
      service = new OpportunitiesService(
        oppStore,
        store,
        settings,
        toggles(),
        oldLink,
      );
      istore = new MemoryInterviewStore();
      ai = new FakeAi();
      interviews = new InterviewService(
        istore,
        ai,
        pieces,
        toggles(),
        {
          gatewayUrl: () => 'http://be/api/v1/internal/agent-gateway',
          sign: jest.fn(() => 'token'),
        } as never,
        {
          resolve: jest.fn(async () => ({
            model: 'gpt-4o-mini',
            provider: 'openai',
            tierModel: 'gpt-4o-mini',
          })),
        } as never,
        {
          getPromptByCode: jest.fn(async (c: string) => `prompt ${c}`),
        } as never,
        { cardOutcome: async () => null } as unknown as StrategyLinkPort,
      );
      // Lock the case and accept (chunk 10s): the idea becomes an Opportunity.
      await pieces.pin(ME, IDEA);
      await pieces.recordEvidence(ME, IDEA, piece('p-case').id, {
        criterionKey: 'who_it_affects',
        kind: 'answer',
        quote: 'programme managers rebuild quiz results by hand',
      });
      await pieces.recordEvidence(ME, IDEA, piece('p-case').id, {
        criterionKey: 'how_we_know',
        kind: 'source',
        sourceRef: 'https://example.org/tickets',
      });
      await pieces.acceptOpportunity(ME, IDEA);
      istore.ideas.set(IDEA, {
        id: IDEA,
        ownerUserId: ME,
        state: w.ideas.get(IDEA)!.state,
        title: 'Quiz scores for funder reports',
        words: 'Programme managers rebuild quiz results by hand.',
      });
    });

    it('an Opportunity reads 1 of 1, with "Add requirements" for who may add it', async () => {
      expect(w.ideas.get(IDEA)!.state).toBe('opportunity');
      const code = w.opps[0].code;
      const [row] = (await service.feed(ME)).items;
      expect(row.pieces).toEqual({ locked: 1, needed: 1 });
      const detail = await service.detail(ME, code);
      expect(detail.prd.sections.map((s) => [s.label, s.needed])).toEqual([
        ['Problem & evidence', true],
        ['Requirements & scope', false],
      ]);
      expect(detail.prd.sections[1]).toMatchObject({
        addLabel: 'Add requirements & scope',
        canAdd: true,
      });
      // Nobody but the owner, the leader or the product owner sees it as addable.
      const other = await service.detail(OTHER, code);
      expect(other.prd.sections[1].canAdd).toBe(false);
      expect((await service.detail(PO, code)).prd.sections[1].canAdd).toBe(
        true,
      );
      // The design doc, which no agent writes, is never shown or counted.
      expect(detail.documents.map((d) => d.name)).toEqual([
        'Problem & evidence',
      ]);
      const view = await pieces.view(ME, IDEA);
      expect(view.summary).toMatchObject({ needed: 1, locked: 1 });
    });

    it('refuses anyone else with a 403, in the server', async () => {
      await expect(
        interviews.addSection(OTHER, IDEA, piece('p-prd').id),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(piece('p-prd').needed).toBe(false);
      expect(w.events.filter((e) => e.kind === 'added')).toEqual([]);
      // The leader may.
      w.opps[0].leaderUserId = OTHER;
      await expect(
        interviews.addSection(OTHER, IDEA, piece('p-prd').id),
      ).resolves.toMatchObject({ added: true });
    });

    it('adds it, starts its interview, keeps the Opportunity, and shows it in the PRD once locked', async () => {
      const code = w.opps[0].code;
      const out = await interviews.addSection(ME, IDEA, piece('p-prd').id);
      expect(out).toEqual({ added: true, started: true, pieceKey: 'prd' });
      expect(piece('p-prd').needed).toBe(true);
      expect(w.events.filter((e) => e.kind === 'added')).toEqual([
        expect.objectContaining({
          ideaPieceId: piece('p-prd').id,
          actor: 'person',
          actorUserId: ME,
        }),
      ]);
      // The interview runs on the added section, while the idea stays an Opportunity.
      expect(istore.runRows).toHaveLength(1);
      expect(istore.runRows[0].ideaPieceId).toBe(piece('p-prd').id);
      expect(ai.requests).toHaveLength(1);
      expect(w.ideas.get(IDEA)!.state).toBe('opportunity');
      expect(w.oppEvents.map((e) => e.kind)).toEqual(['generated']);
      // Open, it is already a section of the PRD, marked open.
      let prd = await service.prd(ME, code);
      expect(prd.sections.map((s) => [s.label, s.state])).toEqual([
        ['Problem & evidence', 'locked'],
        ['Requirements & scope', 'open'],
      ]);
      // It locks: still an Opportunity, never moved back or regenerated.
      await pieces.recordEvidence(ME, IDEA, piece('p-prd').id, {
        criterionKey: 'scope_line',
        kind: 'answer',
        quote: 'export only, no new reports',
      });
      expect(piece('p-prd').state).toBe('locked');
      expect(w.ideas.get(IDEA)!.state).toBe('opportunity');
      expect(w.opps).toHaveLength(1);
      expect(w.oppEvents.map((e) => e.kind)).toEqual(['generated']);
      prd = await service.prd(ME, code);
      expect(prd.sections[1]).toMatchObject({
        label: 'Requirements & scope',
        state: 'locked',
      });
      expect(prd.markdown).toContain('### Requirements & scope');
      expect(prd.markdown).toContain('- export only, no new reports');
      expect(prd.fileName).toBe(`${code}-prd.md`);
      const [row] = (await service.feed(ME)).items;
      expect(row.pieces).toEqual({ locked: 2, needed: 2 });
      // Adding it again changes nothing.
      await expect(
        interviews.addSection(ME, IDEA, piece('p-prd').id),
      ).resolves.toMatchObject({ added: false, started: false });
    });

    it('refuses a section the type requires, and one no agent writes', async () => {
      await expect(
        pieces.addSection(ME, IDEA, piece('p-case').id),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        pieces.addSection(ME, IDEA, piece('p-design').id),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });
});
