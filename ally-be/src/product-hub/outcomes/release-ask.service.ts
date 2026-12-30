import {
  ConflictException,
  Inject,
  Injectable,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { CodeToolsService } from 'src/builder/service/code-tools.service';
import { LoggerService } from 'src/logger/logger.service';
import {
  DecisionCardRetry,
  DecisionCardsService,
} from '../decision-cards/decision-cards.service';
import type { DecisionCardRow } from '../decision-cards/decision-cards.store';
import {
  HUB_BUILDER,
  type HubBuilderPort,
} from '../opportunities/opportunity-builder.port';
import { OpportunityLifecycleService } from '../opportunities/opportunity-lifecycle.service';
import {
  askNow,
  builtByBuilder,
  byCode,
  RELEASE_ASK,
  RELEASE_SOURCE,
  releaseCard,
  releaseOfRef,
} from './release-ask.rules';
import {
  RELEASE_ASK_STORE,
  type ReleaseAskStorePort,
} from './release-ask.store';

/**
 * 12-30 (owner): asks a PRD's builder "Is it live?" once its code has merged and nobody moved it,
 * since a result needs a true release day. Their yes marks it released; nothing does so by itself.
 * Its code is what Builder merged, or a merged pull request with the PRD's code in the title.
 */
@Injectable()
export class HubReleaseAskService implements OnModuleInit {
  private readonly logger = LoggerService.getInstance(
    HubReleaseAskService.name,
  );
  private lastRun = 0;

  constructor(
    @Inject(RELEASE_ASK_STORE) private readonly store: ReleaseAskStorePort,
    private readonly cards: DecisionCardsService,
    private readonly lifecycle: OpportunityLifecycleService,
    @Optional()
    @Inject(HUB_BUILDER)
    private readonly builder?: Pick<HubBuilderPort, 'states'>,
    @Optional()
    @Inject(CodeToolsService)
    private readonly code?: Pick<CodeToolsService, 'mergedPullsTitled'>,
  ) {}

  onModuleInit(): void {
    this.cards.registerResume(RELEASE_SOURCE, (card) => this.answered(card), {
      reopenable: false,
    });
  }

  /** On the Hub agent's tick, once an hour at most. */
  async advance(now: Date): Promise<void> {
    if (+now - this.lastRun < RELEASE_ASK.EVERY_MS) return;
    this.lastRun = +now;
    for (const ref of await this.store.stale())
      await this.cards.withdraw(RELEASE_SOURCE, ref);
    const building = await this.store.building();
    if (!building.length) return;
    const [named, builds] = await Promise.all([
      this.named(),
      this.builds(building.map((f) => f.builderSessionId)),
    ]);
    for (const f of building) {
      const built = builtByBuilder(
        builds.get(f.builderSessionId ?? '')?.prs ?? [],
      );
      if (!built) continue;
      const own = named.get(f.code.toUpperCase()) ?? [];
      const pulls = [
        ...own,
        ...built.filter((b) => !own.some((p) => p.url === b.url)),
      ];
      if (!askNow(f, pulls, now)) continue;
      try {
        await this.cards.post(releaseCard(f, pulls));
      } catch (e) {
        this.logger.warn(
          `[PRODUCT_HUB_OUTCOME] "Is it live?" not asked code=${f.code}: ${(e as Error)?.message}`,
        );
      }
    }
  }

  /** Merged pull requests by the PRD they name; none when GitHub can't say. */
  private async named() {
    const pulls = await this.code
      ?.mergedPullsTitled('OPP', RELEASE_ASK.LOOK_BACK_DAYS)
      .catch(() => null);
    return byCode(
      (pulls ?? []).map((p) => ({ ...p, mergedAt: new Date(p.mergedAt) })),
    );
  }

  private async builds(ids: (string | null)[]) {
    const wanted = ids.filter((x): x is string => !!x);
    const none: Awaited<ReturnType<HubBuilderPort['states']>> = new Map();
    if (!wanted.length || !this.builder) return none;
    return this.builder.states(wanted).catch(() => none);
  }

  private async answered(card: DecisionCardRow): Promise<void> {
    if (card.answer?.optionKey !== 'live') return;
    const code = await this.store.code(releaseOfRef(card.externalRef));
    if (!code) return;
    try {
      await this.lifecycle.markReleased(
        card.answeredBy ?? card.recipientUserId,
        code,
      );
    } catch (e) {
      // Released or closed meanwhile: there is nothing left to do.
      if (e instanceof ConflictException) return;
      throw new DecisionCardRetry(
        (e as Error)?.message || "It couldn't be marked released. Try again.",
      );
    }
  }
}
