import { Injectable, OnModuleInit } from '@nestjs/common';
import { scheduledTaskRegistry } from '../../scheduler/registry/scheduled-task.registry';
import { PlanStageService } from './plan-stage.service';
import { PlanIdeaService } from './plan-idea.service';
import { PlanLeadService } from './plan-lead.service';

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
  }
}
