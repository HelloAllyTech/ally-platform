import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Optional,
} from '@nestjs/common';
import { LoggerService } from 'src/logger/logger.service';
import { PrdDocumentService } from '../prd-document/prd-document.service';
import { OPPORTUNITY_LIMITS } from './opportunities.constants';
import { OpportunitiesService } from './opportunities.service';
import {
  OPPORTUNITY_STORE,
  type OpportunityFacts,
  type OpportunityStorePort,
} from './opportunities.store';
import {
  HUB_BUILDER,
  type HubBuildState,
  type HubBuilderPort,
} from './opportunity-builder.port';
import { bornStage, type HubStage } from './opportunity-stage.rules';

const NO_RIGHTS =
  "Only this Opportunity's owner, its leader or the person who chooses leaders can send it to Builder.";
const NO_BUILDER =
  'Builder is not available for your account. It needs the Builder feature toggle and the Builder edit permission.';
const NOT_ACCEPTED = 'Accept it for building first.';
const RACE = 'Someone sent it to Builder just now. Look again.';

/** The stages from which an Opportunity may be sent: accepted, or moved to Building by hand. */
const SENDABLE: readonly HubStage[] = ['accepted', 'building'];

/** The hand-off's size cap: Builder bounds it again (`boundHandoff`). */
export const HUB_HANDOFF_MAX = 60_000;

/**
 * What Builder reads first, above the PRD: where it came from and what the leader chose. The PRD
 * is the Hub's latest version as Markdown, the same text "Copy for Claude Code" gives.
 */
export function hubHandoff(input: {
  code: string;
  title: string;
  repos: string[];
  leader: string | null;
  prd: string;
}): string {
  const head = [
    `## ${input.code}: handed over from the Product Hub`,
    `This Opportunity was interviewed in the Product Hub until every section of its PRD was ` +
      `settled, then accepted for building${input.leader ? ` (leader: ${input.leader})` : ''}. ` +
      `The PRD below is what the team agreed. Plan and design against it; where it is silent, ` +
      `ask rather than assume.`,
    `**Repos the leader chose:** ${input.repos.join(', ')}`,
  ].join('\n\n');
  const body = `${head}\n\n---\n\n${input.prd.trim()}`;
  return body.length > HUB_HANDOFF_MAX
    ? `${body.slice(0, HUB_HANDOFF_MAX - 1)}…`
    : body;
}

/**
 * The repos the dialog ticks first, read from the PRD: a repo it names, or words that only
 * one repo's work uses. ally-be is ticked whenever anything is, since every Hub feature stores
 * something. The leader confirms or changes the ticks; nothing is sent on a guess.
 */
const REPO_SIGNALS: Record<string, RegExp> = {
  'ally-be': /\bally-be\b|\b(api|endpoint|backend|database|migration|table)\b/i,
  'ally-web':
    /\bally-web\b|\b(admin|dashboard|helpline|web page|screen|panel|console)\b/i,
  'ally-mobile':
    /\bally-mobile\b|\b(mobile app|ios|android|phone app|flutter)\b/i,
  'ally-ai-learn':
    /\bally-ai-learn\b|\b(voice agent|roleplay agent|livekit|simulated client)\b/i,
  'ally-ai': /\bally-ai\b(?!-)|\b(transcription|nudges?|weaviate)\b/i,
};

export function proposeRepos(prd: string, known: string[]): string[] {
  const hits = known.filter((r) => REPO_SIGNALS[r]?.test(prd));
  if (hits.length && known.includes('ally-be') && !hits.includes('ally-be'))
    hits.unshift('ally-be');
  return hits;
}

/** The first message Builder's interview gets: the person sends it from Builder's page. */
export const hubOpeningMessage = (code: string, title: string) =>
  `Build ${code} "${title}" from the Product Hub PRD in the hand-off. Start with the plan.`;

/**
 * "Send to Builder" (12-15): an accepted Hub-born Opportunity becomes a Builder session that
 * carries its PRD and the repos the leader chose, linked back to the Opportunity. Builder then
 * plans, designs (a person approves the design) and builds exactly as it does for any session;
 * prod's autonomy keeps a person merging. Idempotent: a linked Opportunity returns its session.
 */
@Injectable()
export class OpportunityBuilderService {
  private readonly logger = LoggerService.getInstance(
    OpportunityBuilderService.name,
  );

  constructor(
    private readonly opportunities: OpportunitiesService,
    @Inject(OPPORTUNITY_STORE) private readonly store: OpportunityStorePort,
    @Inject(HUB_BUILDER) private readonly builder: HubBuilderPort,
    @Optional() private readonly prdDocs?: PrdDocumentService,
  ) {}

  /** What the Send to Builder dialog offers: Builder's repos, and whether I may send. */
  async options(userId: number, code: string) {
    const { facts, mayAct } = await this.opportunities.actor(userId, code);
    const repos = this.builder.repos();
    const prd = await this.prdMarkdown(userId, code, facts.words).catch(
      () => facts.words ?? '',
    );
    return {
      repos,
      /** Ticked first: what the PRD's text points at. */
      proposed: proposeRepos(
        prd,
        repos.map((r) => r.repo),
      ),
      mayBuild: mayAct && (await this.builder.mayBuild(userId)),
      linked: facts.builderSessionId ?? null,
    };
  }

