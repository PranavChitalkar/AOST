import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { OrganizationRole } from '@prisma/client';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { OrgMemberGuard } from '../../common/guards/org-member.guard';
import { AiAssistantService } from './ai-assistant.service';
import { AiPlannerService } from './ai-planner.service';
import { ApprovePlanDto, AssistantChatDto, GeneratePlanDto } from './dto/ai.dto';

@ApiTags('AI Assistant & Planner')
@ApiBearerAuth()
@UseGuards(OrgMemberGuard)
@Controller('organizations/:orgId/ai')
export class AiController {
  constructor(
    private readonly plannerService: AiPlannerService,
    private readonly assistantService: AiAssistantService,
  ) {}

  @Get('status')
  getStatus() {
    return this.plannerService.getProviderStatus();
  }

  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('planner/generate')
  generatePlan(@Body() dto: GeneratePlanDto) {
    return this.plannerService.generatePlan(dto);
  }

  @Throttle({ default: { limit: 15, ttl: 60000 } })
  @Post('planner/approve')
  approvePlan(
    @Param('orgId') orgId: string,
    @CurrentUser('id') userId: string,
    @CurrentUser('orgRole') orgRole: OrganizationRole,
    @Body() dto: ApprovePlanDto,
  ) {
    return this.plannerService.approveAndPersistPlan(orgId, userId, orgRole, dto);
  }

  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @Post('assistant/chat')
  chat(
    @Param('orgId') orgId: string,
    @CurrentUser('id') userId: string,
    @CurrentUser('orgRole') orgRole: OrganizationRole,
    @Body() dto: AssistantChatDto,
  ) {
    return this.assistantService.ask(orgId, userId, orgRole, dto);
  }
}
