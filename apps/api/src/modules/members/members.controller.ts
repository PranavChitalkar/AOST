import { Body, Controller, Delete, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { OrganizationRole } from '@prisma/client';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { OrgMemberGuard } from '../../common/guards/org-member.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { AddMemberDto, CreateInvitationDto, UpdateMemberRoleDto } from './dto/member.dto';
import { MembersService } from './members.service';

@ApiTags('Members & Invitations')
@Controller()
export class MembersController {
  constructor(private readonly membersService: MembersService) {}

  @ApiBearerAuth()
  @UseGuards(OrgMemberGuard)
  @Get('organizations/:orgId/members')
  listMembers(@Param('orgId') orgId: string) {
    return this.membersService.listMembers(orgId);
  }

  @ApiBearerAuth()
  @UseGuards(OrgMemberGuard, RolesGuard)
  @Roles(OrganizationRole.OWNER, OrganizationRole.ADMIN)
  @Post('organizations/:orgId/members')
  addMember(
    @Param('orgId') orgId: string,
    @CurrentUser('id') actorId: string,
    @Body() dto: AddMemberDto,
  ) {
    return this.membersService.addMember(orgId, actorId, dto);
  }

  @ApiBearerAuth()
  @UseGuards(OrgMemberGuard, RolesGuard)
  @Roles(OrganizationRole.OWNER, OrganizationRole.ADMIN)
  @Patch('organizations/:orgId/members/:memberId')
  updateRole(
    @Param('orgId') orgId: string,
    @Param('memberId') memberId: string,
    @CurrentUser('id') actorId: string,
    @Body() dto: UpdateMemberRoleDto,
  ) {
    return this.membersService.updateRole(orgId, memberId, actorId, dto);
  }

  @ApiBearerAuth()
  @UseGuards(OrgMemberGuard, RolesGuard)
  @Roles(OrganizationRole.OWNER, OrganizationRole.ADMIN)
  @Delete('organizations/:orgId/members/:memberId')
  removeMember(
    @Param('orgId') orgId: string,
    @Param('memberId') memberId: string,
    @CurrentUser('id') actorId: string,
  ) {
    return this.membersService.removeMember(orgId, memberId, actorId);
  }

  @ApiBearerAuth()
  @UseGuards(OrgMemberGuard, RolesGuard)
  @Roles(OrganizationRole.OWNER, OrganizationRole.ADMIN)
  @Get('organizations/:orgId/invitations')
  listInvitations(@Param('orgId') orgId: string) {
    return this.membersService.listInvitations(orgId);
  }

  @ApiBearerAuth()
  @UseGuards(OrgMemberGuard, RolesGuard)
  @Roles(OrganizationRole.OWNER, OrganizationRole.ADMIN)
  @Post('organizations/:orgId/invitations')
  createInvitation(
    @Param('orgId') orgId: string,
    @CurrentUser('id') actorId: string,
    @Body() dto: CreateInvitationDto,
  ) {
    return this.membersService.createInvitation(orgId, actorId, dto);
  }

  @ApiBearerAuth()
  @UseGuards(OrgMemberGuard, RolesGuard)
  @Roles(OrganizationRole.OWNER, OrganizationRole.ADMIN)
  @Delete('organizations/:orgId/invitations/:invitationId')
  revokeInvitation(
    @Param('orgId') orgId: string,
    @Param('invitationId') invitationId: string,
  ) {
    return this.membersService.revokeInvitation(orgId, invitationId);
  }

  @Public()
  @Get('invitations/:token')
  previewInvitation(@Param('token') token: string) {
    return this.membersService.getInvitationByToken(token);
  }

  @ApiBearerAuth()
  @Post('invitations/:token/accept')
  acceptInvitation(
    @Param('token') token: string,
    @CurrentUser('id') userId: string,
    @CurrentUser('email') userEmail: string,
  ) {
    return this.membersService.acceptInvitation(token, userId, userEmail);
  }
}
