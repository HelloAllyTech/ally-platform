import { Injectable, OnModuleInit } from '@nestjs/common';
import { scheduledTaskRegistry } from '../../scheduler/registry/scheduled-task.registry';
import { PlanStageService } from './plan-stage.service';
import { PlanIdeaService } from './plan-idea.service';
import { PlanLeadService } from './plan-lead.service';

/**
 * The plan flow's clocks. Every job is a no-op while planning is switched off.
 *
 * - 15 min: stage reconcile, so a build finishing or a release landing moves
 *   the plan without anyone opening it.
 * - daily: draft expiry (archive 30 / purge 90), lead nudges and auto-release.
 * - daily: idle plan-interview claims freed after PLAN_CLAIM_IDLE_DAYS (US-27; Roadmap on).
 *
 * The outcome-review sweep and the weekly signal scout are no longer scheduled: the routes
 * that read what they produce (outcomes, signals) went with the old Product Roadmap, so
 * their model calls had no consumer. Re-register them if a reader comes back.
 */
@Injectable()
export class PlanSchedulerRegistrationService implements OnModuleInit {
  constructor(
    private readonly stage: PlanStageService,
    private readonly ideas: PlanIdeaService,
    private readonly leads: PlanLeadService,
  ) {}

  onModuleInit(): void {
    scheduledTaskRegistry.register(
      '15min',
      'plan-stage-reconcile',
      async () => {
        await this.stage.reconcile();
      },
    );
    scheduledTaskRegistry.register('daily', 'plan-daily', async () => {
      await this.ideas.sweepExpiry();
      await this.leads.sweepLeads();
    });
    // US-27: free plan interviews whose holder went quiet. Its own job: it runs while the
    // Roadmap is on even with the old planning flag off, and a failure above must not skip it.
    scheduledTaskRegistry.register('daily', 'plan-claim-idle', async () => {
      await this.leads.sweepIdleClaims();
    });
  }
}
