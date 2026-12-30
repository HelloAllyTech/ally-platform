/**
 * Roles and jobs (12-25, owner): people sit in roles, in order, and each job names the roles and
 * people who do it, in order. Pure rules, no I/O: who a job reaches is worked out here and
 * nowhere else.
 */

/** Filled in by the Hub per idea; nobody edits who they are. */
export const AUTO_HOLDERS = [
  'idea_owner',
  'opportunity_leader',
  /** Reopening only: whoever answers questions about the piece. */
  'answerers',
] as const;
export type AutoHolder = (typeof AUTO_HOLDERS)[number];

export type JobGroup = 'decides' | 'answers' | 'told' | 'settings';

/** Settings' own tabs (12-25). One job, `look_after_settings`, sees and changes all of them. */
export type SettingsTab = 'people' | 'opportunities' | 'agent';

export interface JobDef {
  key: string;
  group: JobGroup;
  /** Which Hub-filled roles this job may use. */
  autos: readonly AutoHolder[];
  /** Always on this job: they can't be taken off here. */
  locked?: readonly AutoHolder[];
}

/** Every job but the answering ones, which are one per piece (`answersJob`). */
const FIXED_JOBS = {
  // An agent's proposal has no idea owner or leader yet, so these two can't use them.
  decide_opportunity: { group: 'decides', autos: [] },
  pick_leader: {
    group: 'decides',
    autos: ['idea_owner', 'opportunity_leader'],
  },
  /**
   * 12-29 (owner): who changes what is on the Roadmap: its stage, details, archive, and sending it
   * to be built. Its leader always may. Choosing its leader is `pick_leader`.
   */
  update_roadmap: {
    group: 'decides',
    autos: ['idea_owner', 'opportunity_leader'],
    locked: ['opportunity_leader'],
  },
  reopen_piece: {
    group: 'decides',
    autos: ['idea_owner', 'opportunity_leader', 'answerers'],
  },
  own_agent_ideas: { group: 'decides', autos: [] },
  told_build: {
    group: 'told',
    autos: ['idea_owner', 'opportunity_leader'],
    locked: ['idea_owner', 'opportunity_leader'],
  },
  look_after_settings: { group: 'settings', autos: [] },
} as const satisfies Record<string, Omit<JobDef, 'key'>>;

export type FixedJob = keyof typeof FIXED_JOBS;

/** Who a check names to answer it, for that check only: a role or a person. */
export interface CheckAsk {
  askRoleId?: string | null;
  askUserId?: number | string | null;
}

const ANSWERS = 'answers_';
export const answersJob = (pieceKey: string): string => `${ANSWERS}${pieceKey}`;

const fixed = (key: FixedJob): JobDef => ({ key, ...FIXED_JOBS[key] });

/** Every job, in the order Settings shows them. */
export const jobDefs = (pieceKeys: readonly string[]): JobDef[] => [
  fixed('decide_opportunity'),
  fixed('pick_leader'),
  fixed('update_roadmap'),
  fixed('reopen_piece'),
  fixed('own_agent_ideas'),
  ...pieceKeys.map((k) => ({
    key: answersJob(k),
    group: 'answers' as const,
    autos: ['idea_owner', 'opportunity_leader'] as const,
  })),
  fixed('told_build'),
  fixed('look_after_settings'),
];

export interface HubRole {
  id: string;
  name: string;
  /** In order: the first is asked first. */
  userIds: number[];
}

export type JobHolder =
  | { kind: 'role'; roleId: string }
  | { kind: 'person'; userId: number }
  | { kind: 'auto'; auto: AutoHolder };

/** What fills the Hub's own roles for one idea. */
export interface JobFacts {
  ideaOwnerId?: number | null;
  leaderUserId?: number | null;
  /** The piece in question (reopening). */
  pieceKey?: string | null;
}

export interface JobPerson {
  userId: number;
  /** The Hub-filled role that brought them, or null for a role or a named person. */
  auto: AutoHolder | null;
}

/** The roles and jobs as saved, and who each job reaches. */
export class HubJobs {
  private readonly byId: ReadonlyMap<string, HubRole>;

