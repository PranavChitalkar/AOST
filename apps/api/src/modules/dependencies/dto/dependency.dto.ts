import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

export class CreateDependencyDto {
  @ApiProperty({ description: 'Task that must happen first (predecessor)' })
  @IsUUID()
  predecessorId: string;

  @ApiProperty({ description: 'Task that depends on predecessor (successor)' })
  @IsUUID()
  successorId: string;
}
