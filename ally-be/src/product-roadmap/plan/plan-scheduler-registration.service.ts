import { Injectable, OnModuleInit } from '@nestjs/common';
import { scheduledTaskRegistry } from '../../scheduler/registry/scheduled-task.registry';
import { PlanStageService } from './plan-stage.service';
import { PlanIdeaService } from './plan-idea.service';
import { PlanLeadService } from './plan-lead.service';
import { PlanOutcomeService } from './plan-outcome.service';

/**
 * The plan flow's clocks. The Roadmap flag (`roadmap_v2`) decides whether the daily sweeps run;
 * `planningEnabled` (the first flow's switch, off in production) only matters while `roadmap_v2` is
 * off.
 *
 * - 15 min: stage reconcile, so a build finishing or a release landing moves the plan without
 *   anyone opening it. It reads live plans only and does not look at either flag.
 * - daily: draft expiry (archive 30 / purge 90) and builder nudges. With `roadmap_v2` on, a
 *   builder idle for a week gets a nudge and nobody is ever handed back automatically: the Owner
 *   reassigns. Only with `roadmap_v2` off does the old idle hand-back (14 days) still run.
 * - daily: idle plan-interview claims freed after PLAN_CLAIM_IDLE_DAYS (US-27; Roadmap on).
 *
 * - daily: the outcome-review sweep (US-39; Roadmap on): review dates fixed once an idea is
 *   released, analytics measures re-asked when due, manual ones reminded once per date. Its
 *   reader is back: the idea page shows the outcome and records a manual observation.
 *
 * The weekly signal scout is no longer scheduled: the routes that read what it produces went
 * with the old Product Roadmap. Re-register it if a reader comes back.
 */
@Injectable()
export class PlanSchedulerRegistrationService implements OnModuleInit {
  constructor(
    private readonly stage: PlanStageService,
    private readonly ideas: PlanIdeaService,
    private readonly leads: PlanLeadService,
    private readonly outcomes: PlanOutcomeService,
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
    // US-39: its own job, gated on the Roadmap (v2) flag inside the sweep.
    scheduledTaskRegistry.register('daily', 'plan-outcome-sweep', async () => {
      await this.outcomes.sweep();
    });
  }
}