  async send(userId: number, code: string, reposAsked: unknown) {
    const { facts, mayAct } = await this.opportunities.actor(userId, code);
    if (!mayAct) throw new ForbiddenException(NO_RIGHTS);
    if (facts.builderSessionId) {
      return {
        sessionId: facts.builderSessionId,
        created: false,
        openingMessage: null,
      };
    }
    if (!(await this.builder.mayBuild(userId)))
      throw new ForbiddenException(NO_BUILDER);
    if (facts.archivedAt || facts.notPursuingAt)
      throw new ConflictException('Reopen it first.');
    if (!SENDABLE.includes(bornStage(facts)))
      throw new ConflictException(NOT_ACCEPTED);
    const repos = this.cleanRepos(reposAsked);

    const names = await this.store.names(
      [facts.leaderUserId].filter((x): x is number => x != null),
    );
    const leader = facts.leaderUserId
      ? (names.get(facts.leaderUserId) ?? null)
      : null;
    const prd = await this.prdMarkdown(userId, code, facts.words);
    const sessionId = await this.builder.open(userId, {
      title: `${facts.code} · ${facts.title}`.slice(0, 120),
      handoff: hubHandoff({
        code: facts.code,
        title: facts.title,
        repos,
        leader,
        prd,
      }),
      ref: facts.code,
      repos,
    });

    const claimed = await this.store.applyChange({
      opportunityId: facts.id,
      ideaId: facts.ideaId,
      by: userId,
      patch: {
        builderSessionId: sessionId,
        builderSentAt: new Date(),
        builderSentBy: userId,
      },
      unlinkedBuilder: true,
      event: { kind: 'sent_to_builder', detail: { sessionId, repos } },
    });
    if (!claimed) {
      // Two presses raced: the winner's session stands, ours is archived (never deleted).
      await this.builder.archive(sessionId, userId).catch(() => undefined);
      throw new ConflictException(RACE);
    }
    this.logger.info(
      `[PRODUCT_HUB_OPPORTUNITY] code=${facts.code} sent_to_builder session=${sessionId} by=${userId}`,
    );
    await this.tell(facts, userId);
    return {
      sessionId,
      created: true,
      openingMessage: hubOpeningMessage(facts.code, facts.title),
    };
  }

  /** The build state of these sessions, for the board and the Opportunity page. */
  states(sessionIds: string[]) {
    return this.builder.states(sessionIds).catch((e) => {
      this.logger.warn(
        `[PRODUCT_HUB_OPPORTUNITY] build state unavailable: ${(e as Error)?.message}`,
      );
      return new Map<string, HubBuildState>();
    });
  }

  private cleanRepos(asked: unknown): string[] {
    const known = new Set(this.builder.repos().map((r) => r.repo));
    const list = Array.isArray(asked)
      ? [...new Set(asked.map((r) => String(r).trim()).filter(Boolean))]
      : [];
    if (!list.length)
      throw new BadRequestException('Pick at least one repo to build in.');
    const unknown = list.filter((r) => !known.has(r));
    if (unknown.length)
      throw new BadRequestException(
        `Not repos Builder can work in: ${unknown.join(', ')}`,
      );
    return list;
  }

  /** The PRD's latest version as Markdown; the pieces' PRD when no version is written yet. */
  private async prdMarkdown(
    userId: number,
    code: string,
    words?: string | null,
  ): Promise<string> {
    const written = await this.prdDocs
      ?.markdown(userId, code)
      .then((d) => d.markdown)
      .catch(() => null);
    if (written?.trim()) return written;
    // No PRD version written (a New Opportunity made by hand, or an older one): the pieces' PRD
    // and the idea's own words, which hold a hand-made one's problem and scope.
    const pieces = (await this.opportunities.prdText(userId, code)).markdown;
    return words?.trim()
      ? `${pieces.trim()}\n\n## In its owner's words\n\n${words.trim()}`
      : pieces;
  }

  /** The leader, the idea's owner and the people Settings names are told (never the sender). */
  private async tell(facts: OpportunityFacts, by: number) {
    const settings = await this.store.leaderSettings().catch(() => null);
    const to = new Set<number>(
      [
        facts.leaderUserId,
        facts.ownerUserId,
        ...(settings?.buildWatcherUserIds ?? []),
      ]
        .filter((x): x is number => x != null)
        .map(Number),
    );
    to.delete(by);
    const text =
      `${facts.code} "${facts.title}" was accepted and sent to Builder. It plans and designs ` +
      `from the PRD, then builds once a person approves the design.`;
    for (const userId of to) {
      // Rule 9: only people who hold the Hub get a Hub update.
      if (!(await this.opportunities.holdsHub(userId).catch(() => false)))
        continue;
      await this.store
        .notify({
          userId,
          kind: 'building',
          ideaId: facts.ideaId,
          questionId: null,
          actorUserId: by,
          opportunityId: facts.id,
          text: text.slice(0, OPPORTUNITY_LIMITS.TEXT_MAX),
        })
        .catch((e) =>
          this.logger.warn(
            `[PRODUCT_HUB_OPPORTUNITY] build update to ${userId} failed: ${(e as Error)?.message}`,
          ),
        );
    }
  }
}
