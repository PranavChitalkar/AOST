import { Controller, Get, Header, Param, Query, Res, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { AuditSeverity, OrganizationRole } from '@prisma/client';
import { Response } from 'express';
import { Roles } from '../../common/decorators/roles.decorator';
import { OrgMemberGuard } from '../../common/guards/org-member.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { AuditService } from './audit.service';

@ApiTags('Audit Logs')
@ApiBearerAuth()
@UseGuards(OrgMemberGuard, RolesGuard)
@Controller('organizations/:orgId/audit-logs')
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  @Roles(OrganizationRole.OWNER, OrganizationRole.ADMIN, OrganizationRole.PROJECT_MANAGER)
  @Get()
  list(
    @Param('orgId') orgId: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
    @Query('severity') severity?: AuditSeverity,
    @Query('resourceType') resourceType?: string,
    @Query('search') search?: string,
  ) {
    return this.auditService.list(orgId, {
      page: page ? parseInt(page, 10) : 1,
      pageSize: pageSize ? parseInt(pageSize, 10) : 25,
      severity,
      resourceType,
      search,
    });
  }

  @Roles(OrganizationRole.OWNER, OrganizationRole.ADMIN)
  @Get('export')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  async exportCsv(@Param('orgId') orgId: string, @Res() res: Response) {
    const csv = await this.auditService.exportCsv(orgId);
    res.setHeader('Content-Disposition', `attachment; filename="audit-logs-${orgId}.csv"`);
    res.send(csv);
  }
}
