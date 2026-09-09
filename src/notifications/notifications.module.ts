import { Module } from '@nestjs/common';
import { NotificationsController } from './controllers/notifications.controller';
import { NotificationDispatcherService } from './services/notification-dispatcher.service';
import { NotificationQueueService } from './services/notification-queue.service';
import { NotificationCronService } from './services/notification-cron.service';

@Module({
  controllers: [NotificationsController],
  providers: [
    NotificationDispatcherService,
    NotificationQueueService,
    NotificationCronService,
  ],
  exports: [
    NotificationDispatcherService,
    NotificationQueueService,
    NotificationCronService,
  ],
})
export class NotificationsModule {}
