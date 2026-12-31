import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';
import type { StorypotLedgerKind } from '../storypot.constants';

/** Every change to an organisation's credits, never edited afterwards. */
@Entity('storypot_credit_ledger')
@Index('IDX_storypot_credit_ledger_tenant_created', ['tenantId', 'createdAt'])
export class StorypotCreditLedger {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'tenant_id', type: 'uuid' })
  tenantId!: string;

  @Column({ type: 'varchar', length: 16 })
  kind!: StorypotLedgerKind;

  /** Change to the free balance: positive adds, negative takes. */
  @Column({ type: 'int' })
  amount!: number;

  @Column({ name: 'balance_after', type: 'int' })
  balanceAfter!: number;

  @Column({ type: 'varchar', length: 300 })
  note!: string;

  /** The video this entry belongs to, when there is one. */
  @Column({ name: 'video_id', type: 'uuid', nullable: true })
  videoId?: string | null;

  /** Who caused it: a team member, or Ally staff for a grant. Null for the system. */
  @Column({ name: 'actor_user_id', type: 'int', nullable: true })
  actorUserId?: number | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
