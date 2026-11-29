import { BaseWithoutTenantEntity } from 'src/common/entity/base-without-tenant.entity';
import { Column, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * One chapter of an assistant's knowledge book (assistant book P2): Assistant → Chapters →
 * Chunks. The system builds and keeps the map; the author only adds content.
 *
 * `chatbotId` is the OWNER. A document filed under this chapter that another assistant also
 * answers from shows it there read-only, with this title ("Shared"). The title is embedded with
 * each of its chunks, so renaming a chapter means re-embedding them (not offered in P2).
 */
@Entity('kb_chapters')
@Index('idx_kb_chapters_chatbot_state', ['chatbotId', 'state', 'position'])
export class KbChapter extends BaseWithoutTenantEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid', name: 'chatbot_id', nullable: true })
  chatbotId?: string | null;

  /** In the document's language; checked to carry no personal details (K11). */
  @Column({ type: 'text' })
  title!: string;

  /** One sentence: "What this covers: …". */
  @Column({ type: 'text', default: '' })
  description!: string;

  /** Detected from the script (BCP-47 primary tag), since most sources have none set. */
  @Column({ type: 'varchar', length: 16, nullable: true })
  language?: string | null;

  @Column({ type: 'int', default: 0 })
  position!: number;

  /** `staged`: a live regroup's new map (P9), invisible to every read until the switch. */
  @Column({ type: 'varchar', length: 16, default: 'live' })
  state!: 'live' | 'archived' | 'staged';

  @Column({ type: 'int', name: 'created_by', nullable: true })
  createdBy?: number | null;
}
