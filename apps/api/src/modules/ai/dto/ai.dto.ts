import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';

export class GeneratePlanDto {
  @ApiProperty({
    example:
      'We want to build an e-commerce website with authentication, product management, payment integration, testing, and deployment.',
  })
  @IsString()
  @MinLength(10)
  @MaxLength(4000)
  description: string;

  @ApiPropertyOptional({ example: 'E-Commerce Launch' })
  @IsOptional()
  @IsString()
  @MaxLength(160)
  projectName?: string;
}

export class ApprovePlanDto {
  @ApiPropertyOptional({ description: 'Existing project ID to import tasks into' })
  @IsOptional()
  @IsUUID()
  projectId?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean()
  createNewProject?: boolean = true;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  startDate?: string;

  @ApiProperty({ description: 'User-reviewed and Zod-validated AI project plan' })
  @IsObject()
  plan: Record<string, unknown>;
}

export class AssistantChatDto {
  @ApiProperty()
  @IsUUID()
  projectId: string;

  @ApiProperty({ example: 'What tasks are currently blocked?' })
  @IsString()
  @MinLength(2)
  @MaxLength(2000)
  question: string;
}
