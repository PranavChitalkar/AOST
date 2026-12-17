import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { OrganizationRole } from '@prisma/client';
import { IsEmail, IsEnum, IsOptional } from 'class-validator';

export class AddMemberDto {
  @ApiProperty({ example: 'teammate@acme.dev' })
  @IsEmail()
  email: string;

  @ApiProperty({ enum: OrganizationRole, default: OrganizationRole.MEMBER })
  @IsEnum(OrganizationRole)
  role: OrganizationRole = OrganizationRole.MEMBER;
}

export class CreateInvitationDto {
  @ApiPropertyOptional({ example: 'invitee@acme.dev', description: 'Omit to create a general invitation link' })
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiProperty({ enum: OrganizationRole, default: OrganizationRole.MEMBER })
  @IsEnum(OrganizationRole)
  role: OrganizationRole = OrganizationRole.MEMBER;
}

export class UpdateMemberRoleDto {
  @ApiProperty({ enum: OrganizationRole })
  @IsEnum(OrganizationRole)
  role: OrganizationRole;
}