  constructor(
    readonly roles: readonly HubRole[],
    readonly holders: ReadonlyMap<string, readonly JobHolder[]>,
  ) {
    this.byId = new Map(roles.map((r) => [r.id, r]));
  }

  /** Who does this job, in order, each person once. */
  people(job: string, facts: JobFacts = {}): JobPerson[] {
    const out: JobPerson[] = [];
    const add = (
      userId: number | null | undefined,
      auto: AutoHolder | null,
    ): void => {
      if (userId == null) return;
      const id = Number(userId);
      if (!out.some((p) => p.userId === id)) out.push({ userId: id, auto });
    };
    for (const h of this.holdersOf(job)) {
      if (h.kind === 'person') add(h.userId, null);
      else if (h.kind === 'role')
        this.byId.get(h.roleId)?.userIds.forEach((id) => add(id, null));
      else if (h.auto === 'idea_owner') add(facts.ideaOwnerId, 'idea_owner');
      else if (h.auto === 'opportunity_leader')
        add(facts.leaderUserId, 'opportunity_leader');
      else if (facts.pieceKey && job !== answersJob(facts.pieceKey))
        this.answerers(facts.pieceKey, facts).forEach((id) =>
          add(id, 'answerers'),
        );
    }
    return out;
  }

  ids(job: FixedJob, facts: JobFacts = {}): number[] {
    return this.people(job, facts).map((p) => p.userId);
  }

  /** Who answers questions about a piece, in the order they are asked. */
  answerers(pieceKey: string, facts: JobFacts = {}): number[] {
    return this.people(answersJob(pieceKey), facts).map((p) => p.userId);
  }

  /** Who a check names to answer it, in order; empty when it names nobody (or an empty role). */
  asked(check: CheckAsk): number[] {
    if (check.askRoleId) return this.byId.get(check.askRoleId)?.userIds ?? [];
    return check.askUserId == null ? [] : [Number(check.askUserId)];
  }

  /**
   * A piece nobody has set up yet: its idea's owner, then whoever decides opportunities. The
   * Roadmap, until Settings says who updates it: as before 12-29, the idea's owner, its leader and
   * whoever picks leaders.
   */
  holdersOf(job: string): readonly JobHolder[] {
    const saved = this.holders.get(job);
    if (!saved?.length && job === 'update_roadmap') {
      const autos: JobHolder[] = [
        { kind: 'auto', auto: 'opportunity_leader' },
        { kind: 'auto', auto: 'idea_owner' },
      ];
      return [
        ...autos,
        ...(this.holders.get('pick_leader') ?? []).filter(
          (h) => !autos.some((a) => sameHolder(a, h)),
        ),
      ];
    }
    if (saved?.length || !job.startsWith(ANSWERS)) return saved ?? [];
    return [
      { kind: 'auto', auto: 'idea_owner' },
      ...(this.holders.get('decide_opportunity') ?? []),
    ];
  }

  /**
   * Whether anyone would do this job: a Hub-filled role, a named person or a role with people.
   * The opportunity's leader alone isn't enough: there may be none yet.
   */
  covered(job: string): boolean {
    return this.holdersOf(job).some((h) =>
      h.kind === 'role'
        ? (this.byId.get(h.roleId)?.userIds.length ?? 0) > 0
        : h.kind === 'person' || h.auto !== 'opportunity_leader',
    );
  }

  /** The jobs that name this role. */
  jobsOf(roleId: string): string[] {
    return [...this.holders]
      .filter(([, hs]) =>
        hs.some((h) => h.kind === 'role' && h.roleId === roleId),
      )
      .map(([job]) => job);
  }
}

export const sameHolder = (a: JobHolder, b: JobHolder): boolean =>
  JSON.stringify(holderKey(a)) === JSON.stringify(holderKey(b));

const holderKey = (h: JobHolder) =>
  h.kind === 'role'
    ? ['role', h.roleId]
    : h.kind === 'person'
      ? ['person', h.userId]
      : ['auto', h.auto];

/** The next person to ask: the first on the list who hasn't been and can be. */
export const nextToAsk = (
  order: readonly number[],
  asked: ReadonlySet<number>,
  can: ReadonlySet<number>,
): number | null => order.find((id) => !asked.has(id) && can.has(id)) ?? null;
