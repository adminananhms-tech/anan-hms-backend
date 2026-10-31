import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Param,
  Query,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { NotificationDispatcherService } from '../services/notification-dispatcher.service';
import { NotificationQueueService } from '../services/notification-queue.service';
import { NotificationCronService } from '../services/notification-cron.service';
import { PrismaService } from '../../database/prisma.service';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { RequirePermissions } from '../../common/decorators/permissions.decorator';
import { UserContext, Permission } from '@clinic-management/types';
import { TestDispatchNotificationDto } from '@clinic-management/validation';

@ApiTags('Notifications & Background Jobs')
@ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(
    private dispatcher: NotificationDispatcherService,
    private queueService: NotificationQueueService,
    private cronService: NotificationCronService,
    private prisma: PrismaService,
  ) {}

  // 1. In-App Notifications Feed for Current Logged-in User
  @Get()
  @RequirePermissions(Permission.NOTIFICATION_VIEW)
  @ApiOperation({
    summary: 'Get current user in-app notification feed and unread count',
  })
  async getMyNotifications(@CurrentUser() user: UserContext) {
    const clinicId = user.clinicId;
    if (!clinicId) throw new Error('Clinic context is required.');

    const [notifications, unreadCount] = await Promise.all([
      this.prisma.notification.findMany({
        where: {
          clinicId,
          OR: [
            { recipientUserId: user.id },
            { channel: 'IN_APP', recipientUserId: null }, // Broadcasts
          ],
        },
        orderBy: { createdAt: 'desc' },
        take: 30,
        include: {
          recipientUser: {
            select: { id: true, firstName: true, lastName: true, email: true },
          },
          recipientPatient: {
            select: {
              id: true,
              patientCode: true,
              firstName: true,
              lastName: true,
              phone: true,
            },
          },
        },
      }),
      this.prisma.notification.count({
        where: {
          clinicId,
          isRead: false,
          OR: [
            { recipientUserId: user.id },
            { channel: 'IN_APP', recipientUserId: null },
          ],
        },
      }),
    ]);

    return { notifications, unreadCount };
  }

  // 2. Mark Single Notification as Read
  @Patch(':id/read')
  @RequirePermissions(Permission.NOTIFICATION_VIEW)
  @ApiOperation({ summary: 'Mark an in-app notification as read' })
  async markAsRead(@Param('id') id: string) {
    return this.prisma.notification.update({
      where: { id },
      data: { isRead: true },
    });
  }

  // 3. Mark All In-App Notifications as Read
  @Patch('read-all')
  @RequirePermissions(Permission.NOTIFICATION_VIEW)
  @ApiOperation({
    summary: 'Mark all in-app notifications as read for current user',
  })
  async markAllAsRead(@CurrentUser() user: UserContext) {
    const clinicId = user.clinicId;
    return this.prisma.notification.updateMany({
      where: {
        clinicId,
        isRead: false,
        OR: [
          { recipientUserId: user.id },
          { channel: 'IN_APP', recipientUserId: null },
        ],
      },
      data: { isRead: true },
    });
  }

  // 4. Outbound Dispatch History Logs (All Channels: Email, SMS, WhatsApp, In-App)
  @Get('logs')
  @RequirePermissions(Permission.NOTIFICATION_VIEW)
  @ApiOperation({
    summary: 'Get clinic multi-channel notification dispatch logs',
  })
  async getDispatchLogs(
    @CurrentUser() user: UserContext,
    @Query('channel') channel?: string,
    @Query('eventType') eventType?: string,
    @Query('search') search?: string,
  ) {
    const clinicId = user.clinicId;
    if (!clinicId) throw new Error('Clinic context is required.');

    const where: any = { clinicId };
    if (channel && channel !== 'ALL') where.channel = channel;
    if (eventType && eventType !== 'ALL') where.eventType = eventType;
    if (search) {
      where.OR = [
        { title: { contains: search, mode: 'insensitive' } },
        { message: { contains: search, mode: 'insensitive' } },
      ];
    }

    return this.prisma.notification.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        recipientUser: {
          select: { id: true, firstName: true, lastName: true, email: true },
        },
        recipientPatient: {
          select: {
            id: true,
            patientCode: true,
            firstName: true,
            lastName: true,
            phone: true,
            email: true,
          },
        },
      },
    });
  }

  // 5. BullMQ Background Queue Telemetry
  @Get('queue-status')
  @RequirePermissions(Permission.NOTIFICATION_VIEW)
  @ApiOperation({ summary: 'Get BullMQ worker status and job counts' })
  async getQueueStatus() {
    return this.queueService.getQueueStatus();
  }

  // 6. Test Dispatch Alert (Simulator)
  @Post('test-dispatch')
  @RequirePermissions(Permission.NOTIFICATION_MANAGE)
  @ApiOperation({
    summary:
      'Test fire a simulated notification across Email, SMS, or WhatsApp',
  })
  async testDispatch(
    @CurrentUser() user: UserContext,
    @Body() dto: TestDispatchNotificationDto,
  ) {
    const clinicId = user.clinicId;
    if (!clinicId) throw new Error('Clinic context is required.');

    return this.dispatcher.dispatch({
      clinicId,
      channel: dto.channel,
      eventType: dto.eventType,
      title: `[Test] ${dto.eventType.replace(/_/g, ' ')}`,
      message: dto.message,
      metadata: { target: dto.recipient, simulatedBy: user.email },
    });
  }

  // 7. On-Demand Trigger for Scheduled Reminder Batches
  @Post('jobs/trigger-reminders')
  @RequirePermissions(Permission.NOTIFICATION_MANAGE)
  @ApiOperation({ summary: 'Manually trigger background reminder batches' })
  async triggerRemindersBatch(
    @CurrentUser() user: UserContext,
    @Body('batchType') batchType: 'APPOINTMENTS' | 'FOLLOWUPS' | 'PAYMENTS',
  ) {
    const clinicId = user.clinicId;
    if (!clinicId) throw new Error('Clinic context is required.');

    return this.cronService.runManualBatch(
      clinicId,
      batchType || 'APPOINTMENTS',
    );
  }
}
