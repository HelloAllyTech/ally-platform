import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Param,
  ParseUUIDPipe,
  Put,
  Query,
  Res,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import { Response } from 'express';
import { AuthPermissions } from 'src/auth/decorators/auth-permissions.decorator';
import { Public } from 'src/auth/decorators/auth.metadata';
import { PERMISSIONS } from 'src/authorization/constants/permissions.constants';
import { ExecutionManager } from 'src/common/execution/execution-manager';
import { CourseReminderService } from '../service/course-reminder.service';
import {
  CourseReminderSettingView,
  MyCourseReminderView,
  UpdateCourseReminderDto,
  UpdateMyCourseReminderDto,
} from '../dto/course-reminder.dto';

/** Course reminders (OPP-1055): org admins' settings, learners' opt-out, the email's stop link. */
@ApiTags('Course reminders')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller('v1/course-reminders')
export class CourseReminderController {
  constructor(private readonly reminders: CourseReminderService) {}

  @Get()
  @ApiOperation({
    summary: "Reminder settings for the caller's organisation's courses",
  })
  @AuthPermissions([PERMISSIONS.VIEW_ORGANIZATION_METRICS])
  list(): Promise<CourseReminderSettingView[]> {
    return this.reminders.listForTenant(this.tenantId());
  }

  @Put(':trackId')
  @ApiOperation({
    summary:
      'Turn reminders on or off for one course, with an optional due date',
  })
  @AuthPermissions([PERMISSIONS.EDIT_LEARNER_PROGRESS])
  update(
    @Param('trackId', ParseUUIDPipe) trackId: string,
    @Body() dto: UpdateCourseReminderDto,
  ): Promise<CourseReminderSettingView> {
    const userId = Number(ExecutionManager.getUserId());
    return this.reminders.updateForTenant(
      this.tenantId(),
      trackId,
      dto,
      Number.isInteger(userId) ? userId : null,
    );
  }

  @Get('me/:trackId')
  @ApiOperation({
    summary:
      'Whether the learner gets reminders for this course, and its due date',
  })
  @AuthPermissions([PERMISSIONS.VIEW_TRACK])
  mine(
    @Param('trackId', ParseUUIDPipe) trackId: string,
  ): Promise<MyCourseReminderView> {
    return this.reminders.mine(this.userId(), this.tenantId(), trackId);
  }

  @Put('me/:trackId')
  @ApiOperation({ summary: 'Stop or restart reminders for this course' })
  @AuthPermissions([PERMISSIONS.VIEW_TRACK])
  async updateMine(
    @Param('trackId', ParseUUIDPipe) trackId: string,
    @Body() dto: UpdateMyCourseReminderDto,
  ): Promise<MyCourseReminderView> {
    await this.reminders.setOptOut(this.userId(), trackId, dto.optedOut);
    return this.reminders.mine(this.userId(), this.tenantId(), trackId);
  }

  @Get('public/stop')
  @Public()
  @ApiOperation({
    summary: "Stop one course's reminders from the signed link in the email",
  })
  async stop(
    @Query('u') u: string,
    @Query('c') c: string,
    @Query('s') s: string,
    @Res() res: Response,
  ): Promise<void> {
    const done = await this.reminders.stopFromLink({ u, c, s });
    res
      .status(done ? 200 : 400)
      .type('text/plain')
      .send(
        done
          ? "Done. You won't get reminders about this course any more. You can turn them back on from the course page in Ally."
          : 'This link is not valid. You can turn reminders off from the course page in Ally.',
      );
  }

  private tenantId(): string {
    const tenantId = ExecutionManager.getTenantId();
    if (!tenantId)
      throw new ForbiddenException('No tenant in the auth context');
    return tenantId;
  }

  private userId(): number {
    const userId = Number(ExecutionManager.getUserId());
    if (!Number.isInteger(userId))
      throw new ForbiddenException('No user in the auth context');
    return userId;
  }
}
