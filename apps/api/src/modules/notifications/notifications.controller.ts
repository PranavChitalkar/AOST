import { Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { NotificationsService } from './notifications.service';

@ApiTags('Notifications')
@ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get()
  list(
    @CurrentUser('id') userId: string,
    @Query('organizationId') organizationId?: string,
    @Query('unreadOnly') unreadOnly?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.notificationsService.listForUser(userId, {
      organizationId,
      unreadOnly: unreadOnly === 'true',
      page: page ? parseInt(page, 10) : 1,
      pageSize: pageSize ? parseInt(pageSize, 10) : 30,
    });
  }

  @Get('unread-count')
  unreadCount(
    @CurrentUser('id') userId: string,
    @Query('organizationId') organizationId?: string,
  ) {
    return this.notificationsService.getUnreadCount(userId, organizationId);
  }

  @Patch(':id/read')
  markRead(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.notificationsService.markAsRead(userId, id);
  }

  @Post('read-all')
  markAllRead(
    @CurrentUser('id') userId: string,
    @Query('organizationId') organizationId?: string,
  ) {
    return this.notificationsService.markAllAsRead(userId, organizationId);
  }

  @Post('sync-deadlines')
  async syncDeadlines(
    @CurrentUser('id') userId: string,
    @Query('organizationId') organizationId: string,
  ) {
    if (organizationId) {
      await this.notificationsService.syncDeadlineNotificationsForUser(userId, organizationId);
    }
    return this.notificationsService.getUnreadCount(userId, organizationId);
  }
}
