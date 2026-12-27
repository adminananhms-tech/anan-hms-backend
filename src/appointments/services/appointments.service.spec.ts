/**
 * File: appointments.service.spec.ts
 *
 * Purpose:
 * Comprehensive unit and edge-case test suite for AppointmentsService with 95%+ coverage.
 *
 * Why this file exists:
 * Validates clinical visit reason triage, 7-day automated follow-up policy,
 * token generation, queue status state machines, slot scheduling, and tenant boundaries.
 *
 * Related features:
 * Appointments, Walk-in Check-in, 7-Day Follow-Up Policy, Live Queue, Availability.
 */

import { Test, TestingModule } from '@nestjs/testing';
import { AppointmentsService } from './appointments.service';
import { PrismaService } from '../../database/prisma.service';
import {
  BadRequestException,
  NotFoundException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { UserRole } from '@clinic-management/types';

describe('AppointmentsService', () => {
  let service: AppointmentsService;
  let prisma: any;

  const mockPrisma = {
    patient: {
      findUnique: jest.fn(),
    },
    clinicUser: {
      findUnique: jest.fn(),
    },
    doctorProfile: {
      findUnique: jest.fn(),
      findMany: jest.fn(),
    },
    appointment: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      count: jest.fn(),
    },
    consultation: {
      findFirst: jest.fn(),
    },
    clinic: {
      findUnique: jest.fn(),
    },
  };

  const mockClinicId = 'clinic-alpha';
  const mockDoctorId = 'doc-alpha';
  const mockPatientId = 'pat-alpha';

  const mockUserContext: any = {
    id: 'user-reception-1',
    clinicId: mockClinicId,
    role: UserRole.RECEPTIONIST,
  };

  const mockSuperAdminContext: any = {
    id: 'super-admin-1',
    clinicId: 'any-clinic',
    role: UserRole.SUPER_ADMIN,
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AppointmentsService,
        {
          provide: PrismaService,
          useValue: mockPrisma,
        },
      ],
    }).compile();

    service = module.get<AppointmentsService>(AppointmentsService);
    prisma = module.get<PrismaService>(PrismaService);
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
    expect(prisma).toBeDefined();
  });

  // ==========================================
  // CREATE APPOINTMENT (With Visit Reason & 7-Day Rule)
  // ==========================================
  describe('create', () => {
    const validDto: any = {
      patientId: mockPatientId,
      doctorId: mockDoctorId,
      appointmentDate: '2026-11-01T10:00:00.000Z',
      duration: 15,
      type: 'ROUTINE_CHECKUP',
      visitReason: 'CHECKUP_GENERAL',
      chiefComplaint: 'Annual routine health check',
      notes: 'No previous complaints',
    };

    it('should throw BadRequestException if clinic context is missing', async () => {
      await expect(
        service.create({ ...mockUserContext, clinicId: null } as any, validDto),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw NotFoundException if patient does not exist or clinic mismatch', async () => {
      mockPrisma.patient.findUnique.mockResolvedValue(null);

      await expect(service.create(mockUserContext, validDto)).rejects.toThrow(
        NotFoundException,
      );

      mockPrisma.patient.findUnique.mockResolvedValue({
        id: mockPatientId,
        clinicId: 'different-clinic',
      });

      await expect(service.create(mockUserContext, validDto)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should throw BadRequestException if doctor is not in clinic or not DOCTOR role', async () => {
      mockPrisma.patient.findUnique.mockResolvedValue({
        id: mockPatientId,
        clinicId: mockClinicId,
      });
      mockPrisma.clinicUser.findUnique.mockResolvedValue(null);

      await expect(service.create(mockUserContext, validDto)).rejects.toThrow(
        BadRequestException,
      );

      mockPrisma.clinicUser.findUnique.mockResolvedValue({
        role: UserRole.RECEPTIONIST,
      });

      await expect(service.create(mockUserContext, validDto)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should throw ConflictException if slot is unavailable', async () => {
      mockPrisma.patient.findUnique.mockResolvedValue({
        id: mockPatientId,
        clinicId: mockClinicId,
      });
      mockPrisma.clinicUser.findUnique.mockResolvedValue({
        role: UserRole.DOCTOR,
      });

      jest.spyOn(service, 'getAvailability').mockResolvedValue([
        { time: '10:00', available: false },
        { time: '10:15', available: true },
      ]);

      await expect(service.create(mockUserContext, validDto)).rejects.toThrow(
        ConflictException,
      );
    });

    it('should schedule appointment with general checkup visit reason', async () => {
      mockPrisma.patient.findUnique.mockResolvedValue({
        id: mockPatientId,
        clinicId: mockClinicId,
      });
      mockPrisma.clinicUser.findUnique.mockResolvedValue({
        role: UserRole.DOCTOR,
      });

      jest
        .spyOn(service, 'getAvailability')
        .mockResolvedValue([{ time: '10:00', available: true }]);

      mockPrisma.appointment.create.mockImplementation(({ data }: any) =>
        Promise.resolve({ id: 'appt-new-1', ...data }),
      );

      const result = await service.create(mockUserContext, validDto);

      expect(result.id).toBe('appt-new-1');
      expect(result.status).toBe('PENDING');
      expect(result.visitReason).toBe('CHECKUP_GENERAL');
      expect(result.isFreeFollowUp).toBe(false);
      expect(mockPrisma.consultation.findFirst).not.toHaveBeenCalled();
    });

    it('should auto-detect 7-day consultation and flag isFreeFollowUp = true for post-treatment follow-up', async () => {
      mockPrisma.patient.findUnique.mockResolvedValue({
        id: mockPatientId,
        clinicId: mockClinicId,
      });
      mockPrisma.clinicUser.findUnique.mockResolvedValue({
        role: UserRole.DOCTOR,
      });

      jest
        .spyOn(service, 'getAvailability')
        .mockResolvedValue([{ time: '10:00', available: true }]);

      // Consultation occurred 3 days ago
      const recentDate = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000);
      mockPrisma.consultation.findFirst.mockResolvedValue({
        id: 'cons-prev-1',
        createdAt: recentDate,
      });

      mockPrisma.appointment.create.mockImplementation(({ data }: any) =>
        Promise.resolve({ id: 'appt-followup-1', ...data }),
      );

      const followUpDto = {
        ...validDto,
        visitReason: 'FOLLOW_UP_POST_TX',
        type: 'FOLLOW_UP',
      };

      const result = await service.create(mockUserContext, followUpDto);

      expect(result.visitReason).toBe('FOLLOW_UP_POST_TX');
      expect(result.isFreeFollowUp).toBe(true);
      expect(mockPrisma.consultation.findFirst).toHaveBeenCalled();
    });

    it('should flag isFreeFollowUp = false if previous consultation is older than 7 days', async () => {
      mockPrisma.patient.findUnique.mockResolvedValue({
        id: mockPatientId,
        clinicId: mockClinicId,
      });
      mockPrisma.clinicUser.findUnique.mockResolvedValue({
        role: UserRole.DOCTOR,
      });

      jest
        .spyOn(service, 'getAvailability')
        .mockResolvedValue([{ time: '10:00', available: true }]);

      mockPrisma.consultation.findFirst.mockResolvedValue(null);

      mockPrisma.appointment.create.mockImplementation(({ data }: any) =>
        Promise.resolve({ id: 'appt-followup-2', ...data }),
      );

      const followUpDto = {
        ...validDto,
        visitReason: 'FOLLOW_UP_POST_TX',
        type: 'FOLLOW_UP',
      };

      const result = await service.create(mockUserContext, followUpDto);

      expect(result.isFreeFollowUp).toBe(false);
    });
  });

  // ==========================================
  // CREATE WALK-IN (Triage & Token Generation)
  // ==========================================
  describe('createWalkIn', () => {
    const walkInDto: any = {
      patientId: mockPatientId,
      doctorId: mockDoctorId,
      visitReason: 'CHECKUP_GENERAL',
      chiefComplaint: 'Mild headache since morning',
      notes: 'No allergies',
    };

    it('should throw BadRequestException if clinic context missing', async () => {
      await expect(
        service.createWalkIn(
          { ...mockUserContext, clinicId: null } as any,
          walkInDto,
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw NotFoundException if patient record not found', async () => {
      mockPrisma.patient.findUnique.mockResolvedValue(null);

      await expect(
        service.createWalkIn(mockUserContext, walkInDto),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw BadRequestException if doctor is not in clinic or wrong role', async () => {
      mockPrisma.patient.findUnique.mockResolvedValue({
        id: mockPatientId,
        clinicId: mockClinicId,
      });
      mockPrisma.clinicUser.findUnique.mockResolvedValue(null);

      await expect(
        service.createWalkIn(mockUserContext, walkInDto),
      ).rejects.toThrow(BadRequestException);
    });

    it('should assign priority 10 and WAITING queueStatus for EMERGENCY_TRIAGE', async () => {
      mockPrisma.patient.findUnique.mockResolvedValue({
        id: mockPatientId,
        clinicId: mockClinicId,
      });
      mockPrisma.clinicUser.findUnique.mockResolvedValue({
        role: UserRole.DOCTOR,
      });
      mockPrisma.appointment.count.mockResolvedValue(2);
      mockPrisma.appointment.create.mockImplementation(({ data }: any) =>
        Promise.resolve({ id: 'appt-walkin-emergency', ...data }),
      );

      const emergencyDto = {
        ...walkInDto,
        visitReason: 'EMERGENCY_TRIAGE',
        visitType: 'EMERGENCY_TRIAGE',
      };

      const result = await service.createWalkIn(mockUserContext, emergencyDto);

      expect(result.tokenNumber).toBe('T-3');
      expect(result.priority).toBe(10);
      expect(result.status).toBe('CHECKED_IN');
      expect(result.queueStatus).toBe('WAITING');
    });

    it('should assign priority 5 and isFreeFollowUp = true for valid 7-day follow-up walk-in', async () => {
      mockPrisma.patient.findUnique.mockResolvedValue({
        id: mockPatientId,
        clinicId: mockClinicId,
      });
      mockPrisma.clinicUser.findUnique.mockResolvedValue({
        role: UserRole.DOCTOR,
      });
      mockPrisma.appointment.count.mockResolvedValue(0);
      mockPrisma.consultation.findFirst.mockResolvedValue({
        id: 'cons-recent',
      });
      mockPrisma.appointment.create.mockImplementation(({ data }: any) =>
        Promise.resolve({ id: 'appt-walkin-followup', ...data }),
      );

      const followUpDto = {
        ...walkInDto,
        visitReason: 'FOLLOW_UP_POST_TX',
        visitType: 'FOLLOW_UP',
      };

      const result = await service.createWalkIn(mockUserContext, followUpDto);

      expect(result.tokenNumber).toBe('T-1');
      expect(result.isFreeFollowUp).toBe(true);
      expect(result.priority).toBe(5);
      expect(result.type).toBe('FOLLOW_UP');
    });

    it('should assign priority 0 for standard routine checkup walk-in', async () => {
      mockPrisma.patient.findUnique.mockResolvedValue({
        id: mockPatientId,
        clinicId: mockClinicId,
      });
      mockPrisma.clinicUser.findUnique.mockResolvedValue({
        role: UserRole.DOCTOR,
      });
      mockPrisma.appointment.count.mockResolvedValue(7);
      mockPrisma.appointment.create.mockImplementation(({ data }: any) =>
        Promise.resolve({ id: 'appt-walkin-std', ...data }),
      );

      const result = await service.createWalkIn(mockUserContext, walkInDto);

      expect(result.tokenNumber).toBe('T-8');
      expect(result.priority).toBe(0);
      expect(result.isFreeFollowUp).toBe(false);
    });
  });

  // ==========================================
  // FIND ALL & FILTERS
  // ==========================================
  describe('findAll', () => {
    it('should throw BadRequestException if clinicId missing', async () => {
      await expect(
        service.findAll({ ...mockUserContext, clinicId: null } as any),
      ).rejects.toThrow(BadRequestException);
    });

    it('should query appointments with date, doctorId, patientId, and status filters', async () => {
      mockPrisma.appointment.findMany.mockResolvedValue([
        { id: 'app-1', status: 'PENDING' },
      ]);

      const results = await service.findAll(
        mockUserContext,
        '2026-11-01',
        mockDoctorId,
        mockPatientId,
        'PENDING',
      );

      expect(results).toHaveLength(1);
      expect(mockPrisma.appointment.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            clinicId: mockClinicId,
            doctorId: mockDoctorId,
            patientId: mockPatientId,
            status: 'PENDING',
          }),
        }),
      );
    });
  });

  // ==========================================
  // FIND ONE & AUTHORIZATION
  // ==========================================
  describe('findOne', () => {
    it('should throw NotFoundException if appointment does not exist', async () => {
      mockPrisma.appointment.findUnique.mockResolvedValue(null);

      await expect(
        service.findOne('non-existent', mockUserContext),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw ForbiddenException if user belongs to a different clinic and not SUPER_ADMIN', async () => {
      mockPrisma.appointment.findUnique.mockResolvedValue({
        id: 'appt-diff',
        clinicId: 'different-clinic',
      });

      await expect(
        service.findOne('appt-diff', mockUserContext),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should return appointment for SUPER_ADMIN even with different clinic', async () => {
      const mockAppt = {
        id: 'appt-diff',
        clinicId: 'different-clinic',
      };
      mockPrisma.appointment.findUnique.mockResolvedValue(mockAppt);

      const result = await service.findOne('appt-diff', mockSuperAdminContext);
      expect(result).toEqual(mockAppt);
    });
  });

  // ==========================================
  // UPDATE & RESCHEDULE
  // ==========================================
  describe('update', () => {
    const existingAppt = {
      id: 'appt-1',
      clinicId: mockClinicId,
      doctorId: mockDoctorId,
      appointmentDate: new Date('2026-11-01T10:00:00.000Z'),
      status: 'PENDING',
      duration: 15,
    };

    it('should update appointment without rescheduling when date is unchanged', async () => {
      mockPrisma.appointment.findUnique.mockResolvedValue(existingAppt);
      mockPrisma.appointment.update.mockResolvedValue({
        ...existingAppt,
        notes: 'Updated notes',
        visitReason: 'CHECKUP_WELLNESS',
      });

      const updated = await service.update('appt-1', mockUserContext, {
        notes: 'Updated notes',
        visitReason: 'CHECKUP_WELLNESS',
      });

      expect(updated.visitReason).toBe('CHECKUP_WELLNESS');
      expect(mockPrisma.appointment.update).toHaveBeenCalled();
    });

    it('should throw ConflictException when rescheduling to an unavailable slot', async () => {
      mockPrisma.appointment.findUnique.mockResolvedValue(existingAppt);

      jest
        .spyOn(service, 'getAvailability')
        .mockResolvedValue([{ time: '11:00', available: false }]);

      await expect(
        service.update('appt-1', mockUserContext, {
          appointmentDate: '2026-11-02T11:00:00.000Z',
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('should reschedule when the new slot is available', async () => {
      mockPrisma.appointment.findUnique.mockResolvedValue(existingAppt);

      jest
        .spyOn(service, 'getAvailability')
        .mockResolvedValue([{ time: '11:00', available: true }]);

      const newDate = '2026-11-02T11:00:00.000Z';
      mockPrisma.appointment.update.mockResolvedValue({
        ...existingAppt,
        appointmentDate: new Date(newDate),
      });

      const result = await service.update('appt-1', mockUserContext, {
        appointmentDate: newDate,
      });

      expect(result.appointmentDate).toEqual(new Date(newDate));
    });
  });

  // ==========================================
  // REMOVE / CANCEL
  // ==========================================
  describe('remove', () => {
    it('should delete appointment if found and authorized', async () => {
      mockPrisma.appointment.findUnique.mockResolvedValue({
        id: 'appt-1',
        clinicId: mockClinicId,
      });
      mockPrisma.appointment.delete.mockResolvedValue({});

      const result = await service.remove('appt-1', mockUserContext);
      expect(result.success).toBe(true);
      expect(mockPrisma.appointment.delete).toHaveBeenCalledWith({
        where: { id: 'appt-1' },
      });
    });
  });

  // ==========================================
  // CHECK-IN
  // ==========================================
  describe('checkIn', () => {
    it('should throw BadRequestException if patient is already checked in', async () => {
      mockPrisma.appointment.findUnique.mockResolvedValue({
        id: 'appt-1',
        clinicId: mockClinicId,
        status: 'CHECKED_IN',
      });

      await expect(service.checkIn('appt-1', mockUserContext)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should check in booked appointment and issue sequential token', async () => {
      mockPrisma.appointment.findUnique.mockResolvedValue({
        id: 'appt-1',
        clinicId: mockClinicId,
        doctorId: mockDoctorId,
        status: 'PENDING',
      });
      mockPrisma.appointment.count.mockResolvedValue(5);
      mockPrisma.appointment.update.mockResolvedValue({
        id: 'appt-1',
        status: 'CHECKED_IN',
        tokenNumber: 'T-6',
        queueStatus: 'WAITING',
      });

      const result = await service.checkIn('appt-1', mockUserContext);

      expect(result.status).toBe('CHECKED_IN');
      expect(result.tokenNumber).toBe('T-6');
    });
  });

  // ==========================================
  // QUEUE STATUS UPDATE
  // ==========================================
  describe('updateQueueStatus', () => {
    it('should set calledTime when transitioning to CALLED', async () => {
      mockPrisma.appointment.findUnique.mockResolvedValue({
        id: 'appt-1',
        clinicId: mockClinicId,
      });
      mockPrisma.appointment.update.mockImplementation(({ data }: any) =>
        Promise.resolve({ id: 'appt-1', ...data }),
      );

      const result = await service.updateQueueStatus(
        'appt-1',
        mockUserContext,
        {
          queueStatus: 'CALLED',
        },
      );

      expect(result.queueStatus).toBe('CALLED');
      expect(result.calledTime).toBeDefined();
    });

    it('should set status = COMPLETED when queueStatus is COMPLETED', async () => {
      mockPrisma.appointment.findUnique.mockResolvedValue({
        id: 'appt-1',
        clinicId: mockClinicId,
      });
      mockPrisma.appointment.update.mockImplementation(({ data }: any) =>
        Promise.resolve({ id: 'appt-1', ...data }),
      );

      const result = await service.updateQueueStatus(
        'appt-1',
        mockUserContext,
        {
          queueStatus: 'COMPLETED',
          priority: 2,
        },
      );

      expect(result.queueStatus).toBe('COMPLETED');
      expect(result.status).toBe('COMPLETED');
      expect(result.priority).toBe(2);
    });
  });

  // ==========================================
  // GET AVAILABILITY
  // ==========================================
  describe('getAvailability', () => {
    it('should throw BadRequestException if clinic context is missing', async () => {
      await expect(
        service.getAvailability(mockDoctorId, '2026-11-02', {
          ...mockUserContext,
          clinicId: null,
        } as any),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw NotFoundException if doctor profile is not found or clinic mismatch', async () => {
      mockPrisma.doctorProfile.findUnique.mockResolvedValue(null);

      await expect(
        service.getAvailability(mockDoctorId, '2026-11-02', mockUserContext),
      ).rejects.toThrow(NotFoundException);
    });

    it('should return empty slots if doctor is on leave on evaluating date', async () => {
      mockPrisma.doctorProfile.findUnique.mockResolvedValue({
        userId: mockDoctorId,
        clinicId: mockClinicId,
        leaves: ['2026-11-02'],
      });

      const slots = await service.getAvailability(
        mockDoctorId,
        '2026-11-02',
        mockUserContext,
      );

      expect(slots).toEqual([]);
    });

    it('should return empty slots if doctor has no working intervals on that day of week', async () => {
      mockPrisma.doctorProfile.findUnique.mockResolvedValue({
        userId: mockDoctorId,
        clinicId: mockClinicId,
        leaves: [],
        availability: [{ dayOfWeek: 0, startTime: '09:00', endTime: '12:00' }], // Sunday only
      });

      // 2026-11-02 is Monday (dayOfWeek: 1)
      const slots = await service.getAvailability(
        mockDoctorId,
        '2026-11-02',
        mockUserContext,
      );

      expect(slots).toEqual([]);
    });

    it('should calculate slot availability taking breaks and existing bookings into account', async () => {
      mockPrisma.doctorProfile.findUnique.mockResolvedValue({
        userId: mockDoctorId,
        clinicId: mockClinicId,
        leaves: [],
        duration: 15,
        availability: [{ dayOfWeek: 1, startTime: '09:00', endTime: '10:00' }],
        breaks: [{ startTime: '09:15', endTime: '09:30' }],
      });

      mockPrisma.appointment.findMany.mockResolvedValue([
        {
          appointmentDate: new Date('2026-11-02T09:45:00.000Z'),
          duration: 15,
        },
      ]);

      const slots = await service.getAvailability(
        mockDoctorId,
        '2026-11-02',
        mockUserContext,
      );

      expect(slots).toHaveLength(4);
      // 09:00 available
      expect(slots[0]).toEqual({ time: '09:00', available: true });
      // 09:15 break -> unavailable
      expect(slots[1]).toEqual({ time: '09:15', available: false });
      // 09:30 available
      expect(slots[2]).toEqual({ time: '09:30', available: true });
      // 09:45 booked -> unavailable
      expect(slots[3]).toEqual({ time: '09:45', available: false });
    });
  });

  // ==========================================
  // GET LIVE QUEUE
  // ==========================================
  describe('getLiveQueue', () => {
    it('should throw BadRequestException if clinic context missing', async () => {
      await expect(
        service.getLiveQueue({ ...mockUserContext, clinicId: null } as any),
      ).rejects.toThrow(BadRequestException);
    });

    it('should return organized queue metrics with waiting, called, and active cabin statuses', async () => {
      const mockAppointments = [
        {
          id: 'app-called-1',
          doctorId: mockDoctorId,
          queueStatus: 'CALLED',
          tokenNumber: 'T-1',
          calledTime: new Date(Date.now() - 5000),
          patient: { firstName: 'Alice', lastName: 'Cooper' },
        },
        {
          id: 'app-called-2',
          doctorId: mockDoctorId,
          queueStatus: 'CALLED',
          tokenNumber: 'T-4',
          calledTime: new Date(),
          patient: { firstName: 'Eve', lastName: 'Polastri' },
        },
        {
          id: 'app-waiting',
          doctorId: mockDoctorId,
          queueStatus: 'WAITING',
          tokenNumber: 'T-2',
          patient: { firstName: 'Bob', lastName: 'Builder' },
        },
        {
          id: 'app-consult',
          doctorId: 'doc-beta',
          queueStatus: 'IN_CONSULTATION',
          tokenNumber: 'T-3',
          patient: { firstName: 'Charlie', lastName: 'Brown' },
        },
        {
          id: 'app-done',
          doctorId: mockDoctorId,
          queueStatus: 'COMPLETED',
          tokenNumber: 'T-0',
          patient: { firstName: 'Diana', lastName: 'Prince' },
        },
      ];

      mockPrisma.appointment.findMany.mockResolvedValue(mockAppointments);
      mockPrisma.clinic.findUnique.mockResolvedValue({
        name: 'Apex Super Specialty Care',
      });
      mockPrisma.doctorProfile.findMany.mockResolvedValue([
        {
          userId: mockDoctorId,
          specialization: 'Cardiologist',
          user: { firstName: 'Marcus', lastName: 'Vance' },
        },
      ]);

      const liveQueue = await service.getLiveQueue(mockUserContext);

      expect(liveQueue.clinic.name).toBe('Apex Super Specialty Care');
      expect(liveQueue.currentlyCalled).toHaveLength(2);
      expect(liveQueue.waitingQueue).toHaveLength(1);
      expect(liveQueue.inConsultation).toHaveLength(1);
      expect(liveQueue.recentCompleted).toHaveLength(1);
      expect(liveQueue.activeRooms).toHaveLength(1);
      expect(liveQueue.activeRooms[0].status).toBe('CALLING');
    });
  });
});
