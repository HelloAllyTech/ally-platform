import { Entity, Index, PrimaryColumn } from 'typeorm';

/** Which key points feed a chapter. Admin-only: never returned by a public route. */
@Entity('handbook_node_notes')
@Index('idx_handbook_node_notes_note', ['noteId'])
export class HandbookNodeNote {
  @PrimaryColumn({ name: 'node_id', type: 'uuid' })
  nodeId!: string;

  @PrimaryColumn({ name: 'note_id', type: 'uuid' })
  noteId!: string;
}
