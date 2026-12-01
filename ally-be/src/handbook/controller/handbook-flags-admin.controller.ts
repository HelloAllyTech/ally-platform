import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { RequireFeatureToggle } from 'src/auth/decorators/feature-toggle.decorator';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { UpdateHandbookFlagDto } from '../dto/handbook-public.dto';
import { HandbookFlagsService } from '../service/handbook-flags.service';
import { HandbookFlagView } from '../type/handbook-public.types';

/**
 * The Handbook "Reader flags" inbox: notes readers left on chapters. Same base path as the rest of
 * the admin surface, kept in its own controller. Gated by the `handbook` toggle.
 */
@ApiTags('Handbook')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller({ path: 'handbooks/:slug/flags', version: '1' })
export class HandbookFlagsAdminController {
  constructor(private readonly flags: HandbookFlagsService) {}

  @RequireFeatureToggle(FeatureToggleKey.HANDBOOK)
  @Get()
  @ApiOperation({ summary: 'Reader flags, newest first; ?status= narrows' })
  list(
    @Param('slug') slug: string,
    @Query('status') status?: string,
  ): Promise<{ flags: HandbookFlagView[] }> {
    return this.flags.list(slug, status);
  }

  @RequireFeatureToggle(FeatureToggleKey.HANDBOOK)
  @Patch(':id')
  @ApiOperation({ summary: 'Mark a reader flag seen or resolved' })
  update(
    @Param('slug') slug: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateHandbookFlagDto,
  ): Promise<HandbookFlagView> {
    return this.flags.setStatus(slug, id, dto.status);
  }
}
