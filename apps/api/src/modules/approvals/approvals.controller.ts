import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { ApprovalStatus, OrganizationRole } from '@prisma/client';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { OrgMemberGuard } from '../../common/guards/org-member.guard';
import { ApprovalsService } from './approvals.service';
import { CreateApprovalRequestDto, DecideApprovalStepDto } from './dto/approvals.dto';

@ApiTags('Approvals')
@ApiBearerAuth()
@UseGuards(OrgMemberGuard)
@Controller('organizations/:orgId/approvals')
export class ApprovalsController {
  constructor(private readonly approvalsService: ApprovalsService) {}

  @Get()
  list(
    @Param('orgId') orgId: string,
    @Query('status') status?: ApprovalStatus,
    @Query('projectId') projectId?: string,
  ) {
    return this.approvalsService.list(orgId, { status, projectId });
  }

  @Post()
  create(
    @Param('orgId') orgId: string,
    @CurrentUser('id') userId: string,
    @CurrentUser('email') userEmail: string,
    @Body() dto: CreateApprovalRequestDto,
  ) {
    return this.approvalsService.create(orgId, userId, userEmail, dto);
  }

  @Post(':requestId/decide')
  decide(
    @Param('orgId') orgId: string,
    @Param('requestId') requestId: string,
    @CurrentUser('id') userId: string,
    @CurrentUser('email') userEmail: string,
    @CurrentUser('orgRole') orgRole: OrganizationRole,
    @Body() dto: DecideApprovalStepDto,
  ) {
    return this.approvalsService.decide(orgId, requestId, userId, userEmail, orgRole, dto);
  }
}
