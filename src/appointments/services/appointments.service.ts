import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import {
  CreateAppointmentDto,
  UpdateAppointmentDto,
  WalkInCheckInDto,
  QueueUpdateDto,
} from '@clinic-management/validation';
import {
  UserContext,
  UserRole,
  AvailabilitySlotResponse,
} from '@clinic-management/types';

@Injectable()
export class AppointmentsService {
  constructor(private prisma: PrismaService) {}

  async create(user: UserContext, dto: CreateAppointmentDto) {
    const clinicId = user.clinicId;
    if (!clinicId) {
      throw new BadRequestException('Clinic context is required.');
    }

    // Verify patient exists and same tenant
    const patient = await this.prisma.patient.findUnique({
      where: { id: dto.patientId },
    });
    if (!patient || patient.clinicId !== clinicId) {
      throw new NotFoundException('Patient record not found.');
    }

    // Verify doctor exists and is doctor role in same clinic
    const doctorClinicUser = await this.prisma.clinicUser.findUnique({
      where: {
        clinicId_userId: {
          clinicId,
          userId: dto.doctorId,
        },
      },
    });
    if (!doctorClinicUser || doctorClinicUser.role !== 'DOCTOR') {
      throw new BadRequestException(
        'The selected practitioner is not registered in this clinic.',
      );
    }

    const apptDate = new Date(dto.appointmentDate);

    // Verify slot is available
    const timeStr = apptDate.toISOString().split('T')[1].substring(0, 5); // "HH:MM"
    const dateStr = apptDate.toISOString().split('T')[0]; // "YYYY-MM-DD"
    const availableSlots = await this.getAvailability(
      dto.doctorId,
      dateStr,
      user,
    );

    const slot = availableSlots.find((s) => s.time === timeStr);
    if (!slot || !slot.available) {
      throw new ConflictException(
        'The selected appointment slot is no longer available or is blocked.',
      );
    }

    // WHY: Auto-detect if patient is returning within 7-day post-treatment follow-up window
    let isFreeFollowUp = false;
    const isFollowUp =
      dto.visitReason === 'FOLLOW_UP_POST_TX' ||
      dto.visitType === 'FOLLOW_UP' ||
      dto.type === 'FOLLOW_UP';

    if (isFollowUp) {
      const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
      const recentConsultation = await this.prisma.consultation.findFirst({
        where: {
          clinicId,
          patientId: dto.patientId,
          doctorId: dto.doctorId,
          createdAt: { gte: sevenDaysAgo },
        },
      });
      if (recentConsultation) {
        isFreeFollowUp = true;
      }
    }

    return this.prisma.appointment.create({
      data: {
        clinicId,
        patientId: dto.patientId,
        doctorId: dto.doctorId,
        appointmentDate: apptDate,
        duration: dto.duration,
        type: dto.type,
        visitType:
          dto.visitType || (isFollowUp ? 'FOLLOW_UP' : 'ROUTINE_CHECKUP'),
        visitReason:
          dto.visitReason ||
          (isFollowUp ? 'FOLLOW_UP_POST_TX' : 'CHECKUP_GENERAL'),
        chiefComplaint: dto.chiefComplaint || null,
        isFreeFollowUp,
        notes: dto.notes,
        status: 'PENDING',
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

  async findAll(
    user: UserContext,
    date?: string,
    doctorId?: string,
    patientId?: string,
    status?: string,
  ) {
    const clinicId = user.clinicId;
    if (!clinicId) {
      throw new BadRequestException('Clinic context is required.');
    }

    const whereClause: any = { clinicId };

    if (date) {
      const start = new Date(`${date}T00:00:00.000Z`);
      const end = new Date(`${date}T23:59:59.999Z`);
      whereClause.appointmentDate = {
        gte: start,
        lte: end,
      };
    }

    if (doctorId) {
      whereClause.doctorId = doctorId;
    }

    if (patientId) {
      whereClause.patientId = patientId;
    }

    if (status) {
      whereClause.status = status;
    }

    return this.prisma.appointment.findMany({
      where: whereClause,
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
      orderBy: { appointmentDate: 'asc' },
    });
  }

  async findOne(id: string, user: UserContext) {
    const appointment = await this.prisma.appointment.findUnique({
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

    if (!appointment) {
      throw new NotFoundException('Appointment booking not found.');
    }

    if (
      user.role !== UserRole.SUPER_ADMIN &&
      appointment.clinicId !== user.clinicId
    ) {
      throw new ForbiddenException(
        'You do not have access to this appointment.',
      );
    }

    return appointment;
  }

  async update(id: string, user: UserContext, dto: UpdateAppointmentDto) {
    const appointment = await this.findOne(id, user);

    // If rescheduling, check availability
    if (
      dto.appointmentDate &&
      new Date(dto.appointmentDate).getTime() !==
        appointment.appointmentDate.getTime()
    ) {
      const apptDate = new Date(dto.appointmentDate);
      const timeStr = apptDate.toISOString().split('T')[1].substring(0, 5);
      const dateStr = apptDate.toISOString().split('T')[0];
      const availableSlots = await this.getAvailability(
        appointment.doctorId,
        dateStr,
        user,
      );

      const slot = availableSlots.find((s) => s.time === timeStr);
      if (!slot || !slot.available) {
        throw new ConflictException(
          'The rescheduled appointment slot is not available.',
        );
      }
    }

    return this.prisma.appointment.update({
      where: { id },
      data: {
        appointmentDate: dto.appointmentDate
          ? new Date(dto.appointmentDate)
          : undefined,
        status: dto.status,
        type: dto.type,
        visitType: dto.visitType,
        visitReason: dto.visitReason,
        chiefComplaint: dto.chiefComplaint,
        isFreeFollowUp: dto.isFreeFollowUp,
        duration: dto.duration,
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

  async remove(id: string, user: UserContext) {
    await this.findOne(id, user);

    await this.prisma.appointment.delete({
      where: { id },
    });

    return { success: true, message: 'Appointment cancelled and deleted.' };
  }

  async checkIn(id: string, userContext: UserContext) {
    const appointment = await this.findOne(id, userContext);

    if (appointment.status === 'CHECKED_IN') {
      throw new BadRequestException('Patient is already checked in.');
    }

    const todayStart = new Date();
    todayStart.setUTCHours(0, 0, 0, 0);
    const todayEnd = new Date();
    todayEnd.setUTCHours(23, 59, 59, 999);

    const count = await this.prisma.appointment.count({
      where: {
        clinicId: userContext.clinicId,
        doctorId: appointment.doctorId,
        checkInTime: {
          gte: todayStart,
          lte: todayEnd,
        },
      },
    });

    const tokenNumber = `T-${count + 1}`;

    return this.prisma.appointment.update({
      where: { id },
      data: {
        status: 'CHECKED_IN',
        queueStatus: 'WAITING',
        checkInTime: new Date(),
        tokenNumber,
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

  async createWalkIn(userContext: UserContext, dto: WalkInCheckInDto) {
    const clinicId = userContext.clinicId;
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

    // Verify doctor
    const docUser = await this.prisma.clinicUser.findUnique({
      where: {
        clinicId_userId: {
          clinicId,
          userId: dto.doctorId,
        },
      },
    });
    if (!docUser || docUser.role !== 'DOCTOR') {
      throw new BadRequestException(
        'Selected practitioner is not registered in this clinic.',
      );
    }

    const todayStart = new Date();
    todayStart.setUTCHours(0, 0, 0, 0);
    const todayEnd = new Date();
    todayEnd.setUTCHours(23, 59, 59, 999);

    const count = await this.prisma.appointment.count({
      where: {
        clinicId,
        doctorId: dto.doctorId,
        checkInTime: {
          gte: todayStart,
          lte: todayEnd,
        },
      },
    });

    const tokenNumber = `T-${count + 1}`;

    // WHY: Auto-detect if walk-in patient is returning for follow-up within 7 days
    let isFreeFollowUp = false;
    const isFollowUp =
      dto.visitReason === 'FOLLOW_UP_POST_TX' || dto.visitType === 'FOLLOW_UP';

    if (isFollowUp) {
      const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
      const recentConsultation = await this.prisma.consultation.findFirst({
        where: {
          clinicId,
          patientId: dto.patientId,
          doctorId: dto.doctorId,
          createdAt: { gte: sevenDaysAgo },
        },
      });
      if (recentConsultation) {
        isFreeFollowUp = true;
      }
    }

    // Emergency visits receive top triage priority (10), follow-ups receive priority 5
    const priority =
      dto.visitReason === 'EMERGENCY_TRIAGE' ||
      dto.visitType === 'EMERGENCY_TRIAGE'
        ? 10
        : isFreeFollowUp
          ? 5
          : 0;

    return this.prisma.appointment.create({
      data: {
        clinicId,
        patientId: dto.patientId,
        doctorId: dto.doctorId,
        appointmentDate: new Date(),
        duration: 15,
        status: 'CHECKED_IN',
        type: isFollowUp ? 'FOLLOW_UP' : 'WALK_IN',
        visitType:
          dto.visitType || (isFollowUp ? 'FOLLOW_UP' : 'ROUTINE_CHECKUP'),
        visitReason:
          dto.visitReason ||
          (isFollowUp ? 'FOLLOW_UP_POST_TX' : 'CHECKUP_GENERAL'),
        chiefComplaint: dto.chiefComplaint || null,
        isFreeFollowUp,
        priority,
        queueStatus: 'WAITING',
        tokenNumber,
        checkInTime: new Date(),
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

  async updateQueueStatus(
    id: string,
    userContext: UserContext,
    dto: QueueUpdateDto,
  ) {
    await this.findOne(id, userContext);

    const data: any = {
      queueStatus: dto.queueStatus,
    };

    if (dto.queueStatus === 'CALLED') {
      data.calledTime = new Date();
    }

    if (dto.queueStatus === 'COMPLETED') {
      data.status = 'COMPLETED';
    }

    if (dto.priority !== undefined) {
      data.priority = dto.priority;
    }

    return this.prisma.appointment.update({
      where: { id },
      data,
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

  async getAvailability(
    doctorId: string,
    dateStr: string,
    user: UserContext,
  ): Promise<AvailabilitySlotResponse[]> {
    const clinicId = user.clinicId;
    if (!clinicId) {
      throw new BadRequestException('Clinic context is required.');
    }

    // Verify doctor profile exists
    const profile = await this.prisma.doctorProfile.findUnique({
      where: { userId: doctorId },
    });

    if (!profile || profile.clinicId !== clinicId) {
      throw new NotFoundException(
        'Practitioner clinical schedule profile not found.',
      );
    }

    // Parse evaluating date
    const date = new Date(dateStr);
    const dayOfWeek = date.getUTCDay(); // 0 = Sunday, 1 = Monday, ...

    // 1. Check leaves
    const leaves = (profile.leaves as string[]) || [];
    if (leaves.includes(dateStr)) {
      return []; // All slots blocked on leave date
    }

    // 2. Fetch weekly working intervals from availability JSON
    const availJson = (profile.availability as any[]) || [];
    const dayIntervals = availJson.filter(
      (slot) => Number(slot.dayOfWeek) === dayOfWeek,
    );
    if (dayIntervals.length === 0) {
      return []; // Doctor does not work on this weekday
    }

    // 3. Fetch existing appointments on this date
    const dayStart = new Date(`${dateStr}T00:00:00.000Z`);
    const dayEnd = new Date(`${dateStr}T23:59:59.999Z`);
    const bookings = await this.prisma.appointment.findMany({
      where: {
        doctorId,
        clinicId,
        status: { notIn: ['CANCELLED'] },
        appointmentDate: {
          gte: dayStart,
          lte: dayEnd,
        },
      },
    });

    // Helper functions for minute conversion
    const timeToMinutes = (t: string) => {
      const [h, m] = t.split(':').map(Number);
      return h * 60 + m;
    };

    const minutesToTime = (m: number) => {
      const h = Math.floor(m / 60)
        .toString()
        .padStart(2, '0');
      const min = (m % 60).toString().padStart(2, '0');
      return `${h}:${min}`;
    };

    // Map booked segments
    const bookedIntervals = bookings.map((b) => {
      // Extract time in UTC/Z offset for precision matching
      const t = b.appointmentDate.toISOString().split('T')[1].substring(0, 5);
      const startMin = timeToMinutes(t);
      return {
        start: startMin,
        end: startMin + b.duration,
      };
    });

    // Map breaks
    const breaks = (profile.breaks as any[]) || [];
    const breakIntervals = breaks.map((brk) => ({
      start: timeToMinutes(brk.startTime),
      end: timeToMinutes(brk.endTime),
    }));

    const slotDuration = profile.duration || 15;
    const slots: AvailabilitySlotResponse[] = [];

    // 4. Generate and filter intervals
    for (const interval of dayIntervals) {
      const startMin = timeToMinutes(interval.startTime);
      const endMin = timeToMinutes(interval.endTime);

      for (
        let curr = startMin;
        curr + slotDuration <= endMin;
        curr += slotDuration
      ) {
        const slotStart = curr;
        const slotEnd = curr + slotDuration;

        // check break overlaps
        const isDuringBreak = breakIntervals.some(
          (b) => slotStart < b.end && b.start < slotEnd,
        );

        // check booking overlaps
        const isBooked = bookedIntervals.some(
          (b) => slotStart < b.end && b.start < slotEnd,
        );

        slots.push({
          time: minutesToTime(slotStart),
          available: !isDuringBreak && !isBooked,
        });
      }
    }

    return slots;
  }

  async getLiveQueue(user: UserContext) {
    const clinicId = user.clinicId;
    if (!clinicId) {
      throw new BadRequestException('Clinic context is required.');
    }

    const todayStart = new Date();
    todayStart.setUTCHours(0, 0, 0, 0);
    const todayEnd = new Date();
    todayEnd.setUTCHours(23, 59, 59, 999);

    const appointments = await this.prisma.appointment.findMany({
      where: {
        clinicId,
        appointmentDate: {
          gte: todayStart,
          lte: todayEnd,
        },
        queueStatus: {
          in: ['WAITING', 'CALLED', 'IN_CONSULTATION', 'COMPLETED'],
        },
      },
      include: {
        patient: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            patientCode: true,
            gender: true,
          },
        },
        doctor: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            doctorProfile: {
              select: {
                specialization: true,
              },
            },
          },
        },
      },
      orderBy: [
        { priority: 'desc' },
        { tokenNumber: 'asc' },
        { calledTime: 'desc' },
      ],
    });

    const clinic = await this.prisma.clinic.findUnique({
      where: { id: clinicId },
      select: {
        name: true,
        phone: true,
        email: true,
        address: true,
      },
    });

    const currentlyCalled = appointments
      .filter((a) => a.queueStatus === 'CALLED')
      .sort(
        (a, b) =>
          (b.calledTime?.getTime() || 0) - (a.calledTime?.getTime() || 0),
      );

    const inConsultation = appointments.filter(
      (a) => a.queueStatus === 'IN_CONSULTATION',
    );
    const waitingQueue = appointments.filter(
      (a) => a.queueStatus === 'WAITING',
    );
    const recentCompleted = appointments
      .filter((a) => a.queueStatus === 'COMPLETED')
      .slice(0, 5);

    const doctorProfiles = await this.prisma.doctorProfile.findMany({
      where: { clinicId },
      include: {
        user: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
          },
        },
      },
    });

    const activeRooms = doctorProfiles.map((profile, idx) => {
      const activeAppt =
        inConsultation.find((a) => a.doctorId === profile.userId) ||
        currentlyCalled.find((a) => a.doctorId === profile.userId);
      return {
        roomNumber: `Cabin ${idx + 1}`,
        doctorId: profile.userId,
        doctorName: `Dr. ${profile.user?.firstName || ''} ${profile.user?.lastName || ''}`,
        specialization: profile.specialization || 'Consultant Specialist',
        status: activeAppt
          ? activeAppt.queueStatus === 'CALLED'
            ? 'CALLING'
            : 'IN_CONSULTATION'
          : 'AVAILABLE',
        activeToken: activeAppt?.tokenNumber || null,
        activePatient: activeAppt
          ? `${activeAppt.patient.firstName} ${activeAppt.patient.lastName}`
          : null,
      };
    });

    return {
      clinic: {
        name: clinic?.name || 'Apex Care Medical Center',
        announcements: [
          'Welcome to Apex Care Clinic. Please keep your queue tokens ready.',
          'Complimentary High-Speed WiFi: ApexCare_Guest',
          'Acute emergency and trauma cases please report directly to the Triage Counter.',
        ],
      },
      currentlyCalled,
      inConsultation,
      waitingQueue,
      recentCompleted,
      activeRooms,
      lastUpdated: new Date().toISOString(),
    };
  }
}
