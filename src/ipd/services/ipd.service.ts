import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import {
  CreateRoomDto,
  CreateBedDto,
  UpdateBedStatusDto,
  CreateAdmissionDto,
  CreateIpdDailyLogDto,
  DischargePatientDto,
} from '@clinic-management/validation';

@Injectable()
export class IpdService {
  constructor(private prisma: PrismaService) {}

  // ==========================================
  // ROOM MANAGEMENT
  // ==========================================
  async createRoom(clinicId: string, dto: CreateRoomDto) {
    const existing = await this.prisma.room.findUnique({
      where: {
        clinicId_roomNumber: {
          clinicId,
          roomNumber: dto.roomNumber,
        },
      },
    });

    if (existing) {
      throw new BadRequestException(
        `Room "${dto.roomNumber}" already exists in this clinic.`,
      );
    }

    return this.prisma.room.create({
      data: {
        clinicId,
        roomNumber: dto.roomNumber,
        roomType: dto.roomType,
        pricePerDay: Number(dto.pricePerDay) || 0,
        floor: dto.floor || null,
        capacity: Number(dto.capacity) || 1,
      },
      include: {
        beds: true,
      },
    });
  }

  async findAllRooms(clinicId: string) {
    return this.prisma.room.findMany({
      where: { clinicId },
      include: {
        beds: {
          include: {
            admissions: {
              where: { status: 'ADMITTED' },
              include: {
                patient: {
                  select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    patientCode: true,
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
            },
          },
        },
      },
      orderBy: { roomNumber: 'asc' },
    });
  }

  async deleteRoom(id: string, clinicId: string) {
    const room = await this.prisma.room.findUnique({
      where: { id },
      include: { beds: true },
    });

    if (!room || room.clinicId !== clinicId) {
      throw new NotFoundException('Room record not found.');
    }

    const hasOccupiedBeds = room.beds.some((b) => b.status === 'OCCUPIED');
    if (hasOccupiedBeds) {
      throw new BadRequestException(
        'Cannot delete room with currently occupied beds.',
      );
    }

    await this.prisma.room.delete({ where: { id } });
    return { success: true };
  }

  // ==========================================
  // BED MANAGEMENT
  // ==========================================
  async createBed(clinicId: string, dto: CreateBedDto) {
    const room = await this.prisma.room.findUnique({
      where: { id: dto.roomId },
    });

    if (!room || room.clinicId !== clinicId) {
      throw new NotFoundException('Room record not found.');
    }

    const existing = await this.prisma.bed.findUnique({
      where: {
        clinicId_roomId_bedNumber: {
          clinicId,
          roomId: dto.roomId,
          bedNumber: dto.bedNumber,
        },
      },
    });

    if (existing) {
      throw new BadRequestException(
        `Bed "${dto.bedNumber}" already exists in room ${room.roomNumber}.`,
      );
    }

    return this.prisma.bed.create({
      data: {
        clinicId,
        roomId: dto.roomId,
        bedNumber: dto.bedNumber,
        status: 'AVAILABLE',
      },
      include: {
        room: true,
      },
    });
  }

  async findAllBeds(clinicId: string, roomId?: string) {
    const where: any = { clinicId };
    if (roomId) {
      where.roomId = roomId;
    }

    return this.prisma.bed.findMany({
      where,
      include: {
        room: true,
        admissions: {
          where: { status: 'ADMITTED' },
          include: {
            patient: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                patientCode: true,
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
        },
      },
      orderBy: [{ room: { roomNumber: 'asc' } }, { bedNumber: 'asc' }],
    });
  }

  async updateBedStatus(id: string, clinicId: string, dto: UpdateBedStatusDto) {
    const bed = await this.prisma.bed.findUnique({
      where: { id },
    });

    if (!bed || bed.clinicId !== clinicId) {
      throw new NotFoundException('Bed record not found.');
    }

    if (bed.status === 'OCCUPIED' && dto.status !== 'OCCUPIED') {
      const activeAdmission = await this.prisma.admission.findFirst({
        where: { bedId: id, status: 'ADMITTED' },
      });
      if (activeAdmission) {
        throw new BadRequestException(
          'Cannot change status of a bed with an active admission.',
        );
      }
    }

    return this.prisma.bed.update({
      where: { id },
      data: { status: dto.status },
      include: { room: true },
    });
  }

  // ==========================================
  // ADMISSIONS MANAGEMENT
  // ==========================================
  async admitPatient(
    clinicId: string,
    doctorId: string,
    dto: CreateAdmissionDto,
  ) {
    // 1. Validate Patient
    const patient = await this.prisma.patient.findUnique({
      where: { id: dto.patientId },
    });
    if (!patient || patient.clinicId !== clinicId) {
      throw new NotFoundException('Patient record not found.');
    }

    // Check if patient is already admitted
    const activePatientAdmission = await this.prisma.admission.findFirst({
      where: { patientId: dto.patientId, status: 'ADMITTED' },
    });
    if (activePatientAdmission) {
      throw new BadRequestException(
        'This patient is currently admitted under another active admission.',
      );
    }

    // 2. Validate Bed
    const bed = await this.prisma.bed.findUnique({
      where: { id: dto.bedId },
      include: { room: true },
    });
    if (!bed || bed.clinicId !== clinicId) {
      throw new NotFoundException('Bed record not found.');
    }
    if (bed.status !== 'AVAILABLE') {
      throw new BadRequestException(
        `Bed ${bed.bedNumber} is currently ${bed.status.toLowerCase()}.`,
      );
    }

    // 3. Generate Admission Number: ADM-YYYYMMDD-XXXX
    const dateStr = new Date().toISOString().split('T')[0].replace(/-/g, '');
    const count = await this.prisma.admission.count({
      where: {
        clinicId,
        admissionNumber: {
          startsWith: `ADM-${dateStr}-`,
        },
      },
    });
    const seq = (count + 1).toString().padStart(4, '0');
    const admissionNumber = `ADM-${dateStr}-${seq}`;

    // 4. Atomic transaction: create admission + mark bed OCCUPIED
    return this.prisma.$transaction(async (tx) => {
      await tx.bed.update({
        where: { id: dto.bedId },
        data: { status: 'OCCUPIED' },
      });

      return tx.admission.create({
        data: {
          clinicId,
          admissionNumber,
          patientId: dto.patientId,
          doctorId: dto.doctorId || doctorId,
          bedId: dto.bedId,
          reason: dto.reason,
          initialAssessment: dto.initialAssessment || null,
          status: 'ADMITTED',
          admissionDate: new Date(),
        },
        include: {
          patient: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              patientCode: true,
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
          bed: {
            include: {
              room: true,
            },
          },
        },
      });
    });
  }

  async findAllAdmissions(
    clinicId: string,
    query: {
      status?: string;
      patientId?: string;
      doctorId?: string;
      search?: string;
    },
  ) {
    const where: any = { clinicId };

    if (query.status) {
      where.status = query.status;
    }
    if (query.patientId) {
      where.patientId = query.patientId;
    }
    if (query.doctorId) {
      where.doctorId = query.doctorId;
    }
    if (query.search) {
      where.OR = [
        { admissionNumber: { contains: query.search, mode: 'insensitive' } },
        { reason: { contains: query.search, mode: 'insensitive' } },
        {
          patient: {
            OR: [
              { firstName: { contains: query.search, mode: 'insensitive' } },
              { lastName: { contains: query.search, mode: 'insensitive' } },
              { patientCode: { contains: query.search, mode: 'insensitive' } },
            ],
          },
        },
      ];
    }

    return this.prisma.admission.findMany({
      where,
      include: {
        patient: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            patientCode: true,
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
        bed: {
          include: {
            room: true,
          },
        },
        dailyLogs: {
          orderBy: { recordedAt: 'desc' },
        },
        dischargeSummary: true,
      },
      orderBy: { admissionDate: 'desc' },
    });
  }

  async findOneAdmission(id: string, clinicId: string) {
    const admission = await this.prisma.admission.findUnique({
      where: { id },
      include: {
        patient: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            patientCode: true,
            phone: true,
            dateOfBirth: true,
            gender: true,
            emergencyContact: true,
          },
        },
        doctor: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
          },
        },
        bed: {
          include: {
            room: true,
          },
        },
        dailyLogs: {
          include: {
            doctor: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
              },
            },
          },
          orderBy: { recordedAt: 'desc' },
        },
        dischargeSummary: true,
      },
    });

    if (!admission) {
      throw new NotFoundException('Admission file not found.');
    }
    if (admission.clinicId !== clinicId) {
      throw new ForbiddenException('Access denied to this record.');
    }

    return admission;
  }

  // ==========================================
  // INPATIENT DAILY LOGS (ROUNDS / NURSING)
  // ==========================================
  async addDailyLog(
    admissionId: string,
    clinicId: string,
    doctorId: string,
    dto: CreateIpdDailyLogDto,
  ) {
    const admission = await this.findOneAdmission(admissionId, clinicId);
    if (admission.status !== 'ADMITTED') {
      throw new BadRequestException(
        'Cannot add daily logs to a discharged admission.',
      );
    }

    return this.prisma.ipdDailyLog.create({
      data: {
        clinicId,
        admissionId,
        doctorId,
        logType: dto.logType,
        notes: dto.notes,
        vitals: dto.vitals || null,
        charges: Number(dto.charges) || 0,
        recordedAt: new Date(),
      },
      include: {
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

  // ==========================================
  // DISCHARGE & INVOICE WORKFLOW
  // ==========================================
  async dischargePatient(
    admissionId: string,
    clinicId: string,
    dto: DischargePatientDto,
  ) {
    const admission = await this.findOneAdmission(admissionId, clinicId);
    if (admission.status !== 'ADMITTED') {
      throw new BadRequestException(
        'Admission is already discharged or cancelled.',
      );
    }

    const now = new Date();
    const admDate = new Date(admission.admissionDate);
    const diffMs = Math.max(0, now.getTime() - admDate.getTime());
    const stayDays = Math.max(1, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
    const roomRate = admission.bed?.room?.pricePerDay || 0;
    const roomTotal = stayDays * roomRate;

    // Aggregate additional charges from daily logs
    const dailyChargesTotal = admission.dailyLogs.reduce(
      (acc, log) => acc + (log.charges || 0),
      0,
    );

    return this.prisma.$transaction(async (tx) => {
      // 1. Release Bed
      await tx.bed.update({
        where: { id: admission.bedId },
        data: { status: 'AVAILABLE' },
      });

      let createdInvoiceId: string | null = null;

      // 2. Generate Final Invoice if requested
      if (dto.createInvoice !== false) {
        const dateStr = now.toISOString().split('T')[0].replace(/-/g, '');
        const count = await tx.invoice.count({
          where: {
            clinicId,
            invoiceNumber: {
              startsWith: `INV-${dateStr}-`,
            },
          },
        });
        const seq = (count + 1).toString().padStart(4, '0');
        const invoiceNumber = `INV-${dateStr}-${seq}`;

        const invoiceItems: any[] = [
          {
            description: `IPD Stay: Room ${admission.bed?.room?.roomNumber} (${admission.bed?.room?.roomType}) - ${stayDays} day(s)`,
            price: roomRate,
            quantity: stayDays,
            total: roomTotal,
          },
        ];

        // Add itemized daily procedures if any
        admission.dailyLogs.forEach((log) => {
          if (log.charges > 0) {
            invoiceItems.push({
              description: `IPD ${log.logType.replace('_', ' ')}: ${log.notes.slice(0, 40)}...`,
              price: log.charges,
              quantity: 1,
              total: log.charges,
            });
          }
        });

        const subtotal = roomTotal + dailyChargesTotal;
        const total = subtotal;

        const newInvoice = await tx.invoice.create({
          data: {
            invoiceNumber,
            clinicId,
            patientId: admission.patientId,
            items: invoiceItems,
            subtotal,
            discount: 0,
            tax: 0,
            total,
            paid: 0,
            outstanding: total,
            status: 'PENDING',
            dueDate: now,
          },
        });

        createdInvoiceId = newInvoice.id;
      }

      // 3. Create Discharge Summary
      await tx.dischargeSummary.create({
        data: {
          clinicId,
          admissionId,
          finalDiagnosis: dto.finalDiagnosis,
          treatmentSummary: dto.treatmentSummary,
          dischargeMedications: dto.dischargeMedications || null,
          followUpAdvice: dto.followUpAdvice || null,
          invoiceId: createdInvoiceId,
          dischargedAt: now,
        },
      });

      // 4. Update Admission record
      return tx.admission.update({
        where: { id: admissionId },
        data: {
          status: 'DISCHARGED',
          dischargeDate: now,
          invoiceId: createdInvoiceId,
        },
        include: {
          patient: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              patientCode: true,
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
          bed: {
            include: {
              room: true,
            },
          },
          dailyLogs: true,
          dischargeSummary: true,
        },
      });
    });
  }
}
