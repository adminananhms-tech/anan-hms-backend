/**
 * File: insurance.service.spec.ts
 *
 * Purpose:
 * Unit test suite verifying business logic and validation rules in InsuranceService.
 *
 * Why this file exists:
 * Ensures hospital-grade stability, split-billing mathematical accuracy, multi-tenant safety,
 * and error handling across TPA empanelment and cashless claims processing.
 *
 * Important:
 * - Tests must achieve >90% code coverage.
 * - Simulates edge cases like duplicate insurer registration, inactive insurers, and split-billing rounding mismatches.
 *
 * Related features:
 * TPA Empanelled Directory, Pre-Authorization Desk, Discharge Cashless Settlement.
 */

import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { InsuranceService } from './insurance.service';
import { PrismaService } from '../../database/prisma.service';

describe('InsuranceService', () => {
  let service: InsuranceService;
  let db: any;

  const mockClinicId = 'clinic-alpha-123';

  beforeEach(async () => {
    db = {
      insuranceProvider: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        findMany: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      insuranceClaim: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        findMany: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      admission: {
        findFirst: jest.fn(),
      },
      patient: {
        findFirst: jest.fn(),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        InsuranceService,
        {
          provide: PrismaService,
          useValue: db,
        },
      ],
    }).compile();

    service = module.get<InsuranceService>(InsuranceService);
  });

  describe('createProvider', () => {
    it('should create an insurance provider successfully', async () => {
      db.insuranceProvider.findUnique.mockResolvedValue(null);
      db.insuranceProvider.create.mockResolvedValue({
        id: 'prov-1',
        clinicId: mockClinicId,
        name: 'Star Health Allied',
        code: 'STAR-01',
        isActive: true,
      });

      const result = await service.createProvider(mockClinicId, {
        name: 'Star Health Allied',
        code: 'STAR-01',
        tpaEmail: 'claims@starhealth.in',
      });

      expect(result.id).toBe('prov-1');
      expect(db.insuranceProvider.create).toHaveBeenCalled();
    });

    it('should throw ConflictException if provider name already exists in clinic', async () => {
      db.insuranceProvider.findUnique.mockResolvedValue({
        id: 'prov-existing',
      });

      await expect(
        service.createProvider(mockClinicId, { name: 'Star Health Allied' }),
      ).rejects.toThrow(ConflictException);
    });
  });

  describe('getProviders', () => {
    it('should return list of providers for the clinic', async () => {
      db.insuranceProvider.findMany.mockResolvedValue([
        { id: 'prov-1', name: 'Star Health', _count: { claims: 5 } },
      ]);

      const result = await service.getProviders(mockClinicId);
      expect(result).toHaveLength(1);
      expect(result[0]._count.claims).toBe(5);
    });
  });

  describe('createClaim', () => {
    const claimDto = {
      admissionId: 'adm-1',
      patientId: 'pat-1',
      providerId: 'prov-1',
      policyNumber: 'POL-999-XYZ',
      preAuthAmountReq: 50000,
    };

    it('should create a cashless claim with PRE_AUTH_PENDING status', async () => {
      db.admission.findFirst.mockResolvedValue({ id: 'adm-1' });
      db.patient.findFirst.mockResolvedValue({ id: 'pat-1' });
      db.insuranceProvider.findFirst.mockResolvedValue({
        id: 'prov-1',
        isActive: true,
      });
      db.insuranceClaim.create.mockResolvedValue({
        id: 'clm-1',
        claimNumber: 'CLM-123456-789',
        status: 'PRE_AUTH_PENDING',
        preAuthAmountReq: 50000,
      });

      const result = await service.createClaim(mockClinicId, claimDto);

      expect(result.id).toBe('clm-1');
      expect(result.status).toBe('PRE_AUTH_PENDING');
      expect(db.insuranceClaim.create).toHaveBeenCalled();
    });

    it('should throw NotFoundException if admission record does not exist', async () => {
      db.admission.findFirst.mockResolvedValue(null);

      await expect(service.createClaim(mockClinicId, claimDto)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should throw NotFoundException if patient does not exist', async () => {
      db.admission.findFirst.mockResolvedValue({ id: 'adm-1' });
      db.patient.findFirst.mockResolvedValue(null);

      await expect(service.createClaim(mockClinicId, claimDto)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should throw NotFoundException if provider does not exist', async () => {
      db.admission.findFirst.mockResolvedValue({ id: 'adm-1' });
      db.patient.findFirst.mockResolvedValue({ id: 'pat-1' });
      db.insuranceProvider.findFirst.mockResolvedValue(null);

      await expect(service.createClaim(mockClinicId, claimDto)).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should throw BadRequestException if provider is inactive', async () => {
      db.admission.findFirst.mockResolvedValue({ id: 'adm-1' });
      db.patient.findFirst.mockResolvedValue({ id: 'pat-1' });
      db.insuranceProvider.findFirst.mockResolvedValue({
        id: 'prov-1',
        isActive: false,
      });

      await expect(service.createClaim(mockClinicId, claimDto)).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('getClaims and getClaimById', () => {
    it('should list claims with filters', async () => {
      db.insuranceClaim.findMany.mockResolvedValue([
        { id: 'clm-1', status: 'PRE_AUTH_PENDING' },
      ]);

      const result = await service.getClaims(mockClinicId, {
        status: 'PRE_AUTH_PENDING',
      });
      expect(result).toHaveLength(1);
    });

    it('should retrieve a single claim by id', async () => {
      db.insuranceClaim.findFirst.mockResolvedValue({ id: 'clm-1' });

      const result = await service.getClaimById(mockClinicId, 'clm-1');
      expect(result.id).toBe('clm-1');
    });

    it('should throw NotFoundException if claim id not found', async () => {
      db.insuranceClaim.findFirst.mockResolvedValue(null);

      await expect(
        service.getClaimById(mockClinicId, 'non-existent'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('updateClaim', () => {
    it('should update interim claim progress', async () => {
      db.insuranceClaim.findFirst.mockResolvedValue({
        id: 'clm-1',
        status: 'PRE_AUTH_PENDING',
        preAuthAmountAppr: 0,
      });
      db.insuranceClaim.update.mockResolvedValue({
        id: 'clm-1',
        status: 'PRE_AUTH_APPROVED',
        preAuthAmountAppr: 45000,
      });

      const result = await service.updateClaim(mockClinicId, 'clm-1', {
        status: 'PRE_AUTH_APPROVED',
        preAuthAmountAppr: 45000,
      });

      expect(result.status).toBe('PRE_AUTH_APPROVED');
      expect(result.preAuthAmountAppr).toBe(45000);
    });

    it('should throw BadRequestException if claim is already SETTLED', async () => {
      db.insuranceClaim.findFirst.mockResolvedValue({
        id: 'clm-1',
        status: 'SETTLED',
      });

      await expect(
        service.updateClaim(mockClinicId, 'clm-1', {
          status: 'ENHANCEMENT_REQUESTED',
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('settleClaim', () => {
    it('should settle claim when split reconciliation matches', async () => {
      db.insuranceClaim.findFirst.mockResolvedValue({
        id: 'clm-1',
        status: 'PRE_AUTH_APPROVED',
      });
      db.insuranceClaim.update.mockResolvedValue({
        id: 'clm-1',
        status: 'SETTLED',
        finalClaimAmount: 80000,
        approvedAmount: 65000,
        coPayAmount: 10000,
        deductionAmount: 5000,
      });

      const result = await service.settleClaim(mockClinicId, 'clm-1', {
        finalClaimAmount: 80000,
        approvedAmount: 65000,
        coPayAmount: 10000,
        deductionAmount: 5000,
        deductionReason: 'Non-medical consumables excluded by insurer policy',
      });

      expect(result.status).toBe('SETTLED');
      expect(result.approvedAmount).toBe(65000);
      expect(result.coPayAmount).toBe(10000);
    });

    it('should throw BadRequestException when reconciliation does not balance', async () => {
      db.insuranceClaim.findFirst.mockResolvedValue({
        id: 'clm-1',
        status: 'PRE_AUTH_APPROVED',
      });

      await expect(
        service.settleClaim(mockClinicId, 'clm-1', {
          finalClaimAmount: 100000,
          approvedAmount: 50000,
          coPayAmount: 10000,
          deductionAmount: 5000, // Sum = 65000 != 100000
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('getClaimsSummary', () => {
    it('should calculate aggregate claim statistics accurately', async () => {
      db.insuranceClaim.findMany.mockResolvedValue([
        {
          status: 'PRE_AUTH_PENDING',
          preAuthAmountReq: 50000,
          preAuthAmountAppr: 0,
          approvedAmount: 0,
          coPayAmount: 0,
          deductionAmount: 0,
        },
        {
          status: 'SETTLED',
          preAuthAmountReq: 80000,
          preAuthAmountAppr: 70000,
          approvedAmount: 70000,
          coPayAmount: 10000,
          deductionAmount: 0,
        },
      ]);

      const summary = await service.getClaimsSummary(mockClinicId);
      expect(summary.totalClaims).toBe(2);
      expect(summary.preAuthPending).toBe(1);
      expect(summary.settledClaims).toBe(1);
      expect(summary.totalPreAuthRequested).toBe(130000);
      expect(summary.totalApprovedValue).toBe(70000);
      expect(summary.totalCoPayValue).toBe(10000);
    });
  });
});
