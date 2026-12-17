import { Body, Controller, Delete, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { OrganizationRole } from '@prisma/client';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { OrgMemberGuard } from '../../common/guards/org-member.guard';
import { CommentsService } from './comments.service';
import { CreateCommentDto } from './dto/comment.dto';

@ApiTags('Comments')
@ApiBearerAuth()
@UseGuards(OrgMemberGuard)
@Controller('organizations/:orgId/projects/:projectId/tasks/:taskId/comments')
export class CommentsController {
  constructor(private readonly commentsService: CommentsService) {}

  @Get()
  list(
    @Param('orgId') orgId: string,
    @Param('projectId') projectId: string,
    @Param('taskId') taskId: string,
    @CurrentUser('id') userId: string,
    @CurrentUser('orgRole') orgRole: OrganizationRole,
  ) {
    return this.commentsService.list(orgId, projectId, taskId, userId, orgRole);
  }

  @Post()
  create(
    @Param('orgId') orgId: string,
    @Param('projectId') projectId: string,
    @Param('taskId') taskId: string,
    @CurrentUser('id') userId: string,
    @CurrentUser('orgRole') orgRole: OrganizationRole,
    @Body() dto: CreateCommentDto,
  ) {
    return this.commentsService.create(orgId, projectId, taskId, userId, orgRole, dto);
  }

  @Delete(':commentId')
  remove(
    @Param('orgId') orgId: string,
    @Param('projectId') projectId: string,
    @Param('taskId') taskId: string,
    @Param('commentId') commentId: string,
    @CurrentUser('id') userId: string,
    @CurrentUser('orgRole') orgRole: OrganizationRole,
  ) {
    return this.commentsService.remove(orgId, projectId, taskId, commentId, userId, orgRole);
  }
}
