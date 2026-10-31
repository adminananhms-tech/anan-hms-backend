/**
 * File: labs.service.spec.ts
 *
 * Purpose:
 * Unit test suite covering all diagnostic laboratory catalog, order, and result recording flows.
 *
 * Why this file exists:
 * Verifies that lab test orders, catalog validations, specimen tracking, and results updates
 * operate accurately according to medical compliance rules.
 *
 * Related features:
 * LabsService, Diagnostic Orders, Pathology Catalog.
 */

import { Test, TestingModule } from '@nestjs/testing';
import { LabsService } from './labs.service';
import { PrismaService } from '../../database/prisma.service';
import { NotFoundException, BadRequestException } from '@nestjs/common';

describe('LabsService', () => {
  let service: LabsService;

  const mockClinicId = 'clinic-101';
  const mockDoctorId = 'doc-1';

  const mockPrisma = {
    labTest: {
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      delete: jest.fn(),
    },
    patient: {
      findUnique: jest.fn(),
    },
    labOrder: {
      create: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
  };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LabsService,
        { provide: PrismaService, useValue: mockPrisma },
      ],
    }).compile();

    service = module.get<LabsService>(LabsService);
    jest.clearAllMocks();
  });

  describe('createTestCatalogItem', () => {
    it('should create a catalog test when name is unique', async () => {
      mockPrisma.labTest.findUnique.mockResolvedValue(null);
      mockPrisma.labTest.create.mockResolvedValue({
        id: 'lt-1',
        clinicId: mockClinicId,
        name: 'CBC',
        price: 500,
      });

      const dto = { name: 'CBC', price: 500, sampleType: 'BLOOD' };
      const res = await service.createTestCatalogItem(mockClinicId, dto as any);

      expect(res.name).toBe('CBC');
      expect(mockPrisma.labTest.create).toHaveBeenCalled();
    });

    it('should throw BadRequestException if test already exists in catalog', async () => {
      mockPrisma.labTest.findUnique.mockResolvedValue({ id: 'lt-1' });

      const dto = { name: 'CBC', price: 500 };
      await expect(
        service.createTestCatalogItem(mockClinicId, dto as any),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('createOrder', () => {
    it('should create lab order for valid patient and catalog tests', async () => {
      mockPrisma.patient.findUnique.mockResolvedValue({
        id: 'p-1',
        clinicId: mockClinicId,
      });
      mockPrisma.labOrder.create.mockResolvedValue({
        id: 'lo-1',
        clinicId: mockClinicId,
        patientId: 'p-1',
        status: 'ORDERED',
        testName: 'Complete Blood Count',
      });

      const dto = {
        patientId: 'p-1',
        testName: 'Complete Blood Count',
        price: 500,
        sampleType: 'BLOOD',
      };

      const res = await service.createOrder(
        mockClinicId,
        mockDoctorId,
        dto as any,
      );
      expect(res.status).toBe('ORDERED');
    });

    it('should throw NotFoundException if patient does not exist', async () => {
      mockPrisma.patient.findUnique.mockResolvedValue(null);

      const dto = { patientId: 'invalid-p', testName: 'CBC' };
      await expect(
        service.createOrder(mockClinicId, mockDoctorId, dto as any),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('updateOrder', () => {
    it('should update status and record results', async () => {
      mockPrisma.labOrder.findUnique.mockResolvedValue({
        id: 'lo-1',
        clinicId: mockClinicId,
        status: 'SAMPLE_COLLECTED',
      });
      mockPrisma.labOrder.update.mockResolvedValue({
        id: 'lo-1',
        status: 'COMPLETED',
        resultValue: 'Normal',
      });

      const dto = { status: 'COMPLETED', resultValue: 'Normal' };
      const res = await service.updateOrder('lo-1', mockClinicId, dto as any);

      expect(res.status).toBe('COMPLETED');
    });
  });
});
