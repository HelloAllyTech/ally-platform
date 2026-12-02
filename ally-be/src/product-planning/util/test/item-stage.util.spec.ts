import {
  applyStageOverride,
  deriveItemStage,
  isManualIdeaStage,
  ItemStageFacts,
  ITEM_TRACKER,
  MANUAL_IDEA_STAGES,
  PlanStageFacts,
} from '../plan-stage.util';

const plan = (over: Partial<PlanStageFacts> = {}) => ({
  private: false,
  closed: false,
  leadUserId: null,
  prdReady: false,
  designApproved: false,
  buildStarted: false,
  shipped: false,
  launched: false,
  reviewsDue: 0,
  reviewsDone: 0,
  ...over,
});

const opp = (
  over: Partial<NonNullable<ItemStageFacts['opportunity']>> = {},
): NonNullable<ItemStageFacts['opportunity']> => ({
  stage: 'new',
  reviewState: 'accepted',
  reviewedBy: 1,
  reviewedAt: '2026-11-03T00:00:00.000Z',
  filedAt: '2026-11-01T00:00:00.000Z',
  votes: 6,
  releasedAt: null,
  ...over,
});

const derive = (facts: Partial<ItemStageFacts>) =>
  deriveItemStage({ opportunity: opp(), plan: null, ...facts });

