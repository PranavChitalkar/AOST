import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { OrgMemberGuard } from '../../common/guards/org-member.guard';
import { ActivityService } from './activity.service';

@ApiTags('Activity')
@ApiBearerAuth()
@UseGuards(OrgMemberGuard)
@Controller('organizations/:orgId')
export class ActivityController {
  constructor(private readonly activityService: ActivityService) {}

  @Get('activity')
  listOrgActivity(
    @Param('orgId') orgId: string,
    @Query() query: PaginationQueryDto,
    @Query('projectId') projectId?: string,
  ) {
    return this.activityService.listOrganizationActivity(
      orgId,
      query.page,
      query.pageSize,
      projectId,
    );
  }

  @Get('projects/:projectId/activity')
  listProjectActivity(
    @Param('orgId') orgId: string,
    @Param('projectId') projectId: string,
    @Query() query: PaginationQueryDto,
  ) {
    return this.activityService.listOrganizationActivity(
      orgId,
      query.page,
      query.pageSize,
      projectId,
    );
  }
}
