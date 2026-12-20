import { Body, Controller, Delete, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { OrganizationRole } from '@prisma/client';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { OrgMemberGuard } from '../../common/guards/org-member.guard';
import { DependenciesService } from './dependencies.service';
import { CreateDependencyDto } from './dto/dependency.dto';

@ApiTags('Dependencies')
@ApiBearerAuth()
@UseGuards(OrgMemberGuard)
@Controller('organizations/:orgId/projects/:projectId/dependencies')
export class DependenciesController {
  constructor(private readonly dependenciesService: DependenciesService) {}

  @Get()
  getGraph(
    @Param('orgId') orgId: string,
    @Param('projectId') projectId: string,
    @CurrentUser('id') userId: string,
    @CurrentUser('orgRole') orgRole: OrganizationRole,
  ) {
    return this.dependenciesService.getProjectGraph(orgId, projectId, userId, orgRole);
  }

  @Get('critical-path')
  getCriticalPath(
    @Param('orgId') orgId: string,
    @Param('projectId') projectId: string,
    @CurrentUser('id') userId: string,
    @CurrentUser('orgRole') orgRole: OrganizationRole,
  ) {
    return this.dependenciesService.getCriticalPath(orgId, projectId, userId, orgRole);
  }

  @Get('impact/:taskId')
  getImpact(
    @Param('orgId') orgId: string,
    @Param('projectId') projectId: string,
    @Param('taskId') taskId: string,
    @CurrentUser('id') userId: string,
    @CurrentUser('orgRole') orgRole: OrganizationRole,
  ) {
    return this.dependenciesService.getDownstreamImpact(orgId, projectId, taskId, userId, orgRole);
  }

  @Post()
  create(
    @Param('orgId') orgId: string,
    @Param('projectId') projectId: string,
    @CurrentUser('id') userId: string,
    @CurrentUser('orgRole') orgRole: OrganizationRole,
    @Body() dto: CreateDependencyDto,
  ) {
    return this.dependenciesService.create(orgId, projectId, userId, orgRole, dto);
  }

  @Delete(':dependencyId')
  remove(
    @Param('orgId') orgId: string,
    @Param('projectId') projectId: string,
    @Param('dependencyId') dependencyId: string,
    @CurrentUser('id') userId: string,
    @CurrentUser('orgRole') orgRole: OrganizationRole,
  ) {
    return this.dependenciesService.remove(orgId, projectId, dependencyId, userId, orgRole);
  }
}