describe('deriveItemStage', () => {
  it('names the five tracker steps in order', () => {
    expect(ITEM_TRACKER).toEqual([
      'submitted',
      'accepted',
      'planning',
      'building',
      'shipped',
    ]);
  });

  describe('Draft', () => {
    it('is a draft while there is no opportunity row, with its checks', () => {
      expect(
        deriveItemStage({
          opportunity: null,
          plan: { ...plan({ private: true }), checksMet: 3, checksTotal: 5 },
        }),
      ).toMatchObject({
        shownStage: 'draft',
        statusParts: { stage: 'draft', checksMet: 3, checksTotal: 5 },
      });
    });

    it('reads no checks as 0 of 0 rather than inventing progress', () => {
      expect(
        deriveItemStage({ opportunity: null, plan: null }).statusParts,
      ).toEqual({ stage: 'draft', checksMet: 0, checksTotal: 0 });
    });
  });

  describe('Submitted', () => {
    it('waits for review with its filing date and votes', () => {
      expect(
        derive({ opportunity: opp({ reviewState: 'pending' }) }),
      ).toMatchObject({
        shownStage: 'submitted',
        statusParts: {
          stage: 'submitted',
          since: '2026-11-01T00:00:00.000Z',
          votes: 6,
        },
      });
    });

    it('stays submitted even if a lead was somehow set before review', () => {
      expect(
        derive({
          opportunity: opp({ reviewState: 'pending' }),
          plan: plan({ leadUserId: 9 }),
        }).shownStage,
      ).toBe('submitted');
    });
  });

  describe('Declined', () => {
    it('wins over everything, and carries who and when but never the reason', () => {
      const result = derive({
        opportunity: opp({
          reviewState: 'declined',
          reviewedBy: 2,
          reviewedAt: '2026-11-05T00:00:00.000Z',
          stage: 'released',
        }),
        plan: plan({ leadUserId: 4, buildStarted: true, closed: true }),
      });
      expect(result).toMatchObject({
        shownStage: 'declined',
        statusParts: {
          stage: 'declined',
          byUserId: 2,
          at: '2026-11-05T00:00:00.000Z',
        },
      });
      expect(JSON.stringify(result)).not.toMatch(/reason/i);
    });
  });

  describe('Accepted', () => {
    it('needs a lead when nobody leads it', () => {
      expect(derive({ plan: plan() })).toMatchObject({
        shownStage: 'accepted',
        statusParts: {
          stage: 'accepted',
          leadUserId: null,
          needsLead: true,
          votes: 6,
        },
      });
    });

    it('names the lead while planning has not started', () => {
      expect(
        derive({ plan: { ...plan({ leadUserId: 7 }), planningStarted: false } })
          .statusParts,
      ).toEqual({
        stage: 'accepted',
        leadUserId: 7,
        needsLead: false,
        votes: 6,
      });
    });

    it('reads a never-reviewed row (reviewState null) as accepted', () => {
      expect(
        derive({ opportunity: opp({ reviewState: null }) }).shownStage,
      ).toBe('accepted');
    });
  });

  describe('Planning', () => {
    it('is on the PRD once a lead holds it (rev 5.2 meaning by default)', () => {
      expect(
        derive({
          plan: plan({ leadUserId: 7 }),
          planning: {
            prdPercent: 70,
            openQuestions: 2,
            designAwaitingApproval: false,
          },
        }),
      ).toMatchObject({
        shownStage: 'planning',
        statusParts: {
          stage: 'planning',
          step: 'prd',
          leadUserId: 7,
          prdPercent: 70,
          openQuestions: 2,
          designAwaitingApproval: false,
          externalBuild: null,
          planClosed: null,
          buildMode: null,
        },
      });
    });

    it('moves to design, then ready', () => {
      expect(
        derive({
          plan: {
            ...plan({ leadUserId: 7, prdReady: true }),
            planningStarted: true,
          },
          planning: {
            prdPercent: 100,
            openQuestions: 0,
            designAwaitingApproval: true,
          },
        }).statusParts,
      ).toMatchObject({ step: 'design', designAwaitingApproval: true });
      expect(
        derive({
          plan: plan({ leadUserId: 7, prdReady: true, designApproved: true }),
        }).statusParts,
      ).toMatchObject({ stage: 'planning', step: 'ready' });
    });

    it('defaults unknown planning detail to nothing known', () => {
      expect(derive({ plan: plan({ leadUserId: 7 }) }).statusParts).toEqual({
        stage: 'planning',
        step: 'prd',
        leadUserId: 7,
        prdPercent: null,
        openQuestions: 0,
        designAwaitingApproval: false,
        externalBuild: null,
        planClosed: null,
        buildMode: null,
      });
    });
  });

  describe('Building', () => {
    it('builds here once a run exists', () => {
      expect(
        derive({
          plan: plan({
            leadUserId: 7,
            designApproved: true,
            buildStarted: true,
          }),
          build: {
            externalBuild: null,
            repos: ['ally-be', 'ally-web'],
            openPrs: [{ number: 412, ci: 'passing' }],
            mergedPrs: 0,
            releasing: false,
            heldReason: null,
          },
        }),
      ).toMatchObject({
        shownStage: 'building',
        statusParts: {
          stage: 'building',
          where: 'here',
          leadUserId: 7,
          externalBuild: null,
          repos: ['ally-be', 'ally-web'],
          openPrs: [{ number: 412, ci: 'passing' }],
          mergedPrs: 0,
          waitingForPr: false,
          releasing: false,
          heldReason: null,
          workLive: false,
          // US-31: a run here is the Builder agent, whatever was chosen.
          buildMode: 'builder_agent',
        },
      });
    });

    const sent = { byUserId: 7, at: '2026-11-10T00:00:00.000Z' };
    const external = (over: { openPrs?: number[]; mergedPrs?: number }) => ({
      externalBuild: sent,
      repos: [],
      openPrs: (over.openPrs ?? []).map((number) => ({
        number,
        ci: 'pending' as const,
      })),
      mergedPrs: over.mergedPrs ?? 0,
      releasing: false,
      heldReason: null,
    });

    it('US-32: a sent brief is Building outside, "Brief sent to Claude Code", waiting for a PR', () => {
      expect(
        derive({
          plan: plan({ leadUserId: 7, designApproved: true, prdReady: true }),
          build: external({}),
        }).statusParts,
      ).toMatchObject({
        stage: 'building',
        where: 'claude_code',
        buildMode: 'outside',
        externalBuild: sent,
        waitingForPr: true,
      });
    });

    it('US-32: choosing Outside is Building, with no brief and no PR yet', () => {
      expect(
        derive({
          plan: {
            ...plan({ leadUserId: 7, designApproved: true }),
            buildMode: 'outside',
          },
          build: { ...external({}), externalBuild: null },
        }).statusParts,
      ).toMatchObject({
        stage: 'building',
        buildMode: 'outside',
        waitingForPr: true,
      });
    });

    it('US-31: a sent brief then a switch to the Builder agent is Ready to build again', () => {
      expect(
        derive({
          plan: {
            ...plan({ leadUserId: 7, designApproved: true, prdReady: true }),
            buildMode: 'builder_agent',
          },
          build: external({}),
        }).statusParts,
      ).toMatchObject({
        stage: 'planning',
        step: 'ready',
        buildMode: 'builder_agent',
      });
    });

    it('US-32: a closed PR alone is not work: the idea stays where it was', () => {
      expect(
        derive({
          plan: plan({ leadUserId: 7, designApproved: true }),
          build: { ...external({}), externalBuild: null },
        }).shownStage,
      ).toBe('planning');
    });

    it('is Building in Claude Code once a PR carrying the code appears', () => {
      expect(
        derive({
          plan: plan({ leadUserId: 7, designApproved: true }),
          build: { ...external({ openPrs: [9] }), repos: ['ally-be'] },
        }).statusParts,
      ).toEqual({
        stage: 'building',
        where: 'claude_code',
        leadUserId: 7,
        externalBuild: sent,
        repos: ['ally-be'],
        openPrs: [{ number: 9, ci: 'pending' }],
        mergedPrs: 0,
        waitingForPr: false,
        releasing: false,
        heldReason: null,
        workLive: false,
        buildMode: 'outside',
      });
      expect(
        derive({
          plan: plan({ leadUserId: 7, designApproved: true }),
          build: external({ mergedPrs: 1 }),
        }).statusParts,
      ).toMatchObject({ stage: 'building', where: 'claude_code' });
    });

    it('US-32: any linked PR makes an idea Building, brief sent or not', () => {
      expect(
        derive({
          plan: plan({ leadUserId: 7, designApproved: true }),
          build: { ...external({ openPrs: [9] }), externalBuild: null },
        }).statusParts,
      ).toMatchObject({
        stage: 'building',
        buildMode: 'outside',
        waitingForPr: false,
      });
    });

    it('a run here wins over Claude Code', () => {
      expect(
        derive({
          plan: plan({ leadUserId: 7, buildStarted: true }),
          build: external({}),
        }).statusParts,
      ).toMatchObject({ stage: 'building', where: 'here' });
    });

    it('shows merged-and-releasing and a held release', () => {
      expect(
        derive({
          plan: plan({ leadUserId: 7, buildStarted: true }),
          build: {
            externalBuild: null,
            repos: ['ally-be'],
            openPrs: [],
            mergedPrs: 1,
            releasing: true,
            heldReason: 'migration',
          },
        }).statusParts,
      ).toMatchObject({
        mergedPrs: 1,
        releasing: true,
        heldReason: 'migration',
      });
    });
  });

  describe('Shipped', () => {
    it('is launching straight after release, then measuring, then learned', () => {
      const shipped = (over: Partial<PlanStageFacts>) =>
        derive({
          opportunity: opp({ releasedAt: '2026-11-14T00:00:00.000Z' }),
          plan: plan({
            leadUserId: 7,
            buildStarted: true,
            shipped: true,
            ...over,
          }),
        }).statusParts;
      expect(shipped({})).toMatchObject({
        stage: 'shipped',
        step: 'launching',
      });
      expect(shipped({ launched: true, reviewsDue: 2 })).toMatchObject({
        step: 'measuring',
      });
      expect(
        shipped({ launched: true, reviewsDue: 2, reviewsDone: 2 }),
      ).toMatchObject({ step: 'learned' });
    });

    it('is shipped when the legacy stage says released, with its release date', () => {
      expect(
        derive({
          opportunity: opp({
            stage: 'released',
            releasedAt: '2026-11-14T00:00:00.000Z',
          }),
        }),
      ).toMatchObject({
        shownStage: 'shipped',
        statusParts: {
          stage: 'shipped',
          step: null,
          liveSince: '2026-11-14T00:00:00.000Z',
          outcomeReviewAt: null,
          outcome: null,
        },
      });
    });

    it('trusts release facts over the row, and a plan behind the release is launching', () => {
      expect(
        derive({
          opportunity: opp({ stage: 'released' }),
          plan: plan({ leadUserId: 7, buildStarted: true }),
          shipped: {
            liveSince: '2026-11-15T00:00:00.000Z',
            outcomeReviewAt: '2026-12-15T00:00:00.000Z',
            outcome: { hitTarget: true },
          },
        }).statusParts,
      ).toEqual({
        stage: 'shipped',
        step: 'launching',
        liveSince: '2026-11-15T00:00:00.000Z',
        outcomeReviewAt: '2026-12-15T00:00:00.000Z',
        outcome: { hitTarget: true },
      });
    });
  });

  describe('Closed', () => {
    it('is closed as not pursuing when the plan was closed', () => {
      expect(
        derive({
          plan: {
            ...plan({ leadUserId: 7, closed: true }),
            closedBy: 7,
            closedAt: '2026-11-12T00:00:00.000Z',
          },
        }),
      ).toMatchObject({
        shownStage: 'closed',
        statusParts: {
          stage: 'closed',
          reason: 'not_pursuing',
          byUserId: 7,
          at: '2026-11-12T00:00:00.000Z',
        },
      });
    });

    it('is closed (archived) for a legacy archived row', () => {
      expect(
        derive({ opportunity: opp({ stage: 'archived' }) }).statusParts,
      ).toEqual({
        stage: 'closed',
        reason: 'archived',
        byUserId: null,
        at: null,
      });
    });

    it('wins over a release', () => {
      expect(
        derive({
          opportunity: opp({ stage: 'released' }),
          plan: plan({ closed: true, shipped: true }),
        }).shownStage,
      ).toBe('closed');
    });
  });

  describe('legacy ideas with no plan session', () => {
    it.each([
      ['new', 'accepted'],
      ['prioritised', 'accepted'],
      ['released', 'shipped'],
      ['archived', 'closed'],
    ] as const)('stage %s shows as %s', (stage, shown) => {
      expect(derive({ opportunity: opp({ stage }) }).shownStage).toBe(shown);
    });

    it('is planning once a Builder session was opened from it', () => {
      expect(
        derive({ legacySession: { buildStarted: false } }).statusParts,
      ).toMatchObject({ stage: 'planning', step: 'prd', leadUserId: null });
    });

    it('is building once that session has run a build', () => {
      expect(derive({ legacySession: { buildStarted: true } }).shownStage).toBe(
        'building',
      );
    });

    it('ignores a legacy session when a plan session exists', () => {
      expect(
        derive({ plan: plan(), legacySession: { buildStarted: true } })
          .shownStage,
      ).toBe('accepted');
    });
  });
});

