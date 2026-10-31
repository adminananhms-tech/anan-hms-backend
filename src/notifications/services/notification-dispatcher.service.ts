import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';

export interface DispatchNotificationPayload {
  clinicId: string;
  recipientUserId?: string;
  recipientPatientId?: string;
  channel: 'IN_APP' | 'EMAIL' | 'SMS' | 'WHATSAPP';
  eventType: string;
  title: string;
  message: string;
  metadata?: any;
}

@Injectable()
export class NotificationDispatcherService {
  private readonly logger = new Logger(NotificationDispatcherService.name);

  constructor(private prisma: PrismaService) {}

  async dispatch(payload: DispatchNotificationPayload) {
    const {
      clinicId,
      recipientUserId,
      recipientPatientId,
      channel,
      eventType,
      title,
      message,
      metadata,
    } = payload;

    this.logger.log(
      `[${channel}] Dispatching [${eventType}] to User:${recipientUserId || 'N/A'} Patient:${recipientPatientId || 'N/A'} - "${title}"`,
    );

    // Save record to DB
    const record = await this.prisma.notification.create({
      data: {
        clinicId,
        recipientUserId: recipientUserId || null,
        recipientPatientId: recipientPatientId || null,
        channel,
        eventType,
        title,
        message,
        metadata: metadata || {},
        status: 'DELIVERED',
        sentAt: new Date(),
      },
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

    // Simulated Provider Dispatch Log
    if (channel === 'EMAIL') {
      this.logger.log(
        `📧 [EMAIL ADAPTER] Message sent to destination with template [${eventType}]`,
      );
    } else if (channel === 'SMS') {
      this.logger.log(`📱 [SMS GATEWAY] SMS delivered to phone: "${message}"`);
    } else if (channel === 'WHATSAPP') {
      this.logger.log(
        `💬 [WHATSAPP BUSINESS API] Template [${eventType}] payload transmitted successfully`,
      );
    }

    return record;
  }

  // Pre-configured notification triggers
  async sendAppointmentConfirmation(
    clinicId: string,
    patientId: string,
    doctorId: string,
    appointmentDate: Date,
    tokenNumber?: string,
  ) {
    const patient = await this.prisma.patient.findUnique({
      where: { id: patientId },
    });
    if (!patient) {
      return;
    }
    const doctor = await this.prisma.user.findUnique({
      where: { id: doctorId },
    });

    const formattedDate = appointmentDate.toLocaleString();
    const token = tokenNumber ? ` (Token: #${tokenNumber})` : '';

    // 1. In-App for Patient
    await this.dispatch({
      clinicId,
      recipientPatientId: patientId,
      channel: 'IN_APP',
      eventType: 'APPOINTMENT_CONFIRMATION',
      title: 'Appointment Confirmed',
      message: `Your consultation with Dr. ${doctor?.lastName || 'Physician'} is scheduled for ${formattedDate}${token}.`,
    });

    // 2. WhatsApp / SMS for Patient
    if (patient?.phone) {
      await this.dispatch({
        clinicId,
        recipientPatientId: patientId,
        channel: 'WHATSAPP',
        eventType: 'APPOINTMENT_CONFIRMATION',
        title: 'Appointment Booking Confirmed',
        message: `Hello ${patient.firstName}, your appointment at Apex Clinic with Dr. ${doctor?.lastName || 'Physician'} is confirmed for ${formattedDate}${token}. Please arrive 10 minutes early.`,
      });
    }

    // 3. In-App Alert for Doctor / Staff
    await this.dispatch({
      clinicId,
      recipientUserId: doctorId,
      channel: 'IN_APP',
      eventType: 'STAFF_NEW_APPOINTMENT',
      title: 'New Patient Booked',
      message: `New appointment scheduled: ${patient?.firstName} ${patient?.lastName} on ${formattedDate}${token}.`,
    });
  }

  async sendLabReportReady(
    clinicId: string,
    patientId: string,
    doctorId: string,
    testName: string,
    reportUrl?: string,
  ) {
    const patient = await this.prisma.patient.findUnique({
      where: { id: patientId },
    });
    if (!patient) {
      return;
    }

    // Patient Notification
    await this.dispatch({
      clinicId,
      recipientPatientId: patientId,
      channel: 'EMAIL',
      eventType: 'LAB_REPORT_AVAILABLE',
      title: `Lab Results Ready: ${testName}`,
      message: `Your diagnostic report for "${testName}" has been analyzed and verified. View or download your report in the patient portal.`,
      metadata: { reportUrl },
    });

    // Doctor Notification
    await this.dispatch({
      clinicId,
      recipientUserId: doctorId,
      channel: 'IN_APP',
      eventType: 'STAFF_LAB_COMPLETED',
      title: 'Lab Report Verified',
      message: `Verified lab results ready for ${patient?.firstName} ${patient?.lastName} (${testName}).`,
    });
  }

  async sendPrescriptionReady(
    clinicId: string,
    patientId: string,
    doctorId: string,
    consultationId: string,
  ) {
    const patient = await this.prisma.patient.findUnique({
      where: { id: patientId },
    });
    if (!patient) {
      return;
    }
    const doctor = await this.prisma.user.findUnique({
      where: { id: doctorId },
    });

    await this.dispatch({
      clinicId,
      recipientPatientId: patientId,
      channel: 'WHATSAPP',
      eventType: 'PRESCRIPTION_AVAILABLE',
      title: 'Digital Prescription Ready',
      message: `Hello ${patient?.firstName}, your digital prescription from Dr. ${doctor?.lastName || 'Physician'} has been finalized. Access your medication schedule via your portal.`,
      metadata: { consultationId },
    });
  }

  async sendPaymentReceipt(
    clinicId: string,
    patientId: string,
    invoiceNumber: string,
    amount: number,
  ) {
    const patient = await this.prisma.patient.findUnique({
      where: { id: patientId },
    });
    if (!patient) {
      return;
    }

    await this.dispatch({
      clinicId,
      recipientPatientId: patientId,
      channel: 'SMS',
      eventType: 'PAYMENT_CONFIRMATION',
      title: 'Payment Receipt',
      message: `Apex Clinic: Payment of $${amount.toFixed(2)} received for Invoice #${invoiceNumber}. Thank you!`,
    });
  }
}
