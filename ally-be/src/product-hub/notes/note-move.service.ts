import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { FeatureToggleService } from 'src/authorization/service/feature-toggle.service';
import { LoggerService } from 'src/logger/logger.service';
import { OpportunitiesService } from '../opportunities/opportunities.service';
import { NOTE_MOVE_STORE, type NoteMoveStorePort } from './note-move.store';
import { NOTES_STORE, type NotesStorePort } from './notes.store';

/**
 * 12-28 (owner): someone asks a product owner for their old Roadmap idea, and the owner moves it
 * from its note straight to To build, with its PRD and its number, without waiting for the Hub
 * agent. Product owners only, checked here and not only by hiding the button. The old Roadmap's own
 * item is read and never changed.
 */
@Injectable()
export class NoteMoveService {
  private readonly logger = LoggerService.getInstance(NoteMoveService.name);

  constructor(
    @Inject(NOTES_STORE) private readonly notes: NotesStorePort,
    @Inject(NOTE_MOVE_STORE) private readonly store: NoteMoveStorePort,
    private readonly opportunities: OpportunitiesService,
    private readonly toggles: FeatureToggleService,
  ) {}

  async move(userId: number, noteId: string, leaderUserId: number) {
    const hub = await this.toggles
      .hasToggle(userId, FeatureToggleKey.PRODUCT_HUB)
      .catch(() => false);
    const { ownerIds } = await this.notes.hubSettings();
    if (!hub || !ownerIds.includes(userId)) throw new ForbiddenException();
    const note = await this.notes.note(noteId);
    if (!note || note.withdrawnAt)
      throw new NotFoundException("We couldn't find that note.");
    if (!note.oldRoadmapCode)
      throw new BadRequestException(
        'Only an idea from the old Roadmap can be moved.',
      );
    if (!(await this.opportunities.mayLead(leaderUserId)))
      throw new BadRequestException(
        "That person can't lead it. Choose someone from the list.",
      );
    const item = await this.store.item(note.oldRoadmapCode);
    if (!item)
      throw new BadRequestException(
        `${note.oldRoadmapCode} isn't an idea on the old Roadmap any more.`,
      );
    const made = await this.store.move({
      noteId,
      item,
      by: userId,
      leaderUserId,
    });
    if (!made)
      throw new ConflictException(
        `${note.oldRoadmapCode} is already on the Roadmap.`,
      );
    this.logger.info(
      `[PRODUCT_HUB_NOTE_MOVE] note=${noteId} code=${made.code} leader=${leaderUserId} by=${userId}`,
    );
    return { code: made.code };
  }
}