describe('US-02: an approved design is not READY while the PRD is not ready', () => {
  it('reads the PRD step until the PRD is ready again', () => {
    expect(
      derive({
        plan: { ...plan({ designApproved: true }), planningStarted: true },
      }).statusParts,
    ).toMatchObject({ stage: 'planning', step: 'prd' });
    expect(
      derive({
        plan: {
          ...plan({ designApproved: true, prdReady: true }),
          planningStarted: true,
        },
      }).statusParts,
    ).toMatchObject({ stage: 'planning', step: 'ready' });
  });
});

describe('ideaStage (US-01): one stage word per idea', () => {
  it('a private draft is a Rough idea', () => {
    expect(deriveItemStage({ opportunity: null, plan: null }).ideaStage).toBe(
      'rough_idea',
    );
  });
  it('submitted and waiting for review is Drafted', () => {
    expect(
      derive({ opportunity: opp({ reviewState: 'pending' }) }).ideaStage,
    ).toBe('drafted');
  });
  it('accepted, and being planned, is Planning', () => {
    expect(derive({}).ideaStage).toBe('planning');
    expect(
      derive({ plan: { ...plan(), planningStarted: true } }).ideaStage,
    ).toBe('planning');
  });
  it('Plan is ready makes it Planned, with or without a builder', () => {
    const closed = { byUserId: 1, at: '2026-11-20T00:00:00.000Z' };
    expect(
      derive({
        plan: { ...plan(), planningStarted: true, planClosed: closed },
      }).ideaStage,
    ).toBe('planned');
    expect(
      derive({
        plan: {
          ...plan({ leadUserId: 9 }),
          planningStarted: true,
          planClosed: closed,
        },
      }).ideaStage,
    ).toBe('planned');
  });
  it('real work is Building: a run, a linked pull request, outside mode', () => {
    expect(
      derive({ plan: { ...plan({ buildStarted: true }) } }).ideaStage,
    ).toBe('building');
    expect(
      derive({
        plan: { ...plan(), planningStarted: true },
        build: {
          externalBuild: null,
          repos: [],
          openPrs: [{ number: 4, ci: 'passing' }],
          mergedPrs: 0,
          releasing: false,
          heldReason: null,
        },
      }).ideaStage,
    ).toBe('building');
    expect(
      derive({
        plan: { ...plan(), planningStarted: true, buildMode: 'outside' },
      }).ideaStage,
    ).toBe('building');
  });
  it('a person marking it released is Released', () => {
    expect(derive({ opportunity: opp({ stage: 'released' }) }).ideaStage).toBe(
      'released',
    );
  });
  it('declined, closed and archived are all Not pursuing', () => {
    expect(
      derive({ opportunity: opp({ reviewState: 'declined' }) }).ideaStage,
    ).toBe('not_pursuing');
    expect(derive({ plan: plan({ closed: true }) }).ideaStage).toBe(
      'not_pursuing',
    );
    expect(derive({ opportunity: opp({ stage: 'archived' }) }).ideaStage).toBe(
      'not_pursuing',
    );
  });
});

