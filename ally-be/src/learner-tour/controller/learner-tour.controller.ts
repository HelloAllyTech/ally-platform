import {
  BadRequestException,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  Put,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { AuthPermissions } from 'src/auth/decorators/auth-permissions.decorator';
import { PERMISSIONS } from 'src/authorization/constants/permissions.constants';
import { ExecutionManager } from 'src/common/execution/execution-manager';
import {
  LearnerToursView,
  LearnerTourService,
} from '../service/learner-tour.service';
import { isLearnerTourKey } from '../constants/learner-tour.constants';

/** Learner tours (OPP-0508): which tours the signed-in learner has seen. */
@ApiTags('Learner tours')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller('v1/learner-tours')
export class LearnerTourController {
  constructor(private readonly tours: LearnerTourService) {}

  @Get('me')
  @ApiOperation({
    summary: 'The tours the signed-in learner has seen or skipped',
  })
  @AuthPermissions([PERMISSIONS.VIEW_TRACKS])
  mine(): Promise<LearnerToursView> {
    return this.tours.seen(this.userId());
  }

  @Put('me/:tourKey')
  @ApiOperation({
    summary:
      'Mark a tour seen (finished or skipped): `welcome` or `item:<course item type>`',
  })
  @AuthPermissions([PERMISSIONS.VIEW_TRACKS])
  markSeen(@Param('tourKey') tourKey: string): Promise<LearnerToursView> {
    if (!isLearnerTourKey(tourKey)) {
      throw new BadRequestException('Unknown tour');
    }
    return this.tours.markSeen(this.userId(), tourKey);
  }

  @Delete('me')
  @ApiOperation({ summary: 'Replay the tours: show every tour again once' })
  @AuthPermissions([PERMISSIONS.VIEW_TRACKS])
  reset(): Promise<LearnerToursView> {
    return this.tours.reset(this.userId());
  }

  private userId(): number {
    const userId = Number(ExecutionManager.getUserId());
    if (!Number.isInteger(userId)) {
      throw new ForbiddenException('Sign in to see the tours');
    }
    return userId;
  }
}
