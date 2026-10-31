import {
  Injectable,
  OnModuleInit,
  OnModuleDestroy,
  Logger,
} from '@nestjs/common';
import { Queue, Worker, Job } from 'bullmq';
import { ConfigService } from '@nestjs/config';
import { NotificationDispatcherService } from './notification-dispatcher.service';
import { PrismaService } from '../../database/prisma.service';

@Injectable()
export class NotificationQueueService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NotificationQueueService.name);
  private notificationQueue!: Queue;
  private notificationWorker!: Worker;

  private completedCount = 0;
  private failedCount = 0;
  private isRedisConnected = false;

  constructor(
    private configService: ConfigService,
    private dispatcher: NotificationDispatcherService,
    private prisma: PrismaService,
  ) {}

  async onModuleInit() {
    const isServerless =
      !!process.env.VERCEL || !!process.env.AWS_LAMBDA_FUNCTION_NAME;
    const redisHost = this.configService.get<string>('REDIS_HOST');
    const redisPort =
      Number(this.configService.get<number>('REDIS_PORT')) || 6379;

    // Skip BullMQ worker initialization in serverless environments or if Redis is not explicitly configured
    if (
      isServerless ||
      !redisHost ||
      redisHost === 'localhost' ||
      redisHost === '127.0.0.1'
    ) {
      this.logger.log(
        'Serverless / direct mode: BullMQ queue initialized in synchronous fallback mode.',
      );
      this.isRedisConnected = false;
      return;
    }

    const connection = {
      host: redisHost,
      port: redisPort,
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
      retryStrategy: () => null,
    };

    try {
      this.notificationQueue = new Queue('clinic-notifications', {
        connection,
      });
      this.notificationQueue.on('error', (err) => {
        this.logger.warn(`Queue error (fallback enabled): ${err.message}`);
      });

      this.notificationWorker = new Worker(
        'clinic-notifications',
        async (job: Job) => {
          return this.processJob(job);
        },
        { connection, concurrency: 5 },
      );

      this.notificationWorker.on('error', (err) => {
        this.logger.warn(`Worker error (fallback enabled): ${err.message}`);
      });

      this.notificationWorker.on('completed', (job) => {
        this.completedCount++;
        this.logger.log(`Worker completed job [${job.name}] (ID: ${job.id})`);
      });

      this.notificationWorker.on('failed', (job, err) => {
        this.failedCount++;
        this.logger.error(`Worker failed job [${job?.name}]: ${err.message}`);
      });

      this.isRedisConnected = true;
      this.logger.log(
        `⚡ BullMQ Notification Worker & Queue initialized on Redis ${redisHost}:${redisPort}`,
      );
    } catch (err: any) {
      this.logger.warn(
        `BullMQ Redis connection fallback enabled: ${err.message}`,
      );
      this.isRedisConnected = false;
    }
  }

  async onModuleDestroy() {
    if (this.notificationWorker) {
      await this.notificationWorker.close();
    }
    if (this.notificationQueue) {
      await this.notificationQueue.close();
    }
  }

  private async processJob(job: Job) {
    const { type, payload } = job.data;

    switch (type) {
      case 'APPOINTMENT_REMINDERS_BATCH':
        return this.handleAppointmentRemindersBatch(payload.clinicId);

      case 'FOLLOWUP_REMINDERS_BATCH':
        return this.handleFollowupRemindersBatch(payload.clinicId);

      case 'PAYMENT_REMINDERS_BATCH':
        return this.handlePaymentRemindersBatch(payload.clinicId);

      case 'DISPATCH_SINGLE_NOTIFICATION':
        return this.dispatcher.dispatch(payload);

      default:
        this.logger.warn(`Unknown job type: ${type}`);
    }
  }

  // Enqueue Job
  async addJob(name: string, data: { type: string; payload: any }, opts?: any) {
    if (this.notificationQueue && this.isRedisConnected) {
      try {
        return await this.notificationQueue.add(name, data, opts);
      } catch (err) {
        this.logger.warn(
          `Failed to push to BullMQ, executing synchronously: ${err}`,
        );
      }
    }
    // Direct execution fallback if Redis is busy
    return this.processJob({ name, data } as any);
  }

  // =========================================================================
  // WORKER TASK HANDLERS
  // =========================================================================
  async handleAppointmentRemindersBatch(clinicId: string) {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const startOfTomorrow = new Date(tomorrow.setHours(0, 0, 0, 0));
    const endOfTomorrow = new Date(tomorrow.setHours(23, 59, 59, 999));

    const upcomingAppointments = await this.prisma.appointment.findMany({
      where: {
        clinicId,
        appointmentDate: { gte: startOfTomorrow, lte: endOfTomorrow },
        status: { in: ['SCHEDULED', 'CONFIRMED'] },
      },
      include: {
        patient: true,
        doctor: true,
      },
    });

    for (const appt of upcomingAppointments) {
      const formattedDate = new Date(appt.appointmentDate).toLocaleTimeString(
        [],
        { hour: '2-digit', minute: '2-digit' },
      );
      await this.dispatcher.dispatch({
        clinicId,
        recipientPatientId: appt.patientId,
        channel: 'WHATSAPP',
        eventType: 'APPOINTMENT_REMINDER',
        title: 'Upcoming Appointment Tomorrow',
        message: `Reminder: Hello ${appt.patient.firstName}, you have an appointment tomorrow at ${formattedDate} with Dr. ${appt.doctor.lastName}. Reply YES to confirm.`,
      });
    }

    return { processed: upcomingAppointments.length };
  }

  async handleFollowupRemindersBatch(clinicId: string) {
    const today = new Date();
    const startOfDay = new Date(today.setHours(0, 0, 0, 0));
    const endOfDay = new Date(today.setHours(23, 59, 59, 999));

    const dueFollowUps = await this.prisma.followUp.findMany({
      where: {
        clinicId,
        date: { gte: startOfDay, lte: endOfDay },
        status: 'SCHEDULED',
      },
      include: {
        patient: true,
        doctor: true,
      },
    });

    for (const fu of dueFollowUps) {
      await this.dispatcher.dispatch({
        clinicId,
        recipientPatientId: fu.patientId,
        channel: 'SMS',
        eventType: 'FOLLOWUP_REMINDER',
        title: 'Clinical Follow-up Due',
        message: `Apex Clinic: Hello ${fu.patient.firstName}, your follow-up review with Dr. ${fu.doctor.lastName} is scheduled for today. Reason: ${fu.reason}.`,
      });
    }

    return { processed: dueFollowUps.length };
  }

  async handlePaymentRemindersBatch(clinicId: string) {
    const overdueInvoices = await this.prisma.invoice.findMany({
      where: {
        clinicId,
        status: { in: ['PENDING', 'PARTIALLY_PAID'] },
        outstanding: { gt: 0 },
      },
      include: {
        patient: true,
      },
    });

    for (const inv of overdueInvoices) {
      await this.dispatcher.dispatch({
        clinicId,
        recipientPatientId: inv.patientId,
        channel: 'EMAIL',
        eventType: 'OUTSTANDING_PAYMENT_REMINDER',
        title: `Settlement Reminder: Invoice #${inv.invoiceNumber}`,
        message: `Dear ${inv.patient.firstName}, you have an outstanding balance of $${inv.outstanding.toFixed(2)} on invoice #${inv.invoiceNumber}. Settle securely via your patient portal.`,
      });
    }

    return { processed: overdueInvoices.length };
  }

  // Queue Health & Telemetry Metrics
  async getQueueStatus() {
    let waiting = 0;
    let active = 0;
    let delayed = 0;

    if (this.notificationQueue && this.isRedisConnected) {
      try {
        const counts = await this.notificationQueue.getJobCounts(
          'waiting',
          'active',
          'delayed',
          'completed',
          'failed',
        );
        waiting = counts.waiting || 0;
        active = counts.active || 0;
        delayed = counts.delayed || 0;
      } catch {
        // Return active in-memory counters
      }
    }

    return {
      activeJobs: active,
      waitingJobs: waiting,
      completedJobs: this.completedCount,
      failedJobs: this.failedCount,
      delayedJobs: delayed,
      workersOnline: this.isRedisConnected ? 1 : 0,
      schedulerStatus: 'ACTIVE',
    };
  }
}
