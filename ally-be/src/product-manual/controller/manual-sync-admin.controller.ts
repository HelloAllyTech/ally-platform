import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { RequireFeatureToggle } from 'src/auth/decorators/feature-toggle.decorator';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { MANUAL_SYNC_ALERT_AFTER_HOURS } from '../constants/manual-sync.constants';
import {
  ManualSyncQueueService,
  ManualSyncStats,
} from '../service/manual-sync-queue.service';

/** What staff with the manage toggle see of the sync: queue counts and lag. */
@ApiTags('Product Manual sync')
@ApiBearerAuth()
@Controller({ path: 'product-manual/admin/sync', version: '1' })
export class ManualSyncAdminController {
  constructor(private readonly queue: ManualSyncQueueService) {}

  @Get()
  @RequireFeatureToggle(FeatureToggleKey.PRODUCT_ROADMAP_MANAGE)
  @ApiOperation({ summary: 'Sync queue counts and the oldest unprocessed age' })
  async state(): Promise<ManualSyncStats & { behind: boolean }> {
    const stats = await this.queue.stats();
    const behind =
      stats.oldestUnprocessedSeconds != null &&
      stats.oldestUnprocessedSeconds > MANUAL_SYNC_ALERT_AFTER_HOURS * 3600;
    return { ...stats, behind };
  }

  @Post('events/:id/retry')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireFeatureToggle(FeatureToggleKey.PRODUCT_ROADMAP_MANAGE)
  @ApiOperation({ summary: 'Put a failed sync event back in the queue' })
  async retry(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    if (!(await this.queue.retryFailed(id))) {
      throw new NotFoundException('No failed event with that id');
    }
  }
}
