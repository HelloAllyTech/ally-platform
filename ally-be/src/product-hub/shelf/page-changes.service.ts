import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { FeatureToggleService } from 'src/authorization/service/feature-toggle.service';
import { LoggerService } from 'src/logger/logger.service';
import { PASS_LIMITS } from '../needs-you/needs-you.constants';
import { OpportunitiesService } from '../opportunities/opportunities.service';
import { HubBetResultsService } from '../outcomes/bet-result.service';
import {
  GENERATED_DRAFT_DECISIONS,
  type GeneratedDraftDecisionPort,
} from '../owner-decisions/owner-decisions.hook';
import {
  OWNER_DECISION_STORE,
  type OwnerDecisionStorePort,
} from '../owner-decisions/owner-decisions.store';
import { PrdDocumentService } from '../prd-document/prd-document.service';
import { HubMetricsService } from './metrics.service';
import { changeBet, type BetChangeInput } from './page-changes.rules';
import {
  PAGE_CHANGE_STORE,
  type PageChangeRow,
  type PageChangeStorePort,
} from './page-changes.store';
import { SHELF } from './shelf.constants';

/**
 * 12-30 (owner): a builder changes the details of an approved PRD freely; when its users, goal,
 * metric or size change, it goes back to the product owner's shelf. The approved bet stays in force
 * until they say yes, and building does not stop. A product owner's own change needs nobody's yes.
 */
@Injectable()
export class HubPageChangesService {
  private readonly logger = LoggerService.getInstance(
    HubPageChangesService.name,
  );

  constructor(
    @Inject(PAGE_CHANGE_STORE) private readonly store: PageChangeStorePort,
    @Inject(OWNER_DECISION_STORE)
    private readonly decisions: Pick<OwnerDecisionStorePort, 'ownerIds'>,
    private readonly opportunities: OpportunitiesService,
    private readonly bets: HubBetResultsService,
    private readonly metrics: HubMetricsService,
    private readonly toggles: FeatureToggleService,
    private readonly prds: PrdDocumentService,
    /** A place came free (absent in older specs). */
    @Optional()
    @Inject(GENERATED_DRAFT_DECISIONS)
    private readonly generated?: Pick<GeneratedDraftDecisionPort, 'placeFree'>,
  ) {}

  async ask(userId: number, code: string, input: BetChangeInput) {
    const { facts, page, owner } = await this.building(userId, code);
    const out = changeBet(page, input, await this.metrics.current());
    if (typeof out === 'string') throw new BadRequestException(out);
    await this.store.add(
      facts.id,
      { ...out, before: page },
      userId,
      owner ? 'accepted' : 'waiting',
    );
    if (owner) await this.prds.betChanged(facts.ideaId, userId, page, out.page);
    this.logger.info(
      `[PRODUCT_HUB_SHELF] bet change code=${facts.code} by=${userId} parts=${out.changed.join(',')} waits=${!owner}`,
    );
    return this.opportunities.detail(userId, code);
  }

  async takeBack(userId: number, code: string) {
    const { facts } = await this.building(userId, code);
    if (!(await this.store.takeBack(facts.id)))
      throw new ConflictException('It was already decided.');
    this.generated?.placeFree?.();
    return this.opportunities.detail(userId, code);
  }

  async decide(
    userId: number,
    id: string,
    d: { yes: boolean; comment?: string },
  ) {
    if (
      !(await this.decisions.ownerIds()).includes(userId) ||
      !(await this.toggles.hasToggle(userId, FeatureToggleKey.PRODUCT_HUB))
    )
      throw new ForbiddenException('Only the product owner can do this.');
    const row = await this.store.one(id);
    if (!row) throw new NotFoundException('That change does not exist.');
    const comment = d.comment?.trim().slice(0, SHELF.COMMENT_MAX) || null;
    if (!(await this.store.decide(id, { yes: d.yes, userId, comment })))
      throw new ConflictException('It is no longer waiting for you.');
    if (d.yes)
      await this.prds.betChanged(row.ideaId, userId, row.before, row.page);
    await this.tell(row, userId, d.yes, comment);
    this.generated?.placeFree?.();
    this.logger.info(
      `[PRODUCT_HUB_SHELF] bet change decided id=${id} code=${row.code} by=${userId} yes=${d.yes}`,
    );
    return { status: d.yes ? 'accepted' : 'rejected' };
  }

  private async tell(
    row: PageChangeRow,
    userId: number,
    yes: boolean,
    comment: string | null,
  ) {
    if (row.askedBy == null || row.askedBy === userId) return;
    const text =
      `Your change to ${row.code} "${row.title}" was ${yes ? 'approved' : 'not approved, so the old bet stands'}.${comment ? ` ${comment}` : ''}`.slice(
        0,
        PASS_LIMITS.TEXT_MAX,
      );
    // The decision stands even when the update can't be written.
    await this.store
      .notify(row, userId, text)
      .catch((e) =>
        this.logger.warn(
          `[PRODUCT_HUB_SHELF] bet change update failed: ${(e as Error)?.message}`,
        ),
      );
  }

  /** The PRD, its bet in force, and whether this person decides; refused when it can't change. */
  private async building(userId: number, code: string) {
    const { facts, mayAct } = await this.opportunities.actor(userId, code);
    const owner = (await this.decisions.ownerIds()).includes(userId);
    if (!mayAct && !owner)
      throw new ForbiddenException(
        'Only its leader, or someone who updates the Roadmap, can change its bet.',
      );
    const page = (await this.bets.one(facts.id))?.bet.page;
    if (!page) throw new BadRequestException('This PRD has no bet to change.');
    if (facts.releasedAt)
      throw new ConflictException(
        'It is released, so its bet stays as it was approved.',
      );
    if (facts.archivedAt || facts.notPursuingAt)
      throw new ConflictException('Nobody is working on it. Reopen it first.');
    return { facts, page, owner };
  }
}
