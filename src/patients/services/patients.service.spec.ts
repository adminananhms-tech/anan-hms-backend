/**
 * File: patients.service.spec.ts
 *
 * Purpose:
 * Unit test suite covering all patient management, search, and timeline workflows.
 *
 * Why this file exists:
 * Verifies that patient creation, code generation, clinic scoping, demographic updates,
 * and medical timeline aggregation operate reliably without regressions.
 *
 * Related features:
 * PatientsService, Medical Timeline, Clinic Scoping.
 */

import { Test, TestingModule } from '@nestjs/testing';
import { PatientsService } from './patients.service';
import { PrismaService } from '../../database/prisma.service';
import { UserRole } from '@clinic-management/types';
import {
  BadRequestAppException,
  NotFoundAppException,
} from '../../common/exceptions/app-exception';

describe('PatientsService', () => {
  let service: PatientsService;

  const mockUser = {
    userId: 'user-doc-1',
    clinicId: 'clinic-101',
    role: UserRole.DOCTOR,
    permissions: [],
  };

  const mockPrisma = {
    patient: {
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      count: jest.fn(),
    },
    appointment: {
      findMany: jest.fn(),
    },
    consultation: {
      findMany: jest.fn(),
    },
    invoice: {
      findMany: jest.fn(),
    },
    labOrder: {
      findMany: jest.fn(),
    },
    patientDocument: {
      create: jest.fn(),
      findMany: jest.fn(),
      delete: jest.fn(),
      findUnique: jest.fn(),
    },
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PatientsService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();

    service = module.get<PatientsService>(PatientsService);
    jest.clearAllMocks();
  });

  describe('create', () => {
    it('should generate next patient code PAT-1001 and create patient', async () => {
      mockPrisma.patient.findFirst.mockResolvedValue({
        patientCode: 'PAT-1000',
      });
      mockPrisma.patient.create.mockImplementation(({ data }) =>
        Promise.resolve({ id: 'p-1', ...data }),
      );

      const dto = {
        firstName: 'John',
        lastName: 'Doe',
        phone: '+919999900000',
        dateOfBirth: '1990-01-01',
        gender: 'MALE',
      };

      const result = await service.create(mockUser as any, dto as any);

      expect(result.patientCode).toBe('PAT-1001');
      expect(result.firstName).toBe('John');
      expect(mockPrisma.patient.create).toHaveBeenCalled();
    });

    it('should throw BadRequestAppException if clinicId is missing in context', async () => {
      const invalidUser = {
        userId: 'u-1',
        clinicId: '',
        role: UserRole.SUPER_ADMIN,
        permissions: [],
      };
      const dto = {
        firstName: 'Jane',
        lastName: 'Doe',
        phone: '123',
        dateOfBirth: '1990-01-01',
        gender: 'FEMALE',
      };

      await expect(
        service.create(invalidUser as any, dto as any),
      ).rejects.toThrow(BadRequestAppException);
    });
  });

  describe('findAll', () => {
    it('should search patients by name or phone within clinic', async () => {
      mockPrisma.patient.findMany.mockResolvedValue([
        {
          id: 'p-1',
          firstName: 'John',
          lastName: 'Doe',
          phone: '+919999900000',
          clinicId: 'clinic-101',
        },
      ]);

      const result = await service.findAll(mockUser as any, 'John');

      expect(result).toHaveLength(1);
      expect(mockPrisma.patient.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            clinicId: 'clinic-101',
          }),
        }),
      );
    });
  });

  describe('findOne', () => {
    it('should return patient when matching clinicId', async () => {
      mockPrisma.patient.findUnique.mockResolvedValue({
        id: 'p-1',
        clinicId: 'clinic-101',
        firstName: 'John',
        lastName: 'Doe',
      });

      const result = await service.findOne('p-1', mockUser as any);
      expect(result.id).toBe('p-1');
    });

    it('should throw NotFoundAppException if patient not found', async () => {
      mockPrisma.patient.findUnique.mockResolvedValue(null);

      await expect(
        service.findOne('non-existent', mockUser as any),
      ).rejects.toThrow(NotFoundAppException);
    });
  });

  describe('getTimeline', () => {
    it('should aggregate chronological events from appointments and consultations', async () => {
      mockPrisma.patient.findUnique.mockResolvedValue({
        id: 'p-1',
        clinicId: 'clinic-101',
      });
      mockPrisma.patientDocument.findMany.mockResolvedValue([]);
      mockPrisma.appointment.findMany.mockResolvedValue([
        {
          id: 'apt-1',
          appointmentDate: new Date('2026-09-30T10:00:00Z'),
          status: 'COMPLETED',
          type: 'SCHEDULED',
          doctor: { firstName: 'Doc', lastName: 'A' },
        },
      ]);
      mockPrisma.consultation.findMany.mockResolvedValue([
        {
          id: 'con-1',
          consultationDate: new Date('2026-09-30T10:30:00Z'),
          diagnosis: 'Flu',
          status: 'COMPLETED',
          doctor: { firstName: 'Doc', lastName: 'A' },
          prescriptions: [],
        },
      ]);
      mockPrisma.invoice.findMany.mockResolvedValue([]);
      mockPrisma.labOrder.findMany.mockResolvedValue([]);

      const timeline = await service.getTimeline('p-1', mockUser as any);

      expect(timeline.length).toBeGreaterThanOrEqual(1);
      expect(timeline[0].category).toBeDefined();
    });
  });

  describe('addDocument', () => {
    it('rejects empty document fileData instead of saving a mock placeholder URL', async () => {
      mockPrisma.patient.findUnique.mockResolvedValue({
        id: 'p-1',
        clinicId: 'clinic-101',
      });

      await expect(
        service.addDocument('p-1', mockUser as any, {
          name: 'Empty Report.pdf',
          mimeType: 'application/pdf',
          fileSize: 0,
          fileData: '   ',
        }),
      ).rejects.toThrow('Document file URL or content is required.');
    });
  });
});
