import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { ManualPage } from '../entity/manual-page.entity';
import { ManualSyncDraft } from '../entity/manual-sync-draft.entity';
import { ManualSyncEvent } from '../entity/manual-sync-event.entity';
import { ManualWriteError } from '../type/manual.types';
import { pageLossRefusal } from '../util/manual-edit-guard.util';
import { ManualPageService } from './manual-page.service';

export type ApplyOutcome =
  | { ok: true; revisionId: string | null }
  | { ok: false; reason: string };

/**
 * Turns a draft into a page revision, through the one writer. The draft's passage is checked again against
 * the page as it is NOW (it may have changed since the draft was made), so an out-of-date draft is rejected
 * with a reason, never forced in. Every applied change is a `sync_agent` revision, one revert away.
 */
@Injectable()
export class ManualSyncApplyService {
  constructor(
    private readonly pageService: ManualPageService,
    @InjectRepository(ManualPage)
    private readonly pages: Repository<ManualPage>,
    @InjectRepository(ManualSyncDraft)
    private readonly drafts: Repository<ManualSyncDraft>,
    @InjectRepository(ManualSyncEvent)
    private readonly events: Repository<ManualSyncEvent>,
  ) {}

  /** Apply a draft that is still `shadow`. Records the result on the draft either way. */
  async apply(draftId: string): Promise<ApplyOutcome> {
    const draft = await this.drafts.findOne({ where: { id: draftId } });
    if (!draft) return { ok: false, reason: 'No such draft.' };
    if (draft.status !== 'shadow') {
      return { ok: false, reason: `This draft is already ${draft.status}.` };
    }
    const event = await this.events.findOne({ where: { id: draft.eventId } });
    const sha = event?.sha ?? '';
    const ref = sha.slice(0, 12);
    const reason =
      `Code change ${ref}: ${draft.reason || 'kept in step with the code'}`.slice(
        0,
        1_900,
      );
    try {
      const revisionId = await this.write(draft, ref, reason, sha);
      await this.drafts.update(draft.id, {
        status: 'applied',
        appliedRevisionId: revisionId,
        note: null,
      });
      return { ok: true, revisionId };
    } catch (error) {
      const message =
        error instanceof ManualWriteError
          ? error.message
          : ((error as Error)?.message ?? 'error');
      await this.drafts.update(draft.id, { status: 'rejected', note: message });
      return { ok: false, reason: message };
    }
  }

  async reject(draftId: string, note: string): Promise<boolean> {
    const result = await this.drafts.update(
      { id: draftId, status: 'shadow' },
      { status: 'rejected', note: note.slice(0, 500) || 'Rejected by staff.' },
    );
    return (result.affected ?? 0) > 0;
  }

  private async write(
    draft: ManualSyncDraft,
    ref: string,
    reason: string,
    sha: string,
  ): Promise<string | null> {
    const author = { kind: 'sync_agent' as const, ref, reason };
    const op = draft.op;
    if (op.type === 'new_page') {
      if (await this.pages.findOne({ where: { slug: draft.pageSlug } })) {
        throw new ManualWriteError(
          'invalid',
          'A page with that slug now exists.',
        );
      }
      const out = await this.pageService.write(
        {
          slug: draft.pageSlug,
          title: op.title,
          summary: op.summary,
          body: op.body,
          parentSlug: op.parentSlug,
          kind: 'page',
        },
        author,
      );
      await this.markSynced(draft.pageSlug, sha);
      return out.revision?.id ?? null;
    }
    const page = await this.pages.findOne({ where: { slug: draft.pageSlug } });
    if (!page) throw new ManualWriteError('not_found', 'The page is gone.');
    const anchor = op.type === 'replace' ? op.oldText : op.afterText;
    const first = page.body.indexOf(anchor);
    if (first < 0 || page.body.indexOf(anchor, first + 1) >= 0) {
      throw new ManualWriteError(
        'invalid',
        'The page changed since this draft was made (the passage is no longer there exactly once).',
      );
    }
    const next =
      op.type === 'replace'
        ? page.body.replace(anchor, () => op.newText)
        : page.body.replace(anchor, () => anchor + op.newText);
    const loss = pageLossRefusal(page.body, next);
    if (loss) throw new ManualWriteError('invalid', loss);
    const out = await this.pageService.write(
      { slug: draft.pageSlug, body: next },
      author,
    );
    await this.markSynced(draft.pageSlug, sha);
    return out.revision?.id ?? null;
  }

  private async markSynced(slug: string, sha: string): Promise<void> {
    if (!sha) return;
    await this.pages.update({ slug }, { syncedSha: sha.slice(0, 40) });
  }
}