describe('applyStageOverride (a stage set by hand from the card)', () => {
  const base = deriveItemStage({
    opportunity: opp({ reviewState: 'accepted' }),
    plan: null,
    planning: null,
    prs: [],
    releases: [],
  } as unknown as ItemStageFacts);

  it('wins for ideaStage only; shownStage and the status line stay the facts', () => {
    const moved = applyStageOverride(base, 'released');
    expect(moved.ideaStage).toBe('released');
    expect(moved.shownStage).toBe(base.shownStage);
    expect(moved.statusParts).toBe(base.statusParts);
  });

  it('leaves the worked-out stage for Auto (null), rough_idea or junk', () => {
    expect(applyStageOverride(base, null)).toBe(base);
    expect(applyStageOverride(base, 'rough_idea')).toBe(base);
    expect(applyStageOverride(base, 'shipped')).toBe(base);
  });

  it('every settable stage is a board stage (not Rough idea), Archived included', () => {
    expect(MANUAL_IDEA_STAGES).toEqual([
      'drafted',
      'planning',
      'planned',
      'building',
      'released',
      'not_pursuing',
      'archived',
    ]);
    expect(isManualIdeaStage('archived')).toBe(true);
    expect(isManualIdeaStage('planned')).toBe(true);
    expect(isManualIdeaStage('rough_idea')).toBe(false);
  });
});
