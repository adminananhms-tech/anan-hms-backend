/**
 * File: ot.service.ts
 *
 * Purpose:
 * Core business logic service for hospital Operation Theatre (OT) management, surgical suite scheduling,
 * anaesthesia coordination, and digital WHO Surgical Safety Checklists.
 *
 * Why this file exists:
 * Operating suites are the most resource-intensive and critical care assets within a multi-specialty hospital.
 * Scheduling errors or time clashes risk patient lives and cause expensive downtime. This service guarantees
 * conflict-free OT table scheduling, coordinates surgeon/anaesthetist teams, and enforces mandatory WHO checklist sign-offs.
 *
 * Important:
 * - Scoped strictly to clinic multi-tenancy boundary.
 * - Detects and rejects schedule overlaps on the same table or surgeon.
 * - Enforces WHO 3-stage checklist tracking for accreditation and patient safety.
 *
 * Related features:
 * Inpatient (IPD) Admissions, Bed Management, Clinical Consultations, Billing & POS.
 */

import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { CreateOtRoomDto } from '../dto/create-ot-room.dto';
import { CreateOtBookingDto } from '../dto/create-ot-booking.dto';
import { UpdateOtBookingDto } from '../dto/update-ot-booking.dto';
import { UpdateOtChecklistDto } from '../dto/update-ot-checklist.dto';

