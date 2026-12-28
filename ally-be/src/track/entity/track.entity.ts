import { TrackCourseLab } from '../type/course-file.type';
import { BaseWithoutTenantEntity } from 'src/common/entity/base-without-tenant.entity';
import {
  Column,
  DeleteDateColumn,
  Entity,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { TrackProgressionMode, TrackStatus } from '../type/track.type';
import { TrackLandingPage } from '../type/track-landing-page.type';
import { TrackGuideNotes } from '../type/track-guide-notes.type';

@Entity('tracks')
export class Track extends BaseWithoutTenantEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ nullable: true })
  title!: string;

  @Column({ type: 'text', nullable: true })
  description?: string | null;

  @Column({ nullable: true })
  coverImageUrl?: string;

  @Column({ enum: TrackStatus, default: TrackStatus.DRAFT })
  status!: TrackStatus;

  /** When the course first went live; set by TrackService.updateTrack, never cleared. */
  @Column({ type: 'timestamptz', nullable: true })
  firstPublishedAt?: Date | null;

  @Column({ default: false })
  isGlobal!: boolean;

  // Public view: when on, the course's share link (`/course/:id` on the learner
  // app) shows its outline to anyone, logged in or not. Off by default for
  // every course, old and new. It reveals the outline only — taking the course
  // still needs an account whose organisation and group the course is assigned
  // to (`assertTrackAvailable`). Served only while the course is ACTIVE.
  @Column({ default: false })
  isPublicView!: boolean;

  @Column({
    enum: TrackProgressionMode,
    default: TrackProgressionMode.SEQUENTIAL,
  })
  progressionMode!: TrackProgressionMode;

  @Column({ type: 'int', default: 0 })
  totalItems!: number;

  @Column({ type: 'int', nullable: true })
  estimatedDurationMinutes?: number;

  @Column({ nullable: true })
  createdBy?: number;

  @Column({ nullable: true })
  updatedBy?: number;

  @Column({ type: 'jsonb', nullable: true })
  translations?: Record<string, any>;

  // The competencies the author says this course teaches: a jsonb array of
  // `competencies.id` uuid strings, stored the same way as
  // `scenarios.competencyIds`. NULL = not tagged — Analytics → Course impact
  // then falls back to the competencies of the course's roleplay scenarios. An
  // empty selection is stored as NULL, never `[]` (a CHECK enforces it), so
  // "tagged" always means at least one id. See normaliseTrackCompetencyIds.
  @Column({ type: 'jsonb', nullable: true })
  competencyIds?: string[] | null;

  // The course's story-led landing page: hook, persona, first move, story arc,
  // outcomes, cast and the per-block switches, always stored as the full
  // normalised shape (`normaliseTrackLandingPage`). NULL = never set up, which
  // is every course until its author opts in. A non-empty `hero.hook` is what
  // turns story mode on for the public share link; without one the outline
  // renders exactly as before. Section ids inside it are not foreign keys — one
  // that no longer exists is ignored at read time — and `duplicateTrack`
  // re-points them at the copy's sections.
  @Column({ type: 'jsonb', nullable: true })
  landingPage?: TrackLandingPage | null;

  // The Ally guide's course layer: trainer notes and per-item tension
  // (plans/ally-guide/plan.md §7.5). Admin-only; never in a learner payload.
  @Column({ type: 'jsonb', nullable: true })
  guideNotes?: TrackGuideNotes | null;

  // Image Studio: the course's visual style (an id from
  // src/image-studio/constants/image-styles.constants.ts) and its style
  // example (a generated_images id), so every image generated inside the
  // course starts in one look. NULL = not chosen; generators use each slot's
  // default style.
  @Column({ type: 'varchar', length: 48, nullable: true })
  imageStyleId?: string | null;

  @Column({ type: 'uuid', nullable: true })
  imageStyleAnchorId?: string | null;

  // Course Lab: set when the course was loaded from a course file; keeps the
  // file's `lab:` notes so its checks can run again. Admin-only.
  @Column({ type: 'jsonb', nullable: true })
  courseLab?: TrackCourseLab | null;

  @DeleteDateColumn()
  deletedAt?: Date;
}
