import { Column, Entity, PrimaryColumn } from 'typeorm';
import { BaseWithoutTenantEntity } from 'src/common/entity/base-without-tenant.entity';

/**
 * The Product Hub's singleton settings row (id = 1, CHECK in the migration). Platform-wide: one
 * Hub for all of Ally, so no tenantId.
 */
@Entity('product_hub_settings')
export class ProductHubSettings extends BaseWithoutTenantEntity {
  @PrimaryColumn({ type: 'int', default: 1 })
  id!: number;

  /** Owns agent-created ideas and holds the decisions Settings sends to the product owner. */
  @Column({ type: 'int', nullable: true })
  productOwnerUserId?: number | null;

  /** On: the product owner assigns every new Opportunity's leader instead of the idea owner. */
  @Column({ type: 'boolean', default: false })
  ownerAssignsLeaders!: boolean;

  /** Working days before a passed question or waiting decision gets its one nudge (PRD §7.3). */
  @Column({ type: 'int', default: 2 })
  reminderWorkingDays!: number;

  /**
   * Chunk 10f: on, every composer message goes through the composer agent; off (the default),
   * the composer keeps the simple rule. Turned on once the agent's eval passes.
   */
  @Column({ type: 'boolean', default: false })
  composerAgent!: boolean;

  /**
   * Chunk 10l: on, Home's front door may read a message as "something's broken" and file it as a
   * bug through the sidebar's bug-reports service (never as a Hub idea); off (the default), the
   * front door reads ideas, questions and requests only. Turned on once the classifier eval passes.
   */
  @Column({ type: 'boolean', default: false })
  composerReportsBugs!: boolean;

  /**
   * Chunk 10o: on (the default), an interview's deep pass may search the web for outside facts,
   * at most three searches a run, each billed to the run. Off, research reads Ally's own sources.
   */
  @Column({ type: 'boolean', default: true })
  researchWebSearch!: boolean;

  /**
   * 12-15: told when an Opportunity is sent to Builder, besides its leader and its idea's owner
   * (Sandeep's list: "approved opportunities go to …").
   */
  @Column({ type: 'int', array: true, default: () => "'{}'" })
  buildWatcherUserIds!: number[];

  /**
   * 12-15 (HP11): the product owners who decide manual Opportunities. Any of them may accept or
   * reject; the first decision settles it. Empty: the product owner above decides alone.
   */
  @Column({ type: 'int', array: true, default: () => "'{}'" })
  decisionOwnerUserIds!: number[];

  /**
   * Chunk 13g: Settings › Hub agent, the weekly generator's values. `{}` reads as every default
   * (off); `hubAgentSettings` in generator.rules.ts fills and checks them.
   */
  @Column({ type: 'jsonb', default: () => `'{}'::jsonb` })
  hubAgent!: Record<string, unknown>;

  /**
   * 12-17: Settings › Models, the model for each Hub role (`drafter`, `critic`, `backup`) from
   * the Language Models catalog. `{}` reads as today's models (`HUB_MODEL_DEFAULTS`); a prompt's
   * own model in the Skills Store still wins for that one step.
   */
  @Column({ type: 'jsonb', default: () => `'{}'::jsonb` })
  models!: Record<string, unknown>;

  /** 12-25: only proposals accepted from here on are followed to their outcome. */
  @Column({ type: 'timestamptz', default: () => 'now()' })
  outcomesSince!: Date;

  /** 12-30: when the agent next looks for organisations to add to the watch list. */
  @Column({ type: 'timestamptz', nullable: true })
  watchSuggestAt?: Date | null;

  /** 12-30: how many PRDs to keep waiting on `shelfPlacesOn`, when someone asked for more that day. */
  @Column({ type: 'int', nullable: true })
  shelfPlaces?: number | null;

  @Column({ type: 'date', nullable: true })
  shelfPlacesOn?: string | null;

  @Column({ type: 'int', nullable: true })
  updatedBy?: number | null;
}