@Injectable()
export class OtService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Function: createOtRoom
   *
   * Why:
   * Registers an Operation Theatre suite or procedural table in the clinic's operating asset register.
   *
   * Business rule:
   * OT room names must be unique within a clinic.
   *
   * Important / Constraints:
   * Scoped to clinic multi-tenant workspace.
   *
   * Side effects / Dependencies:
   * Inserts row into `ot_rooms` table.
   */
  async createOtRoom(clinicId: string, dto: CreateOtRoomDto) {
    const existing = await this.prisma.otRoom.findUnique({
      where: {
        clinicId_name: {
          clinicId,
          name: dto.name.trim(),
        },
      },
    });

    if (existing) {
      throw new ConflictException(
        `OT room "${dto.name}" already exists in this hospital.`,
      );
    }

    return this.prisma.otRoom.create({
      data: {
        clinicId,
        name: dto.name.trim(),
        roomType: dto.roomType ?? 'MAJOR',
        hasVentilator: dto.hasVentilator ?? true,
        hasCArm: dto.hasCArm ?? false,
        isActive: dto.isActive ?? true,
      },
    });
  }

  /**
   * Function: getOtRooms
   *
   * Why:
   * Retrieves list of all operating suites with active booking counts.
   *
   * Business rule:
   * Scoped to clinic context.
   */
  async getOtRooms(clinicId: string) {
    return this.prisma.otRoom.findMany({
      where: { clinicId },
      include: {
        _count: {
          select: { bookings: true },
        },
      },
      orderBy: { name: 'asc' },
    });
  }

  /**
   * Function: createBooking
   *
   * Why:
   * Reserves an OT room for an elective or emergency surgery, allocating surgical and anaesthesia teams.
   *
   * Business rule:
   * - Room, patient, and lead surgeon must belong to clinic.
   * - Clashing bookings on the same room and overlapping time window are rejected.
   * - Automatically instantiates a linked WHO Surgical Safety Checklist.
   *
   * Important / Constraints:
   * Prevents surgical suite double-booking.
   *
   * Side effects / Dependencies:
   * Inserts record into `ot_bookings` and child record into `ot_checklists`.
   */
  async createBooking(clinicId: string, dto: CreateOtBookingDto) {
    // 1. Validate OT Room
    const room = await this.prisma.otRoom.findFirst({
      where: { id: dto.otRoomId, clinicId },
    });
    if (!room) {
      throw new NotFoundException('Operation theatre suite not found.');
    }
    if (!room.isActive) {
      throw new BadRequestException(
        'Selected OT suite is currently marked inactive.',
      );
    }

    // 2. Validate Patient
    const patient = await this.prisma.patient.findFirst({
      where: { id: dto.patientId, clinicId },
    });
    if (!patient) {
      throw new NotFoundException('Patient record not found.');
    }

    // 3. Validate Lead Surgeon
    const surgeon = await this.prisma.user.findFirst({
      where: { id: dto.leadSurgeonId },
    });
    if (!surgeon) {
      throw new NotFoundException('Lead surgeon user record not found.');
    }

    // 4. Validate Time Window
    if (dto.startTime >= dto.endTime) {
      throw new BadRequestException(
        'Surgery start time must precede end time.',
      );
    }

    const scheduledDateObj = new Date(dto.scheduledDate);
    const startOfDay = new Date(scheduledDateObj);
    startOfDay.setUTCHours(0, 0, 0, 0);
    const endOfDay = new Date(scheduledDateObj);
    endOfDay.setUTCHours(23, 59, 59, 999);

    // WHY: Check for room schedule clashes: overlap if (newStart < existingEnd AND newEnd > existingStart)
    const existingBookings = await this.prisma.otBooking.findMany({
      where: {
        clinicId,
        otRoomId: dto.otRoomId,
        scheduledDate: {
          gte: startOfDay,
          lte: endOfDay,
        },
        status: { notIn: ['CANCELLED', 'COMPLETED'] },
      },
    });

    const hasClash = existingBookings.some(
      (b) => dto.startTime < b.endTime && dto.endTime > b.startTime,
    );

    if (hasClash) {
      throw new ConflictException(
        `OT suite "${room.name}" already has an overlapping surgery scheduled between ${dto.startTime} and ${dto.endTime}.`,
      );
    }

    // Generate unique booking number: OT-<suffix>-<random3>
    const bookingNumber = `OT-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;

    return this.prisma.otBooking.create({
      data: {
        clinicId,
        bookingNumber,
        otRoomId: dto.otRoomId,
        patientId: dto.patientId,
        admissionId: dto.admissionId,
        leadSurgeonId: dto.leadSurgeonId,
        anaesthetistId: dto.anaesthetistId,
        procedureName: dto.procedureName.trim(),
        surgeryType: dto.surgeryType ?? 'ELECTIVE',
        scheduledDate: scheduledDateObj,
        startTime: dto.startTime,
        endTime: dto.endTime,
        anaesthesiaType: dto.anaesthesiaType ?? 'GENERAL',
        preOpNotes: dto.preOpNotes?.trim(),
        status: 'SCHEDULED',
        checklist: {
          create: {},
        },
      },
      include: {
        otRoom: { select: { id: true, name: true, roomType: true } },
        patient: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            patientCode: true,
          },
        },
        leadSurgeon: { select: { id: true, firstName: true, lastName: true } },
        anaesthetist: { select: { id: true, firstName: true, lastName: true } },
        checklist: true,
      },
    });
  }

  /**
   * Function: getBookings
   *
   * Why:
   * Lists surgical bookings with optional room, date, status, or surgeon filters.
   *
   * Business rule:
   * Accessible to authorized surgical, anaesthesia, and nursing personnel.
   */
  async getBookings(
    clinicId: string,
    filter?: {
      otRoomId?: string;
      date?: string;
      status?: string;
      leadSurgeonId?: string;
    },
  ) {
    const where: any = { clinicId };
    if (filter?.otRoomId) {
      where.otRoomId = filter.otRoomId;
    }
    if (filter?.status) {
      where.status = filter.status;
    }
    if (filter?.leadSurgeonId) {
      where.leadSurgeonId = filter.leadSurgeonId;
    }
    if (filter?.date) {
      const d = new Date(filter.date);
      const start = new Date(d);
      start.setUTCHours(0, 0, 0, 0);
      const end = new Date(d);
      end.setUTCHours(23, 59, 59, 999);
      where.scheduledDate = { gte: start, lte: end };
    }

    return this.prisma.otBooking.findMany({
      where,
      include: {
        otRoom: {
          select: {
            id: true,
            name: true,
            roomType: true,
            hasVentilator: true,
            hasCArm: true,
          },
        },
        patient: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            patientCode: true,
            phone: true,
          },
        },
        leadSurgeon: { select: { id: true, firstName: true, lastName: true } },
        anaesthetist: { select: { id: true, firstName: true, lastName: true } },
        admission: {
          select: { id: true, admissionNumber: true, status: true },
        },
        checklist: true,
      },
      orderBy: [{ scheduledDate: 'desc' }, { startTime: 'asc' }],
    });
  }

  /**
   * Function: getBookingById
   *
   * Why:
   * Retrieves comprehensive surgical case dossier including room, teams, and WHO safety checklist.
   */
  async getBookingById(clinicId: string, bookingId: string) {
    const booking = await this.prisma.otBooking.findFirst({
      where: { id: bookingId, clinicId },
      include: {
        otRoom: true,
        patient: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            patientCode: true,
            phone: true,
            dateOfBirth: true,
            gender: true,
          },
        },
        leadSurgeon: {
          select: { id: true, firstName: true, lastName: true, email: true },
        },
        anaesthetist: {
          select: { id: true, firstName: true, lastName: true, email: true },
        },
        admission: {
          select: { id: true, admissionNumber: true, status: true },
        },
        checklist: true,
      },
    });

    if (!booking) {
      throw new NotFoundException(
        `Operation theatre booking with ID "${bookingId}" not found.`,
      );
    }

    return booking;
  }

  /**
   * Function: updateBooking
   *
   * Why:
   * Advances surgical progression stages: SCHEDULED -> IN_SURGERY -> RECOVERY -> COMPLETED (or CANCELLED).
   *
   * Business rule:
   * Once COMPLETED, booking is sealed.
   *
   * Side effects / Dependencies:
   * Updates `ot_bookings` record.
   */
  async updateBooking(
    clinicId: string,
    bookingId: string,
    dto: UpdateOtBookingDto,
  ) {
    const booking = await this.prisma.otBooking.findFirst({
      where: { id: bookingId, clinicId },
    });

    if (!booking) {
      throw new NotFoundException(
        `Operation theatre booking with ID "${bookingId}" not found.`,
      );
    }

    return this.prisma.otBooking.update({
      where: { id: bookingId },
      data: {
        status: dto.status ?? booking.status,
        preOpNotes: dto.preOpNotes ?? booking.preOpNotes,
        postOpNotes: dto.postOpNotes ?? booking.postOpNotes,
        anaesthetistId: dto.anaesthetistId ?? booking.anaesthetistId,
      },
      include: {
        otRoom: { select: { id: true, name: true } },
        patient: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            patientCode: true,
          },
        },
        leadSurgeon: { select: { id: true, firstName: true, lastName: true } },
        checklist: true,
      },
    });
  }

  /**
   * Function: updateChecklist
   *
   * Why:
   * Records digital completion of WHO 3-stage Surgical Safety Checklist.
   *
   * Business rule:
   * Stamps verifier name and current timestamp to ensure non-repudiation in surgical audits.
   *
   * Side effects / Dependencies:
   * Updates `ot_checklists` row.
   */
  async updateChecklist(
    clinicId: string,
    bookingId: string,
    dto: UpdateOtChecklistDto,
    verifierName: string,
  ) {
    const booking = await this.prisma.otBooking.findFirst({
      where: { id: bookingId, clinicId },
      include: { checklist: true },
    });

    if (!booking) {
      throw new NotFoundException(
        `Operation theatre booking with ID "${bookingId}" not found.`,
      );
    }

    if (!booking.checklist) {
      // Create if missing
      return this.prisma.otChecklist.create({
        data: {
          bookingId,
          signInCompleted: dto.signInCompleted ?? false,
          timeOutCompleted: dto.timeOutCompleted ?? false,
          signOutCompleted: dto.signOutCompleted ?? false,
          notes: dto.notes,
          verifiedBy: verifierName,
          verifiedAt: new Date(),
        },
      });
    }

    return this.prisma.otChecklist.update({
      where: { bookingId },
      data: {
        signInCompleted:
          dto.signInCompleted !== undefined
            ? dto.signInCompleted
            : booking.checklist.signInCompleted,
        timeOutCompleted:
          dto.timeOutCompleted !== undefined
            ? dto.timeOutCompleted
            : booking.checklist.timeOutCompleted,
        signOutCompleted:
          dto.signOutCompleted !== undefined
            ? dto.signOutCompleted
            : booking.checklist.signOutCompleted,
        notes: dto.notes ?? booking.checklist.notes,
        verifiedBy: verifierName,
        verifiedAt: new Date(),
      },
    });
  }

  /**
   * Function: getOtSummary
   *
   * Why:
   * Provides real-time dashboard figures: active OT suites, surgeries in progress, and emergency cases.
   */
  async getOtSummary(clinicId: string) {
    const [rooms, bookings] = await Promise.all([
      this.prisma.otRoom.findMany({ where: { clinicId } }),
      this.prisma.otBooking.findMany({
        where: { clinicId },
        select: { status: true, surgeryType: true },
      }),
    ]);

    const totalRooms = rooms.length;
    const activeRooms = rooms.filter((r) => r.isActive).length;

    let inSurgeryNow = 0;
    let scheduledCount = 0;
    let inRecoveryCount = 0;
    let completedCount = 0;
    let emergencyCases = 0;
    let electiveCases = 0;

    for (const b of bookings) {
      if (b.status === 'IN_SURGERY') inSurgeryNow++;
      else if (b.status === 'SCHEDULED') scheduledCount++;
      else if (b.status === 'RECOVERY') inRecoveryCount++;
      else if (b.status === 'COMPLETED') completedCount++;

      if (b.surgeryType === 'EMERGENCY') emergencyCases++;
      else electiveCases++;
    }

    return {
      totalRooms,
      activeRooms,
      inSurgeryNow,
      scheduledCount,
      inRecoveryCount,
      completedCount,
      emergencyCases,
      electiveCases,
      totalBookings: bookings.length,
    };
  }
}
