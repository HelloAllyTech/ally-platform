import { Body, Controller, Get, Post } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { RequireFeatureToggle } from 'src/auth/decorators/feature-toggle.decorator';
import { CurrentUser } from 'src/auth/decorators/user.decorator';
import { TokenUser } from 'src/auth/type/auth.types';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { StartRoleplayLabSessionDto } from '../dto/roleplay-lab.dto';
import { RoleplayLabService } from '../service/roleplay-lab.service';
import {
  RoleplayLabCatalog,
  RoleplayLabSession,
} from '../type/roleplay-lab.types';

/**
 * The admin Roleplay Lab tab. Every route is gated by the `roleplay_lab`
 * toggle, which nobody holds until an owner switches it on for them.
 */
@ApiTags('Roleplay Lab')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller({ path: 'roleplay-lab', version: '1' })
export class RoleplayLabController {
  constructor(private readonly lab: RoleplayLabService) {}

  @RequireFeatureToggle(FeatureToggleKey.ROLEPLAY_LAB)
  @Get('roleplays')
  @ApiOperation({ summary: 'The roleplays the Lab can play' })
  async roleplays(): Promise<RoleplayLabCatalog> {
    return { roleplays: await this.lab.catalog() };
  }

  @RequireFeatureToggle(FeatureToggleKey.ROLEPLAY_LAB)
  @Post('sessions')
  @ApiOperation({
    summary:
      'Play a roleplay: a LiveKit room with the roleplay worker dispatched into it',
  })
  startSession(
    @Body() dto: StartRoleplayLabSessionDto,
    @CurrentUser() user: TokenUser,
  ): Promise<RoleplayLabSession> {
    return this.lab.startSession(user, dto);
  }
}
