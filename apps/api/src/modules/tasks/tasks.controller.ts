import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { OrganizationRole } from '@prisma/client';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { OrgMemberGuard } from '../../common/guards/org-member.guard';
import { CreateTaskDto, ListTasksQueryDto, UpdateTaskDto } from './dto/task.dto';
import { TasksService } from './tasks.service';

@ApiTags('Tasks')
@ApiBearerAuth()
@UseGuards(OrgMemberGuard)
@Controller('organizations/:orgId/projects/:projectId/tasks')
export class TasksController {
  constructor(private readonly tasksService: TasksService) {}

  @Post()
  create(
    @Param('orgId') orgId: string,
    @Param('projectId') projectId: string,
    @CurrentUser('id') userId: string,
    @CurrentUser('orgRole') orgRole: OrganizationRole,
    @Body() dto: CreateTaskDto,
  ) {
    return this.tasksService.create(orgId, projectId, userId, orgRole, dto);
  }

  @Get()
  list(
    @Param('orgId') orgId: string,
    @Param('projectId') projectId: string,
    @CurrentUser('id') userId: string,
    @CurrentUser('orgRole') orgRole: OrganizationRole,
    @Query() query: ListTasksQueryDto,
  ) {
    return this.tasksService.list(orgId, projectId, userId, orgRole, query);
  }

  @Get(':taskId')
  getOne(
    @Param('orgId') orgId: string,
    @Param('projectId') projectId: string,
    @Param('taskId') taskId: string,
    @CurrentUser('id') userId: string,
    @CurrentUser('orgRole') orgRole: OrganizationRole,
  ) {
    return this.tasksService.getById(orgId, projectId, taskId, userId, orgRole);
  }

  @Patch(':taskId')
  update(
    @Param('orgId') orgId: string,
    @Param('projectId') projectId: string,
    @Param('taskId') taskId: string,
    @CurrentUser('id') userId: string,
    @CurrentUser('orgRole') orgRole: OrganizationRole,
    @Body() dto: UpdateTaskDto,
  ) {
    return this.tasksService.update(orgId, projectId, taskId, userId, orgRole, dto);
  }

  @Delete(':taskId')
  remove(
    @Param('orgId') orgId: string,
    @Param('projectId') projectId: string,
    @Param('taskId') taskId: string,
    @CurrentUser('id') userId: string,
    @CurrentUser('orgRole') orgRole: OrganizationRole,
  ) {
    return this.tasksService.remove(orgId, projectId, taskId, userId, orgRole);
  }
}
