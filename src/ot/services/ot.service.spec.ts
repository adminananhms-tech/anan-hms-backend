/**
 * File: ot.service.spec.ts
 *
 * Purpose:
 * Unit test suite verifying business logic and validation rules in OtService.
 *
 * Why this file exists:
 * Verifies surgical suite scheduling collision avoidance, WHO Surgical Safety Checklist progression,
 * multi-tenant clinic scoping, and error handling for Operation Theatre operations.
 *
 * Important:
 * - Tests must achieve >90% code coverage.
 * - Thoroughly simulates room clashes, invalid time slots, and non-existent surgeons.
 *
 * Related features:
 * Operation Theatre (OT), WHO Safety Checklist, PACU Recovery Roster.
 */

import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { OtService } from './ot.service';
import { PrismaService } from '../../database/prisma.service';

describe('OtService', () => {
  let service: OtService;
  let db: any;

  const mockClinicId = 'clinic-alpha-123';

  beforeEach(async () => {
    db = {
      otRoom: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        findMany: jest.fn(),
        create: jest.fn(),
      },
      otBooking: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        findMany: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      otChecklist: {
        create: jest.fn(),
        update: jest.fn(),
      },
      patient: {
        findFirst: jest.fn(),
      },
      user: {
        findFirst: jest.fn(),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        OtService,
        {
          provide: PrismaService,
          useValue: db,
        },
      ],
    }).compile();

    service = module.get<OtService>(OtService);
  });

  describe('createOtRoom', () => {
    it('should create an OT room successfully', async () => {
      db.otRoom.findUnique.mockResolvedValue(null);
      db.otRoom.create.mockResolvedValue({
        id: 'room-1',
        clinicId: mockClinicId,
        name: 'Major OT 1',
        roomType: 'MAJOR',
        hasVentilator: true,
        isActive: true,
      });

      const result = await service.createOtRoom(mockClinicId, {
        name: 'Major OT 1',
        roomType: 'MAJOR',
      });

      expect(result.id).toBe('room-1');
      expect(db.otRoom.create).toHaveBeenCalled();
    });

    it('should throw ConflictException if OT room name already exists in clinic', async () => {
      db.otRoom.findUnique.mockResolvedValue({ id: 'room-existing' });

      await expect(
        service.createOtRoom(mockClinicId, { name: 'Major OT 1' }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('getOtRooms', () => {
    it('should return list of OT suites with booking counts', async () => {
      db.otRoom.findMany.mockResolvedValue([
        { id: 'room-1', name: 'Major OT 1', _count: { bookings: 4 } },
      ]);

      const result = await service.getOtRooms(mockClinicId);
      expect(result).toHaveLength(1);
      expect(result[0]._count.bookings).toBe(4);
    });
  });

  describe('createBooking', () => {
    const bookingDto = {
      otRoomId: 'room-1',
      patientId: 'pat-1',
      leadSurgeonId: 'doc-1',
      procedureName: 'Laparoscopic Cholecystectomy',
      surgeryType: 'ELECTIVE',
      scheduledDate: '2026-11-05T00:00:00.000Z',
      startTime: '09:00',
      endTime: '11:00',
    };

    it('should create surgical booking and WHO checklist successfully', async () => {
      db.otRoom.findFirst.mockResolvedValue({
        id: 'room-1',
        name: 'Major OT 1',
        isActive: true,
      });
      db.patient.findFirst.mockResolvedValue({ id: 'pat-1' });
      db.user.findFirst.mockResolvedValue({ id: 'doc-1' });
      db.otBooking.findMany.mockResolvedValue([]); // No conflicting bookings
      db.otBooking.create.mockResolvedValue({
        id: 'book-1',
        bookingNumber: 'OT-123456-789',
        status: 'SCHEDULED',
      });

      const result = await service.createBooking(mockClinicId, bookingDto);
      expect(result.id).toBe('book-1');
      expect(db.otBooking.create).toHaveBeenCalled();
    });

    it('should throw NotFoundException if OT room does not exist', async () => {
      db.otRoom.findFirst.mockResolvedValue(null);

      await expect(
        service.createBooking(mockClinicId, bookingDto),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw BadRequestException if OT room is inactive', async () => {
      db.otRoom.findFirst.mockResolvedValue({ id: 'room-1', isActive: false });

      await expect(
        service.createBooking(mockClinicId, bookingDto),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw NotFoundException if patient does not exist', async () => {
      db.otRoom.findFirst.mockResolvedValue({ id: 'room-1', isActive: true });
      db.patient.findFirst.mockResolvedValue(null);

      await expect(
        service.createBooking(mockClinicId, bookingDto),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw NotFoundException if surgeon does not exist', async () => {
      db.otRoom.findFirst.mockResolvedValue({ id: 'room-1', isActive: true });
      db.patient.findFirst.mockResolvedValue({ id: 'pat-1' });
      db.user.findFirst.mockResolvedValue(null);

      await expect(
        service.createBooking(mockClinicId, bookingDto),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw BadRequestException if startTime >= endTime', async () => {
      db.otRoom.findFirst.mockResolvedValue({ id: 'room-1', isActive: true });
      db.patient.findFirst.mockResolvedValue({ id: 'pat-1' });
      db.user.findFirst.mockResolvedValue({ id: 'doc-1' });

      await expect(
        service.createBooking(mockClinicId, {
          ...bookingDto,
          startTime: '12:00',
          endTime: '11:00',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw ConflictException if time overlaps with existing booking in same room', async () => {
      db.otRoom.findFirst.mockResolvedValue({
        id: 'room-1',
        name: 'Major OT 1',
        isActive: true,
      });
      db.patient.findFirst.mockResolvedValue({ id: 'pat-1' });
      db.user.findFirst.mockResolvedValue({ id: 'doc-1' });
      // Existing booking from 10:00 to 12:00 clashes with 09:00 to 11:00
      db.otBooking.findMany.mockResolvedValue([
        { id: 'b-existing', startTime: '10:00', endTime: '12:00' },
      ]);

      await expect(
        service.createBooking(mockClinicId, bookingDto),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('getBookings and getBookingById', () => {
    it('should list bookings with date/status filters', async () => {
      db.otBooking.findMany.mockResolvedValue([
        { id: 'b-1', status: 'SCHEDULED' },
      ]);

      const result = await service.getBookings(mockClinicId, {
        date: '2026-11-05',
        status: 'SCHEDULED',
      });
      expect(result).toHaveLength(1);
    });

    it('should return a single booking by ID', async () => {
      db.otBooking.findFirst.mockResolvedValue({
        id: 'b-1',
        bookingNumber: 'OT-101',
      });

      const result = await service.getBookingById(mockClinicId, 'b-1');
      expect(result.id).toBe('b-1');
    });

    it('should throw NotFoundException if booking not found', async () => {
      db.otBooking.findFirst.mockResolvedValue(null);

      await expect(
        service.getBookingById(mockClinicId, 'non-existent'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('updateBooking', () => {
    it('should update surgical progression stage', async () => {
      db.otBooking.findFirst.mockResolvedValue({
        id: 'b-1',
        status: 'SCHEDULED',
        preOpNotes: null,
      });
      db.otBooking.update.mockResolvedValue({
        id: 'b-1',
        status: 'IN_SURGERY',
        preOpNotes: 'General anaesthesia administered uneventfully',
      });

      const result = await service.updateBooking(mockClinicId, 'b-1', {
        status: 'IN_SURGERY',
        preOpNotes: 'General anaesthesia administered uneventfully',
      });

      expect(result.status).toBe('IN_SURGERY');
    });

    it('should throw NotFoundException if booking not found during update', async () => {
      db.otBooking.findFirst.mockResolvedValue(null);

      await expect(
        service.updateBooking(mockClinicId, 'b-1', { status: 'IN_SURGERY' }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('updateChecklist', () => {
    it('should update WHO Surgical Safety Checklist milestones', async () => {
      db.otBooking.findFirst.mockResolvedValue({
        id: 'b-1',
        checklist: {
          signInCompleted: false,
          timeOutCompleted: false,
          signOutCompleted: false,
        },
      });
      db.otChecklist.update.mockResolvedValue({
        bookingId: 'b-1',
        signInCompleted: true,
        timeOutCompleted: true,
        verifiedBy: 'nurse@apex.com',
      });

      const result = await service.updateChecklist(
        mockClinicId,
        'b-1',
        { signInCompleted: true, timeOutCompleted: true },
        'nurse@apex.com',
      );

      expect(result.signInCompleted).toBe(true);
      expect(result.timeOutCompleted).toBe(true);
    });

    it('should create checklist if booking checklist was missing', async () => {
      db.otBooking.findFirst.mockResolvedValue({
        id: 'b-1',
        checklist: null,
      });
      db.otChecklist.create.mockResolvedValue({
        bookingId: 'b-1',
        signInCompleted: true,
        verifiedBy: 'nurse@apex.com',
      });

      const result = await service.updateChecklist(
        mockClinicId,
        'b-1',
        { signInCompleted: true },
        'nurse@apex.com',
      );

      expect(result.signInCompleted).toBe(true);
      expect(db.otChecklist.create).toHaveBeenCalled();
    });
  });

  describe('getOtSummary', () => {
    it('should aggregate OT metrics correctly', async () => {
      db.otRoom.findMany.mockResolvedValue([
        { id: 'r-1', isActive: true },
        { id: 'r-2', isActive: false },
      ]);
      db.otBooking.findMany.mockResolvedValue([
        { status: 'IN_SURGERY', surgeryType: 'EMERGENCY' },
        { status: 'SCHEDULED', surgeryType: 'ELECTIVE' },
        { status: 'COMPLETED', surgeryType: 'ELECTIVE' },
      ]);

      const summary = await service.getOtSummary(mockClinicId);
      expect(summary.totalRooms).toBe(2);
      expect(summary.activeRooms).toBe(1);
      expect(summary.inSurgeryNow).toBe(1);
      expect(summary.emergencyCases).toBe(1);
      expect(summary.electiveCases).toBe(2);
      expect(summary.totalBookings).toBe(3);
    });
  });
});
