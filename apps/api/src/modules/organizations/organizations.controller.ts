import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { OrganizationRole } from '@prisma/client';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { OrgMemberGuard } from '../../common/guards/org-member.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { CreateOrganizationDto, UpdateOrganizationDto } from './dto/organization.dto';
import { OrganizationsService } from './organizations.service';

@ApiTags('Organizations')
@ApiBearerAuth()
@Controller('organizations')
export class OrganizationsController {
  constructor(private readonly organizationsService: OrganizationsService) {}

  @Post()
  create(@CurrentUser('id') userId: string, @Body() dto: CreateOrganizationDto) {
    return this.organizationsService.create(userId, dto);
  }

  @Get()
  listMine(@CurrentUser('id') userId: string) {
    return this.organizationsService.listForUser(userId);
  }

  @UseGuards(OrgMemberGuard)
  @Get(':orgId')
  getOne(@Param('orgId') orgId: string) {
    return this.organizationsService.getById(orgId);
  }

  @UseGuards(OrgMemberGuard, RolesGuard)
  @Roles(OrganizationRole.OWNER, OrganizationRole.ADMIN)
  @Patch(':orgId')
  update(
    @Param('orgId') orgId: string,
    @CurrentUser('id') userId: string,
    @Body() dto: UpdateOrganizationDto,
  ) {
    return this.organizationsService.update(orgId, userId, dto);
  }

  @UseGuards(OrgMemberGuard)
  @Get(':orgId/dashboard')
  dashboard(@Param('orgId') orgId: string) {
    return this.organizationsService.getDashboard(orgId);
  }

  @UseGuards(OrgMemberGuard)
  @Get(':orgId/search')
  search(@Param('orgId') orgId: string, @Query('q') q = '') {
    return this.organizationsService.search(orgId, q);
  }
}
