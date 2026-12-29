import { CurrentUser } from 'src/auth/decorators/user.decorator';
import { TokenUser } from 'src/auth/type/auth.types';
import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';
import {
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { composeBrief } from '../util/course-lab-brief.util';
import { RequireFeatureToggle } from 'src/auth/decorators/feature-toggle.decorator';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';
import { PERMISSIONS } from 'src/authorization/constants/permissions.constants';
import { CourseLabBuildService } from '../service/course-lab-build.service';
import {
  CourseLabBuildSummary,
  CourseLabBuildView,
} from '../type/course-lab-build.type';

/** The Build tab's brief form; each field is optional. */
class CourseLabBriefFieldsDto {
  @IsOptional() @IsString() @MaxLength(1_000) learners?: string;
  @IsOptional() @IsString() @MaxLength(2_000) outcomes?: string;
  @IsOptional() @IsString() @MaxLength(1_000) skills?: string;
  @IsOptional() @IsInt() @Min(5) @Max(600) minutes?: number;
  @IsOptional() @IsString() @MaxLength(300) languages?: string;
}

class CreateCourseLabBuildDto {
  /** Free text; with `fields`, the notes written under the form's lines. */
  @IsOptional()
  @IsString()
  brief?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => CourseLabBriefFieldsDto)
  fields?: CourseLabBriefFieldsDto;
}

class SayToCourseLabBuildDto {
  @IsString()
  message!: string;
}

/**
 * Course Lab's Build tab. Like Roleplay Lab, only for people the
 * `roleplay_lab` toggle is on for; a build loads a draft course, so the
 * course edit permission too.
 */
@ApiTags('Course Lab')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller('v1/learn/admin/course-lab/builds')
export class CourseLabBuildController {
  constructor(private readonly builds: CourseLabBuildService) {}

  @RequireFeatureToggle(FeatureToggleKey.ROLEPLAY_LAB, {
    permissions: [PERMISSIONS.EDIT_ADMIN_TRACK],
  })
  @Get()
  @ApiOperation({ summary: 'Course Lab builds, newest first' })
  list(): Promise<CourseLabBuildSummary[]> {
    return this.builds.list();
  }

  @RequireFeatureToggle(FeatureToggleKey.ROLEPLAY_LAB, {
    permissions: [PERMISSIONS.EDIT_ADMIN_TRACK],
  })
  @Post()
  @ApiOperation({
    summary: 'Start a build from a brief; the builder starts working at once',
  })
  create(
    @CurrentUser() user: TokenUser,
    @Body() body: CreateCourseLabBuildDto,
  ): Promise<CourseLabBuildView> {
    const brief = body.fields
      ? composeBrief({ ...body.fields, notes: body.brief })
      : (body.brief ?? '');
    return this.builds.create(brief, user);
  }

  @RequireFeatureToggle(FeatureToggleKey.ROLEPLAY_LAB, {
    permissions: [PERMISSIONS.EDIT_ADMIN_TRACK],
  })
  @Get(':id')
  @ApiOperation({
    summary: 'A build: its conversation, course file and checks',
  })
  get(@Param('id', ParseUUIDPipe) id: string): Promise<CourseLabBuildView> {
    return this.builds.get(id);
  }

  @RequireFeatureToggle(FeatureToggleKey.ROLEPLAY_LAB, {
    permissions: [PERMISSIONS.EDIT_ADMIN_TRACK],
  })
  @Post(':id/messages')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Say something to the builder; it starts a new turn',
  })
  say(
    @CurrentUser() user: TokenUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: SayToCourseLabBuildDto,
  ): Promise<CourseLabBuildView> {
    return this.builds.say(id, body.message, user);
  }

  @RequireFeatureToggle(FeatureToggleKey.ROLEPLAY_LAB, {
    permissions: [PERMISSIONS.EDIT_ADMIN_TRACK],
  })
  @Post(':id/stop')
  @HttpCode(200)
  @ApiOperation({ summary: "Stop the builder's turn" })
  stop(@Param('id', ParseUUIDPipe) id: string): Promise<CourseLabBuildView> {
    return this.builds.stop(id);
  }
}
