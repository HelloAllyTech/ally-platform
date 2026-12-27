import { Injectable } from '@nestjs/common';
import { DataSource, Repository } from 'typeorm';
import { TrackEntrySource } from 'src/guide/enum/guide.enum';
import { TrackEnrollment } from '../entity/track-enrollment.entity';

@Injectable()
export class TrackEnrollmentRepository extends Repository<TrackEnrollment> {
  constructor(private readonly dataSource: DataSource) {
    super(TrackEnrollment, dataSource.createEntityManager());
  }

  async findByTrackAndUser(
    trackId: string,
    userId: number,
  ): Promise<TrackEnrollment | null> {
    return this.findOne({ where: { trackId, userId } });
  }

  /**
   * Clears course builders' preview enrolments (OPP-0818) and their progress:
   * one person's ("start over"), or everyone's when the course's structure
   * changed or it was published, so a preview never mixes with real learners.
   */
  async clearPreviews(trackId: string, onlyUserId?: number): Promise<number> {
    const previews = await this.find({
      where: {
        trackId,
        entrySource: TrackEntrySource.PREVIEW,
        ...(onlyUserId ? { userId: onlyUserId } : {}),
      },
      select: ['id'],
    });
    if (!previews.length) return 0;
    const ids = previews.map((p) => p.id);
    await this.dataSource.transaction(async (manager) => {
      await manager.query(
        `UPDATE track_item_progress SET "deletedAt" = now()
          WHERE "trackEnrollmentId" = ANY($1::uuid[]) AND "deletedAt" IS NULL`,
        [ids],
      );
      await manager.getRepository(TrackEnrollment).softDelete(ids);
    });
    return ids.length;
  }

  /**
   * Whether real learners are enrolled. A course builder's preview (OPP-0818)
   * does not count: it must not lock the course they are still building.
   */
  async existsForTrack(trackId: string): Promise<boolean> {
    return this.createQueryBuilder('enrollment')
      .where('enrollment.trackId = :trackId', { trackId })
      .andWhere(
        '(enrollment.entrySource IS NULL OR enrollment.entrySource <> :preview)',
        { preview: TrackEntrySource.PREVIEW },
      )
      .getExists();
  }
}
