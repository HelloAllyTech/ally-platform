import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiParam,
  ApiResponse,
  ApiSecurity,
  ApiTags,
} from '@nestjs/swagger';

import { RequireFeatureToggle } from 'src/auth/decorators/feature-toggle.decorator';
import { FeatureToggleKey } from 'src/authorization/constants/admin-feature-toggle.constants';

import {
  CreateStaffTodoDto,
  CreateStaffTodoSubtaskDto,
  ListStaffTodosDto,
  StaffTodoDto,
  StaffTodoListDto,
  StaffTodoPeopleDto,
  UpdateStaffTodoDto,
  UpdateStaffTodoSubtaskDto,
} from '../dto/staff-todo.dto';
import { StaffTodoService } from '../service/staff-todo.service';

/**
 * The admin console's To-do tab (/todo). Every route needs the `staff_todo`
 * toggle (default off, granted per admin in Admin User Management) on top of
 * the platform-admin permission; everyone who holds it reads and writes the
 * same shared list. Fixed paths come before `:id` so none is read as an id.
 */
@ApiTags('Staff to-do')
@ApiBearerAuth()
@ApiSecurity('access-token')
@Controller('v1/staff-todos')
export class StaffTodoController {
  constructor(private readonly staffTodoService: StaffTodoService) {}

  @Get('owners')
  @RequireFeatureToggle(FeatureToggleKey.STAFF_TODO)
  @ApiOperation({ summary: 'People who can own a task' })
  @ApiResponse({ status: 200, type: StaffTodoPeopleDto })
  owners(): Promise<StaffTodoPeopleDto> {
    return this.staffTodoService.people();
  }

  @Get()
  @RequireFeatureToggle(FeatureToggleKey.STAFF_TODO)
  @ApiOperation({ summary: 'List or search open or done tasks' })
  @ApiResponse({ status: 200, type: StaffTodoListDto })
  list(@Query() query: ListStaffTodosDto): Promise<StaffTodoListDto> {
    return this.staffTodoService.list(query.view, query.search, query.limit);
  }

  @Post()
  @RequireFeatureToggle(FeatureToggleKey.STAFF_TODO)
  @ApiOperation({ summary: 'Add a task (yours unless an owner is given)' })
  @ApiResponse({ status: 201, type: StaffTodoDto })
  create(@Body() body: CreateStaffTodoDto): Promise<StaffTodoDto> {
    return this.staffTodoService.create(body);
  }

  @Get(':id')
  @RequireFeatureToggle(FeatureToggleKey.STAFF_TODO)
  @ApiParam({ name: 'id', description: 'Task UUID' })
  @ApiOperation({ summary: 'One task with its sub-tasks' })
  @ApiResponse({ status: 200, type: StaffTodoDto })
  get(@Param('id', ParseUUIDPipe) id: string): Promise<StaffTodoDto> {
    return this.staffTodoService.get(id);
  }

  @Patch(':id')
  @RequireFeatureToggle(FeatureToggleKey.STAFF_TODO)
  @ApiParam({ name: 'id', description: 'Task UUID' })
  @ApiOperation({ summary: 'Edit a task, change its status or its owner' })
  @ApiResponse({ status: 200, type: StaffTodoDto })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateStaffTodoDto,
  ): Promise<StaffTodoDto> {
    return this.staffTodoService.update(id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  @RequireFeatureToggle(FeatureToggleKey.STAFF_TODO)
  @ApiParam({ name: 'id', description: 'Task UUID' })
  @ApiOperation({ summary: 'Delete a task and its sub-tasks' })
  async remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.staffTodoService.remove(id);
  }

  @Post(':id/subtasks')
  @RequireFeatureToggle(FeatureToggleKey.STAFF_TODO)
  @ApiParam({ name: 'id', description: 'Task UUID' })
  @ApiOperation({ summary: 'Add a sub-task at the end' })
  @ApiResponse({ status: 201, type: StaffTodoDto })
  addSubtask(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: CreateStaffTodoSubtaskDto,
  ): Promise<StaffTodoDto> {
    return this.staffTodoService.addSubtask(id, body);
  }

  @Patch(':id/subtasks/:subtaskId')
  @RequireFeatureToggle(FeatureToggleKey.STAFF_TODO)
  @ApiParam({ name: 'id', description: 'Task UUID' })
  @ApiParam({ name: 'subtaskId', description: 'Sub-task UUID' })
  @ApiOperation({ summary: 'Rename a sub-task or tick it off' })
  @ApiResponse({ status: 200, type: StaffTodoDto })
  updateSubtask(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('subtaskId', ParseUUIDPipe) subtaskId: string,
    @Body() body: UpdateStaffTodoSubtaskDto,
  ): Promise<StaffTodoDto> {
    return this.staffTodoService.updateSubtask(id, subtaskId, body);
  }

  @Delete(':id/subtasks/:subtaskId')
  @RequireFeatureToggle(FeatureToggleKey.STAFF_TODO)
  @ApiParam({ name: 'id', description: 'Task UUID' })
  @ApiParam({ name: 'subtaskId', description: 'Sub-task UUID' })
  @ApiOperation({ summary: 'Delete a sub-task' })
  @ApiResponse({ status: 200, type: StaffTodoDto })
  removeSubtask(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('subtaskId', ParseUUIDPipe) subtaskId: string,
  ): Promise<StaffTodoDto> {
    return this.staffTodoService.removeSubtask(id, subtaskId);
  }
}
