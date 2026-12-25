import { Inject, Injectable } from '@nestjs/common';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { FeatureToggleService } from 'src/authorization/service/feature-toggle.service';
import { LoggerService } from 'src/logger/logger.service';
import {
  PLAN_IMPORT_STORE,
  type PlanImportStorePort,
} from './plan-import.store';
import {
  PLAN_SOURCE_PORT,
  type PlanFile,
  type PlanSourcePort,
} from './plan-source';
import {
  PLAN_LIMITS,
  parsePlan,
  planLeftOutText,
  planNoteBody,
  planRef,
} from './plans.rules';

export interface PlanImportResult {
  copied: number;
  /** Files left out this time, each with why (the path only: never its words or its author). */
  skipped: { path: string; reason: string }[];
}

const NO_HUB_AUTHOR = 'Its author is not someone who can open the Product Hub.';
const TOO_LARGE = 'It is too large to be a plan.';

/**
 * Plans saved from Claude Code, copied in as notes (12-23, Sandeep).
 *
 * The `save-plan` skill pushes a plan file to the private repository's `plans` branch and nothing
 * more: the person saves it and forgets it. On the Hub agent's tick this reads that branch and
 * copies each file it has not seen in as a note from its author, marked as a plan
 * (`input = 'plan'`, `sourceRef = 'plan:<path>'`): the title and the Summary section. From there
 * it is a person's note in every way (the feed, withdrawing, the agent's batch read), except that
 * a plan meets the evidence bar by itself (generator.rules `draftProblem`).
 *
 * Code only: no model reads a plan here. A file is copied once, ever: changing or deleting it
 * later changes nothing in the Hub. A file that cannot be copied (no author, an author without the
 * Hub, too large) is left out and not read again until it changes. 12-25: its author is told once,
 * or a product owner when the author can't open the Hub or isn't known.
 *
 * Nothing here checks the toggle: its one caller is the generator's tick and Run now, which run
 * only with PRODUCT_HUB held by a product owner and the Hub agent on.
 */
@Injectable()
export class PlanImportService {
  private readonly logger = LoggerService.getInstance(PlanImportService.name);
  /** path → the content sha that was left out, so each tick does not fetch it again. */
  private readonly leftOut = new Map<string, string>();

  constructor(
    @Inject(PLAN_SOURCE_PORT) private readonly source: PlanSourcePort,
    @Inject(PLAN_IMPORT_STORE) private readonly store: PlanImportStorePort,
    private readonly toggles: FeatureToggleService,
  ) {}

  async importNew(): Promise<PlanImportResult> {
    const out: PlanImportResult = { copied: 0, skipped: [] };
    const files = await this.source.list();
    if (!files?.length) return out;
    const unseen = files.filter((f) => this.leftOut.get(f.path) !== f.sha);
    const done = await this.store.imported(unseen.map((f) => planRef(f.path)));
    const fresh = unseen
      .filter((f) => !done.has(planRef(f.path)))
      .slice(0, PLAN_LIMITS.IMPORT_BATCH);
    for (const file of fresh) {
      const left = await this.copy(file);
      if (left === null) out.copied += 1;
      else if (left.reason) {
        this.leftOut.set(file.path, file.sha);
        out.skipped.push({ path: file.path, reason: left.reason });
        await this.tell(file.path, left.reason, left.authorEmail);
      }
    }
    if (out.copied)
      this.logger.info(
        `[PRODUCT_HUB_PLANS] copied ${out.copied} saved plan(s) in as notes`,
      );
    for (const s of out.skipped)
      this.logger.warn(`[PRODUCT_HUB_PLANS] left out ${s.path}: ${s.reason}`);
    return out;
  }

  /**
   * Null when the plan was copied in, a reason when it is left out, and an empty reason when
   * another tick copied it first (nothing to count, nothing wrong).
   */
  private async copy(
    file: PlanFile,
  ): Promise<{ reason: string; authorEmail?: string } | null> {
    if (file.size > PLAN_LIMITS.FILE_MAX_BYTES) return { reason: TOO_LARGE };
    const parsed = parsePlan(await this.source.read(file), file.path);
    if (!parsed.ok)
      return { reason: parsed.problem, authorEmail: parsed.authorEmail };
    const authorUserId = await this.hubUser(parsed.plan.authorEmail);
    if (!authorUserId) return { reason: NO_HUB_AUTHOR };
    const inserted = await this.store.insert({
      authorUserId,
      body: planNoteBody(parsed.plan),
      sourceRef: planRef(file.path),
    });
    return inserted ? null : { reason: '' };
  }

  /** A failure to tell someone never stops the other plans. */
  private async tell(
    path: string,
    reason: string,
    authorEmail?: string,
  ): Promise<void> {
    try {
      const userId =
        (authorEmail ? await this.hubUser(authorEmail) : null) ??
        (await this.firstWithHub(await this.store.ownerIds()));
      if (userId)
        await this.store.tellLeftOut(userId, planLeftOutText(path, reason));
    } catch (e) {
      this.logger.warn(
        `[PRODUCT_HUB_PLANS] nobody told that ${path} was left out: ${(e as Error)?.message}`,
      );
    }
  }

  /** The user with this email who holds the Hub, if there is one. */
  private async hubUser(email: string): Promise<number | null> {
    return this.firstWithHub(await this.store.usersByEmail(email));
  }

  private async firstWithHub(ids: number[]): Promise<number | null> {
    for (const id of ids) {
      const ok = await this.toggles
        .hasToggle(id, FeatureToggleKey.PRODUCT_HUB)
        .catch(() => false);
      if (ok) return id;
    }
    return null;
  }
}
