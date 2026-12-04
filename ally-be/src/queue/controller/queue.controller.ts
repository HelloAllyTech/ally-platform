import { Controller, Get } from '@nestjs/common';
import { AuthPermissions } from 'src/auth/decorators/auth-permissions.decorator';
import { PERMISSIONS } from 'src/authorization/constants/permissions.constants';
import { QueueService } from '../service/queue.service';

@Controller('v1/queue')
export class QueueController {
  constructor(private service: QueueService) {}

  /** FX2 M22 (TF3): queue depths are Ally's operations data; it answered with no sign-in. */
  @Get('stats')
  @AuthPermissions([PERMISSIONS.SYSTEM_ACCESS])
  getStats() {
    return this.service.getStats();
  }
}
