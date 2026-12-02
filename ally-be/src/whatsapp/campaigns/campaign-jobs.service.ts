import { Injectable, OnModuleInit } from '@nestjs/common';
import { scheduledTaskRegistry } from 'src/scheduler/registry/scheduled-task.registry';
import { CampaignsService } from './campaigns.service';

/**
 * WA-C: every minute, start campaigns whose time has come, hand recipients to WA-B's send engine,
 * pause any whose failures pass 10%, and mark finished ones done. The scheduler's runner holds a
 * Postgres advisory lock per interval, so this never runs twice across replicas.
 */
@Injectable()
export class CampaignJobsService implements OnModuleInit {
  constructor(private readonly campaigns: CampaignsService) {}

  onModuleInit(): void {
    scheduledTaskRegistry.register('1min', 'whatsapp-campaigns', async () => {
      await this.campaigns.runDue();
    });
  }
}
