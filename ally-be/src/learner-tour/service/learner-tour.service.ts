import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { LearnerTourView } from '../entity/learner-tour-view.entity';
import { LEARNER_TOUR_KEYS } from '../constants/learner-tour.constants';

export interface LearnerToursView {
  /** Tours this learner has seen or skipped. */
  seen: string[];
}

@Injectable()
export class LearnerTourService {
  constructor(
    @InjectRepository(LearnerTourView)
    private readonly views: Repository<LearnerTourView>,
  ) {}

  async seen(userId: number): Promise<LearnerToursView> {
    const rows = await this.views.find({
      where: { userId },
      select: ['tourKey'],
    });
    // A key a later release dropped is not a tour any more.
    const seen = rows
      .map((row) => row.tourKey)
      .filter((key) => LEARNER_TOUR_KEYS.includes(key));
    return { seen: [...new Set(seen)].sort() };
  }

  /** Seen or skipped: either way it is not shown again. Safe to repeat. */
  async markSeen(userId: number, tourKey: string): Promise<LearnerToursView> {
    await this.views
      .createQueryBuilder()
      .insert()
      .into(LearnerTourView)
      .values({ userId, tourKey })
      .orIgnore()
      .execute();
    return this.seen(userId);
  }

  /** "Replay the tours": every tour shows again, the next time it applies. */
  async reset(userId: number): Promise<LearnerToursView> {
    await this.views.delete({ userId });
    return { seen: [] };
  }
}
