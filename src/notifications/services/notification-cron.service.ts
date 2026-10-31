import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../../database/prisma.service';
import { NotificationQueueService } from './notification-queue.service';

@Injectable()
export class NotificationCronService {
  private readonly logger = new Logger(NotificationCronService.name);

  constructor(
    private prisma: PrismaService,
    private queueService: NotificationQueueService,
  ) {}

  // 1. Daily 08:00 AM - Batch Appointment Reminders
  @Cron(CronExpression.EVERY_DAY_AT_8AM)
  async triggerDailyAppointmentReminders() {
    this.logger.log(
      '⏰ [CRON] Triggering scheduled appointment reminders batch for all active clinics...',
    );
    const clinics = await this.prisma.clinic.findMany({ select: { id: true } });

    for (const clinic of clinics) {
      await this.queueService.addJob('appointment-reminders-job', {
        type: 'APPOINTMENT_REMINDERS_BATCH',
        payload: { clinicId: clinic.id },
      });
    }
  }

  // 2. Daily 09:00 AM - Batch Follow-up Reminders
  @Cron(CronExpression.EVERY_DAY_AT_9AM)
  async triggerDailyFollowupReminders() {
    this.logger.log(
      '⏰ [CRON] Triggering scheduled follow-up checkup reminders...',
    );
    const clinics = await this.prisma.clinic.findMany({ select: { id: true } });

    for (const clinic of clinics) {
      await this.queueService.addJob('followup-reminders-job', {
        type: 'FOLLOWUP_REMINDERS_BATCH',
        payload: { clinicId: clinic.id },
      });
    }
  }

  // 3. Daily 10:00 AM - Outstanding Payment Reminders
  @Cron(CronExpression.EVERY_DAY_AT_10AM)
  async triggerDailyPaymentReminders() {
    this.logger.log(
      '⏰ [CRON] Triggering scheduled invoice payment reminders...',
    );
    const clinics = await this.prisma.clinic.findMany({ select: { id: true } });

    for (const clinic of clinics) {
      await this.queueService.addJob('payment-reminders-job', {
        type: 'PAYMENT_REMINDERS_BATCH',
        payload: { clinicId: clinic.id },
      });
    }
  }

  // Manual Trigger for On-Demand Testing
  async runManualBatch(
    clinicId: string,
    batchType: 'APPOINTMENTS' | 'FOLLOWUPS' | 'PAYMENTS',
  ) {
    this.logger.log(
      `Manual trigger requested for batch [${batchType}] on clinic ${clinicId}`,
    );

    if (batchType === 'APPOINTMENTS') {
      return this.queueService.handleAppointmentRemindersBatch(clinicId);
    } else if (batchType === 'FOLLOWUPS') {
      return this.queueService.handleFollowupRemindersBatch(clinicId);
    } else if (batchType === 'PAYMENTS') {
      return this.queueService.handlePaymentRemindersBatch(clinicId);
    }
  }
}
