import { Module } from '@nestjs/common';
import { ProjectsModule } from '../projects/projects.module';
import { AiAssistantService } from './ai-assistant.service';
import { AiController } from './ai.controller';
import { AiPlannerService } from './ai-planner.service';
import { AiToolsService } from './ai-tools.service';

@Module({
  imports: [ProjectsModule],
  controllers: [AiController],
  providers: [AiToolsService, AiPlannerService, AiAssistantService],
})
export class AiModule {}
