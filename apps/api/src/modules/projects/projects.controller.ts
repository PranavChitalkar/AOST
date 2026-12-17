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
import { Roles } from '../../common/decorators/roles.decorator';
import { OrgMemberGuard } from '../../common/guards/org-member.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import {
  AddProjectMemberDto,
  CreateProjectDto,
  ListProjectsQueryDto,
  UpdateProjectDto,
} from './dto/project.dto';
import { ProjectsService } from './projects.service';

@ApiTags('Projects')
@ApiBearerAuth()
@UseGuards(OrgMemberGuard, RolesGuard)
@Controller('organizations/:orgId/projects')
export class ProjectsController {
  constructor(private readonly projectsService: ProjectsService) {}

  @Roles(OrganizationRole.OWNER, OrganizationRole.ADMIN, OrganizationRole.PROJECT_MANAGER)
  @Post()
  create(
    @Param('orgId') orgId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: CreateProjectDto,
  ) {
    return this.projectsService.create(orgId, userId, dto);
  }

  @Get()
  list(
    @Param('orgId') orgId: string,
    @CurrentUser('id') userId: string,
    @CurrentUser('orgRole') orgRole: OrganizationRole,
    @Query() query: ListProjectsQueryDto,
  ) {
    return this.projectsService.list(orgId, userId, orgRole, query);
  }

  @Get(':projectId')
  getOne(
    @Param('orgId') orgId: string,
    @Param('projectId') projectId: string,
    @CurrentUser('id') userId: string,
    @CurrentUser('orgRole') orgRole: OrganizationRole,
  ) {
    return this.projectsService.getById(orgId, projectId, userId, orgRole);
  }

  @Get(':projectId/dashboard')
  dashboard(
    @Param('orgId') orgId: string,
    @Param('projectId') projectId: string,
    @CurrentUser('id') userId: string,
    @CurrentUser('orgRole') orgRole: OrganizationRole,
  ) {
    return this.projectsService.getDashboard(orgId, projectId, userId, orgRole);
  }

  @Roles(OrganizationRole.OWNER, OrganizationRole.ADMIN, OrganizationRole.PROJECT_MANAGER)
  @Patch(':projectId')
  update(
    @Param('orgId') orgId: string,
    @Param('projectId') projectId: string,
    @CurrentUser('id') userId: string,
    @CurrentUser('orgRole') orgRole: OrganizationRole,
    @Body() dto: UpdateProjectDto,
  ) {
    return this.projectsService.update(orgId, projectId, userId, orgRole, dto);
  }

  @Roles(OrganizationRole.OWNER, OrganizationRole.ADMIN, OrganizationRole.PROJECT_MANAGER)
  @Post(':projectId/archive')
  archive(
    @Param('orgId') orgId: string,
    @Param('projectId') projectId: string,
    @CurrentUser('id') userId: string,
    @CurrentUser('orgRole') orgRole: OrganizationRole,
  ) {
    return this.projectsService.archive(orgId, projectId, userId, orgRole);
  }

  @Roles(OrganizationRole.OWNER, OrganizationRole.ADMIN)
  @Delete(':projectId')
  remove(
    @Param('orgId') orgId: string,
    @Param('projectId') projectId: string,
    @CurrentUser('id') userId: string,
    @CurrentUser('orgRole') orgRole: OrganizationRole,
  ) {
    return this.projectsService.remove(orgId, projectId, userId, orgRole);
  }

  @Roles(OrganizationRole.OWNER, OrganizationRole.ADMIN, OrganizationRole.PROJECT_MANAGER)
  @Post(':projectId/members')
  addMember(
    @Param('orgId') orgId: string,
    @Param('projectId') projectId: string,
    @CurrentUser('id') userId: string,
    @CurrentUser('orgRole') orgRole: OrganizationRole,
    @Body() dto: AddProjectMemberDto,
  ) {
    return this.projectsService.addMember(orgId, projectId, userId, orgRole, dto);
  }

  @Roles(OrganizationRole.OWNER, OrganizationRole.ADMIN, OrganizationRole.PROJECT_MANAGER)
  @Delete(':projectId/members/:userId')
  removeMember(
    @Param('orgId') orgId: string,
    @Param('projectId') projectId: string,
    @Param('userId') memberUserId: string,
    @CurrentUser('id') userId: string,
    @CurrentUser('orgRole') orgRole: OrganizationRole,
  ) {
    return this.projectsService.removeMember(orgId, projectId, memberUserId, userId, orgRole);
  }
}
