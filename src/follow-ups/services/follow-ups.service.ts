import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { CreateFollowUpDto, UpdateFollowUpDto } from '@clinic-management/validation';
import { FollowUpDetails } from '@clinic-management/types';

@Injectable()
export class FollowUpsService {
  constructor(private prisma: PrismaService) {}

  async create(clinicId: string, dto: CreateFollowUpDto) {
    // Validate patient belongs to clinic
    const patient = await this.prisma.patient.findUnique({
      where: { id: dto.patientId },
    });
    if (!patient || patient.clinicId !== clinicId) {
      throw new NotFoundException('Patient record not found.');
    }

    // Validate doctor belongs to clinic
    const doctor = await this.prisma.user.findUnique({
      where: { id: dto.doctorId },
      include: { clinics: true },
    });
    if (!doctor || !doctor.clinics.some(c => c.clinicId === clinicId)) {
      throw new NotFoundException('Doctor not found in this clinic.');
    }

    return this.prisma.followUp.create({
      data: {
        clinicId,
        patientId: dto.patientId,
        doctorId: dto.doctorId,
        consultationId: dto.consultationId || null,
        date: new Date(dto.date),
        reason: dto.reason || null,
        notes: dto.notes || null,
        status: dto.status || 'SCHEDULED',
      },
      include: {
        patient: {
          select: {
            id: true,
            patientCode: true,
            firstName: true,
            lastName: true,
            phone: true,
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
    });
  }

  async findAll(clinicId: string, query: { patientId?: string; doctorId?: string; status?: string }) {
    const where: any = { clinicId };
    if (query.patientId) {
      where.patientId = query.patientId;
    }
    if (query.doctorId) {
      where.doctorId = query.doctorId;
    }
    if (query.status) {
      where.status = query.status;
    }

    return this.prisma.followUp.findMany({
      where,
      include: {
        patient: {
          select: {
            id: true,
            patientCode: true,
            firstName: true,
            lastName: true,
            phone: true,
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
      orderBy: { date: 'asc' },
    });
  }

  async findOne(id: string, clinicId: string) {
    const followUp = await this.prisma.followUp.findUnique({
      where: { id },
      include: {
        patient: {
          select: {
            id: true,
            patientCode: true,
            firstName: true,
            lastName: true,
            phone: true,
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
    });

    if (!followUp) {
      throw new NotFoundException('Follow-up record not found.');
    }

    if (followUp.clinicId !== clinicId) {
      throw new ForbiddenException('You do not have access to this record.');
    }

    return followUp;
  }

  async update(id: string, clinicId: string, dto: UpdateFollowUpDto) {
    const followUp = await this.findOne(id, clinicId);

    const updateData: any = {};
    if (dto.date) {
      updateData.date = new Date(dto.date);
    }
    if (dto.reason !== undefined) {
      updateData.reason = dto.reason;
    }
    if (dto.notes !== undefined) {
      updateData.notes = dto.notes;
    }
    if (dto.status) {
      updateData.status = dto.status;
    }

    return this.prisma.followUp.update({
      where: { id: followUp.id },
      data: updateData,
      include: {
        patient: {
          select: {
            id: true,
            patientCode: true,
            firstName: true,
            lastName: true,
            phone: true,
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
    });
  }
}
