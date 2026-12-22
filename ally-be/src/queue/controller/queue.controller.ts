import { PlatformAdminOnly } from 'src/auth/decorators/platform-admin-only.decorator';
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
  // FX21 H2 (TA-2): unrestricted Ally staff only; an organisation-pinned admin (a custom login) holds this permission too.
  @PlatformAdminOnly()
  getStats() {
    return this.service.getStats();
  }
}
