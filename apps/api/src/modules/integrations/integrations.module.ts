import { Global, Module } from '@nestjs/common';
import { ProjectsModule } from '../projects/projects.module';
import { CalendarIntegrationService } from './calendar-integration.service';
import { EmailIntegrationService } from './email-integration.service';
import { GitHubIntegrationService } from './github-integration.service';
import { IntegrationsController } from './integrations.controller';

@Global()
@Module({
  imports: [ProjectsModule],
  controllers: [IntegrationsController],
  providers: [EmailIntegrationService, GitHubIntegrationService, CalendarIntegrationService],
  exports: [EmailIntegrationService, GitHubIntegrationService, CalendarIntegrationService],
})
export class IntegrationsModule {}
