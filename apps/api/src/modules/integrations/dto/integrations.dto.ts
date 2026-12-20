import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IntegrationType } from '@prisma/client';
import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';

export class UpsertIntegrationConfigDto {
  @ApiProperty({ enum: IntegrationType })
  @IsEnum(IntegrationType)
  type: IntegrationType;

  @ApiProperty()
  @IsBoolean()
  enabled: boolean;

  @ApiProperty({ description: 'Provider-specific configuration object' })
  @IsObject()
  config: Record<string, unknown>;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  webhookSecret?: string;
}

export class CreateGitHubLinkDto {
  @ApiProperty()
  @IsUUID()
  projectId: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  taskId?: string;

  @ApiProperty({ example: 'acme-studio/customer-portal' })
  @IsString()
  @MaxLength(160)
  repoFullName: string;

  @ApiPropertyOptional({ example: 42 })
  @IsOptional()
  @IsInt()
  @Min(1)
  issueNumber?: number;

  @ApiPropertyOptional({ example: 108 })
  @IsOptional()
  @IsInt()
  @Min(1)
  prNumber?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(240)
  title?: string;
}

export class SyncCalendarTaskDto {
  @ApiProperty()
  @IsUUID()
  projectId: string;

  @ApiProperty()
  @IsUUID()
  taskId: string;
}

export class SendTestEmailDto {
  @ApiProperty({ example: 'pranav.deshmukh@acme-india.in' })
  @IsEmail()
  to: string;

  @ApiPropertyOptional({ example: 'AI Team OS Integration Check' })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  subject?: string;
}
