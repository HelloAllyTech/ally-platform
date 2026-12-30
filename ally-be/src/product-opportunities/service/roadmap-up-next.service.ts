import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { BuilderSessionService } from 'src/builder/service/builder-session.service';
import { BuilderNowService } from 'src/builder/service/builder-now.service';
import { BuilderHistoryService } from 'src/builder/service/builder-history.service';
import { BuilderLiveService } from 'src/builder/service/builder-live.service';
import { RoadmapOpportunityRepository } from '../repository/roadmap-opportunity.repository';

export interface UpNextItem {
  id: string;
  code: string;
  /** The description's first line: what the person reads to decide. */
  title: string;
  description: string;
  queueRank: number | null;
  voterCount: number;
  effort: string | null;
  productGoal: string | null;
  goalsHelped: number;
  goalsAssessed: number;
  successMetric: string | null;
  /** The copilot's one-line case, when the opportunity was filed with a brief. */
  assessment: string | null;
}

export interface UpNextResponse {
  items: UpNextItem[];
  inProgress: number;
  limit: number;
  /**
   * Always true: ideas are planned and built from the Roadmap, so `items` is always empty and the
   * Builder agent tab says where to go instead of "nothing prioritised".
   */
  fromRoadmap?: boolean;
}

/**
 * The Builder tab's Up next: the top of the prioritised roadmap, one Start
 * away from Builder.
 *
 * Lives with the roadmap because the roadmap owns opportunities and already
 * depends on Builder; Builder never imports the roadmap. Picking is a
 * two-way door, so Start is one press and Put back undoes it — but the
 * person's limit is enforced here, never silently queued past.
 */
@Injectable()
export class RoadmapUpNextService {
  constructor(
    private readonly opportunityRepository: RoadmapOpportunityRepository,
    private readonly builderSessionService: BuilderSessionService,
    private readonly nowService: BuilderNowService,
    private readonly historyService: BuilderHistoryService,
    private readonly liveService: BuilderLiveService,
  ) {}

  /**
   * Ideas are planned and built from the Roadmap (US-33): once an idea's plan is ready an Owner
   * assigns a builder, from the idea page. Up next offers nothing that would skip that.
   */
  async upNext(): Promise<UpNextResponse> {
    return {
      items: [],
      ...(await this.nowService.inProgressCount()),
      fromRoadmap: true,
    };
  }

  /** Refused: an idea's build starts from its page on the Roadmap, not from here. */
  async start(): Promise<never> {
    throw new ConflictException(
      'Ideas are planned and built from the Roadmap now: open the idea there. Its builder starts the build once the plan is ready.',
    );
  }

  /**
   * Cancel an interview nobody has answered anything in, and return its
   * opportunity to the prioritised roadmap. Anything further along has
   * decisions in it worth keeping, so it is cancelled from its own page.
   */
  async putBack(
    userId: number,
    sessionId: string,
  ): Promise<{ ok: true; opportunityId: string | null }> {
    const { sessions } = await this.nowService.now();
    const session = sessions.find((entry) => entry.id === sessionId);
    if (!session) {
      throw new NotFoundException('That session is not in progress.');
    }
    if (!session.putBackEligible) {
      throw new ConflictException(
        "Only an interview you haven't answered anything in can be put back. Cancel this one from its session page.",
      );
    }

    await this.builderSessionService.cancelSession(sessionId, userId);
    const opportunity = await this.opportunityRepository.findOne({
      where: { builderSessionId: sessionId },
    });
    if (opportunity) {
      await this.opportunityRepository.update(
        { id: opportunity.id },
        {
          builderSessionId: null,
          updatedBy: userId,
        },
      );
    }
    await this.historyService.record({
      entryType: 'putback',
      sessionId,
      sessionTitle: session.title.slice(0, 200),
      prompt: `Put back ${session.code ?? session.title}`,
      chosenLabel: opportunity
        ? 'Put back on the roadmap'
        : 'Closed (not from the roadmap)',
      surface: 'now',
      actorUserId: userId,
      decidedAt: new Date(),
      appliedAt: new Date(),
    });
    this.liveService.changed('sessionsChanged', 'decisionsChanged');
    return { ok: true, opportunityId: opportunity?.id ?? null };
  }
}
