import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ApprovalEntityType, ApprovalStatus, OrganizationRole } from '@prisma/client';
import {
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateApprovalRequestDto {
  @ApiProperty({ example: 'Approve Production Deployment & Schema Migration' })
  @IsString()
  @MinLength(3)
  @MaxLength(200)
  title: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(3000)
  description?: string;

  @ApiProperty({ enum: ApprovalEntityType })
  @IsEnum(ApprovalEntityType)
  entityType: ApprovalEntityType;

  @ApiProperty({ description: 'UUID or identifier of the target entity' })
  @IsString()
  @MinLength(1)
  entityId: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  projectId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  taskId?: string;

  @ApiPropertyOptional({
    enum: OrganizationRole,
    isArray: true,
    default: [OrganizationRole.PROJECT_MANAGER, OrganizationRole.ADMIN],
  })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @IsEnum(OrganizationRole, { each: true })
  stepRoles?: OrganizationRole[];

  @ApiPropertyOptional()
  @IsOptional()
  @IsObject()
  payload?: Record<string, unknown>;
}

export class DecideApprovalStepDto {
  @ApiProperty({ enum: ['APPROVED', 'REJECTED', 'CHANGES_REQUESTED'] })
  @IsIn([ApprovalStatus.APPROVED, ApprovalStatus.REJECTED, ApprovalStatus.CHANGES_REQUESTED])
  decision: ApprovalStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  comment?: string;
}
