import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import {
  StartConsultationDto,
  UpdateConsultationDto,
} from '@clinic-management/validation';
import { UserContext, UserRole } from '@clinic-management/types';

@Injectable()
export class ConsultationsService {
  constructor(private prisma: PrismaService) {}

  async start(user: UserContext, dto: StartConsultationDto) {
    const clinicId = user.clinicId;
    if (!clinicId) {
      throw new BadRequestException('Clinic context is required.');
    }

    // Verify patient
    const patient = await this.prisma.patient.findUnique({
      where: { id: dto.patientId },
    });
    if (!patient || patient.clinicId !== clinicId) {
      throw new NotFoundException('Patient record not found.');
    }

    let doctorId = user.id;

    // Handle optional appointment linkage
    if (dto.appointmentId) {
      const appt = await this.prisma.appointment.findUnique({
        where: { id: dto.appointmentId },
      });
      if (!appt || appt.clinicId !== clinicId) {
        throw new NotFoundException('Linked appointment not found.');
      }
      if (
        user.role !== UserRole.SUPER_ADMIN &&
        user.role !== UserRole.CLINIC_ADMIN &&
        appt.doctorId !== user.id
      ) {
        throw new ForbiddenException(
          'You are not the designated practitioner for this appointment.',
        );
      }

      doctorId = appt.doctorId;

      // Update queue state
      await this.prisma.appointment.update({
        where: { id: dto.appointmentId },
        data: { queueStatus: 'IN_CONSULTATION' },
      });
    } else if (
      user.role === UserRole.CLINIC_ADMIN ||
      user.role === UserRole.SUPER_ADMIN
    ) {
      // Find a doctor in this clinic if admin is starting consultation directly
      const doc = await this.prisma.doctorProfile.findFirst({
        where: { clinicId },
      });
      if (doc) {
        doctorId = doc.userId;
      }
    } else if (user.role !== UserRole.DOCTOR) {
      throw new ForbiddenException(
        'Only practitioners or clinic administrators can initiate consultations.',
      );
    }

    const consultation = await this.prisma.consultation.create({
      data: {
        clinicId,
        patientId: dto.patientId,
        doctorId,
        appointmentId: dto.appointmentId || null,
        status: 'IN_PROGRESS',
        vitals: {},
        diagnosis: { primary: '', secondary: [] },
        prescription: [],
        labOrders: [],
      },
      include: {
        patient: true,
        doctor: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
          },
        },
      },
    });

    return consultation;
  }

  async update(id: string, user: UserContext, dto: UpdateConsultationDto) {
    const consultation = await this.findOne(id, user);

    if (
      user.role !== UserRole.SUPER_ADMIN &&
      user.role !== UserRole.CLINIC_ADMIN &&
      consultation.doctorId !== user.id
    ) {
      throw new ForbiddenException(
        'You do not have permission to modify this medical record.',
      );
    }

    if (consultation.status !== 'IN_PROGRESS') {
      throw new BadRequestException(
        'Cannot modify a finalized or cancelled consultation.',
      );
    }

    return this.prisma.consultation.update({
      where: { id },
      data: {
        chiefComplaint: dto.chiefComplaint,
        symptoms: dto.symptoms,
        history: dto.history,
        vitals: dto.vitals,
        examination: dto.examination,
        diagnosis: dto.diagnosis,
        treatmentPlan: dto.treatmentPlan,
        prescription: dto.prescription,
        labOrders: dto.labOrders,
        followUp: dto.followUp,
        notes: dto.notes,
      },
      include: {
        patient: true,
        doctor: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
          },
        },
      },
    });
  }

  async complete(id: string, user: UserContext) {
    const consultation = await this.findOne(id, user);

    if (
      user.role !== UserRole.SUPER_ADMIN &&
      user.role !== UserRole.CLINIC_ADMIN &&
      consultation.doctorId !== user.id
    ) {
      throw new ForbiddenException(
        'Only the consulting practitioner or clinic administrator can finalize this record.',
      );
    }

    if (consultation.status !== 'IN_PROGRESS') {
      throw new BadRequestException('This consultation is already finalized.');
    }

    // Set appointment queue status to COMPLETED if linked
    if (consultation.appointmentId) {
      await this.prisma.appointment.update({
        where: { id: consultation.appointmentId },
        data: {
          queueStatus: 'COMPLETED',
          status: 'COMPLETED',
        },
      });
    }

    const completedConsultation = await this.prisma.consultation.update({
      where: { id },
      data: { status: 'COMPLETED' },
      include: {
        patient: true,
      },
    });

    // Auto-create FollowUp record if a follow-up date was scheduled in JSON context
    const fup = consultation.followUp as Record<string, any> | null;
    if (fup && fup.date) {
      // Check if followUp row already exists to prevent duplicate entries
      const existing = await this.prisma.followUp.findUnique({
        where: { consultationId: consultation.id },
      });
      if (!existing) {
        await this.prisma.followUp.create({
          data: {
            clinicId: consultation.clinicId,
            patientId: consultation.patientId,
            doctorId: consultation.doctorId,
            consultationId: consultation.id,
            date: new Date(fup.date),
            reason: consultation.chiefComplaint || 'Consultation follow-up',
            notes: fup.notes || null,
            status: 'SCHEDULED',
          },
        });
      }
    }

    // Auto-create LabOrder records if lab orders were requested in JSON context
    const labs = consultation.labOrders as Array<{
      testName: string;
      instructions?: string;
    }> | null;
    if (labs && labs.length > 0) {
      for (const orderItem of labs) {
        // Query the catalog first
        const catalogTest = await this.prisma.labTest.findFirst({
          where: {
            clinicId: consultation.clinicId,
            name: { equals: orderItem.testName, mode: 'insensitive' },
          },
        });

        const price = catalogTest ? catalogTest.price : 0;
        const sampleType = catalogTest ? catalogTest.sampleType : 'Blood';
        const normalRange = catalogTest ? catalogTest.normalRange : 'N/A';
        const units = catalogTest ? catalogTest.units : 'N/A';

        // Check if this lab order already exists to prevent duplicate entries
        const existing = await this.prisma.labOrder.findFirst({
          where: {
            consultationId: consultation.id,
            testName: orderItem.testName,
          },
        });

        if (!existing) {
          await this.prisma.labOrder.create({
            data: {
              clinicId: consultation.clinicId,
              patientId: consultation.patientId,
              doctorId: consultation.doctorId,
              consultationId: consultation.id,
              testName: orderItem.testName,
              price,
              sampleType,
              normalRange,
              units,
              status: 'ORDERED',
              notes: orderItem.instructions || null,
            },
          });
        }
      }
    }

    return completedConsultation;
  }

  async findOne(id: string, user: UserContext) {
    const consultation = await this.prisma.consultation.findUnique({
      where: { id },
      include: {
        patient: true,
        doctor: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
          },
        },
      },
    });

    if (!consultation) {
      throw new NotFoundException('Consultation record not found.');
    }

    if (
      user.role !== UserRole.SUPER_ADMIN &&
      consultation.clinicId !== user.clinicId
    ) {
      throw new ForbiddenException(
        'You do not have access to this consultation record.',
      );
    }

    return consultation;
  }

  async findAll(user: UserContext, patientId?: string, doctorId?: string) {
    const clinicId = user.clinicId;
    if (!clinicId) {
      throw new BadRequestException('Clinic context is required.');
    }

    const where: any = { clinicId };
    if (patientId) {
      where.patientId = patientId;
    }
    if (doctorId) {
      where.doctorId = doctorId;
    }

    return this.prisma.consultation.findMany({
      where,
      include: {
        patient: {
          select: {
            id: true,
            patientCode: true,
            firstName: true,
            lastName: true,
          },
        },
        doctor: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }
}
// Trigger type check update
