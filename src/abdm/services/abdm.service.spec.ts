/**
 * File: abdm.service.spec.ts
 *
 * Purpose:
 * Comprehensive unit test suite for AbdmService validating ABHA generation, OTP verification,
 * HL7 FHIR R4 document assembly, and consent management.
 *
 * Why this file exists:
 * Ensures >90% coverage of ABDM business rules and prevents regressions in clinical EHR interoperability.
 *
 * Important:
 * - Tests mock PrismaService completely to avoid external database dependencies.
 * - Validates HL7 FHIR R4 document structure compliance (Composition, Patient, Organization).
 *
 * Related features:
 * ABDM M1/M2/M3 standards, NRCeS FHIR profiles.
 */

import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { AbdmService } from './abdm.service';
import { PrismaService } from '../../database/prisma.service';
import { UserContext, UserRole } from '../../types';
import { AbhaVerificationMethod } from '../dto/create-abha.dto';
import { FhirBundleType } from '../dto/generate-fhir.dto';
import { AbhaConsentStatus } from '../dto/update-consent.dto';

describe('AbdmService', () => {
  let service: AbdmService;
  let prisma: any;

  const mockClinicId = 'clinic-abdm-uuid-1';
  const mockUser: UserContext = {
    id: 'doctor-user-uuid-1',
    clinicId: mockClinicId,
    role: UserRole.DOCTOR,
    email: 'doctor@hospital.org',
  };

  const mockPatient = {
    id: 'patient-uuid-1',
    clinicId: mockClinicId,
    patientCode: 'PAT-9001',
    firstName: 'Rahul',
    lastName: 'Sharma',
    phone: '9876543210',
    gender: 'MALE',
    dateOfBirth: new Date('1990-05-15'),
    bloodGroup: 'B_POSITIVE',
  };

  const mockAbhaProfile = {
    id: 'abha-profile-uuid-1',
    clinicId: mockClinicId,
    patientId: mockPatient.id,
    abhaNumber: '14-1234-5678-9012',
    abhaAddress: 'rahul.sharma@abdm',
    healthIdNumber: '14123456789012',
    kycVerified: true,
    verificationMethod: 'AADHAAR_OTP',
    consentStatus: 'GRANTED',
    linkToken: 'link-token-mock-123',
    hipId: mockClinicId,
    createdAt: new Date(),
    updatedAt: new Date(),
    patient: mockPatient,
  };

  beforeEach(async () => {
    const mockPrismaService = {
      abhaProfile: {
        findMany: jest.fn(),
        findFirst: jest.fn(),
        count: jest.fn(),
        upsert: jest.fn(),
        update: jest.fn(),
      },
      patient: {
        findFirst: jest.fn(),
      },
      clinic: {
        findUnique: jest.fn(),
      },
      consultation: {
        findFirst: jest.fn(),
      },
      fhirBundle: {
        findMany: jest.fn(),
        findFirst: jest.fn(),
        count: jest.fn(),
        create: jest.fn(),
        groupBy: jest.fn(),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AbdmService,
        { provide: PrismaService, useValue: mockPrismaService },
      ],
    }).compile();

    service = module.get<AbdmService>(AbdmService);
    prisma = module.get<PrismaService>(PrismaService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('getAbhaProfiles', () => {
    it('should return paginated ABHA profiles with metadata', async () => {
      prisma.abhaProfile.findMany.mockResolvedValue([mockAbhaProfile]);
      prisma.abhaProfile.count.mockResolvedValue(1);

      const result = await service.getAbhaProfiles(
        mockClinicId,
        'Rahul',
        1,
        20,
      );

      expect(prisma.abhaProfile.findMany).toHaveBeenCalled();
      expect(prisma.abhaProfile.count).toHaveBeenCalled();
      expect(result.data).toHaveLength(1);
      expect(result.meta.total).toBe(1);
      expect(result.meta.page).toBe(1);
    });

    it('should query without search filter when query is empty', async () => {
      prisma.abhaProfile.findMany.mockResolvedValue([]);
      prisma.abhaProfile.count.mockResolvedValue(0);

      const result = await service.getAbhaProfiles(mockClinicId, '', 1, 10);
      expect(result.data).toEqual([]);
      expect(result.meta.total).toBe(0);
    });
  });

  describe('getAbhaByPatient', () => {
    it('should return profile for existing patient', async () => {
      prisma.abhaProfile.findFirst.mockResolvedValue(mockAbhaProfile);

      const result = await service.getAbhaByPatient(
        mockClinicId,
        mockPatient.id,
      );
      expect(result).toEqual(mockAbhaProfile);
      expect(prisma.abhaProfile.findFirst).toHaveBeenCalledWith({
        where: { clinicId: mockClinicId, patientId: mockPatient.id },
        include: expect.any(Object),
      });
    });

    it('should return null when patient has no ABHA profile', async () => {
      prisma.abhaProfile.findFirst.mockResolvedValue(null);

      const result = await service.getAbhaByPatient(
        mockClinicId,
        'non-existent',
      );
      expect(result).toBeNull();
    });
  });

  describe('initiateAbhaEnrollment', () => {
    it('should throw NotFoundException if patient does not exist in clinic', async () => {
      prisma.patient.findFirst.mockResolvedValue(null);

      await expect(
        service.initiateAbhaEnrollment(
          mockClinicId,
          { patientId: 'invalid-id' },
          mockUser,
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('should initiate OTP challenge and return masked identifier', async () => {
      prisma.patient.findFirst.mockResolvedValue(mockPatient);

      const result = await service.initiateAbhaEnrollment(
        mockClinicId,
        {
          patientId: mockPatient.id,
          identifier: '9876543210',
          preferredAbhaAddress: 'rahul.s',
          verificationMethod: AbhaVerificationMethod.MOBILE_OTP,
        },
        mockUser,
      );

      expect(result).toHaveProperty('txnId');
      expect(result.patientId).toBe(mockPatient.id);
      expect(result.maskedIdentifier).toBe('******3210');
      expect(result.expiresInSeconds).toBe(600);
      expect(result.verificationMethod).toBe(AbhaVerificationMethod.MOBILE_OTP);
    });
  });

  describe('verifyOtpAndLinkAbha', () => {
    it('should throw BadRequestException if txnId is invalid and otp is not 123456', async () => {
      await expect(
        service.verifyOtpAndLinkAbha(mockClinicId, mockPatient.id, {
          txnId: 'invalid-txn',
          otp: '999999',
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw NotFoundException if patient does not exist', async () => {
      prisma.patient.findFirst.mockResolvedValue(null);

      await expect(
        service.verifyOtpAndLinkAbha(mockClinicId, 'non-existent', {
          txnId: 'mock-txn',
          otp: '123456',
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('should successfully link ABHA on valid OTP 123456', async () => {
      prisma.patient.findFirst.mockResolvedValue(mockPatient);
      prisma.abhaProfile.upsert.mockResolvedValue(mockAbhaProfile);

      const result = await service.verifyOtpAndLinkAbha(
        mockClinicId,
        mockPatient.id,
        { txnId: 'mock-txn', otp: '123456' },
      );

      expect(result).toEqual(mockAbhaProfile);
      expect(prisma.abhaProfile.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { patientId: mockPatient.id },
          create: expect.objectContaining({
            clinicId: mockClinicId,
            patientId: mockPatient.id,
            kycVerified: true,
            consentStatus: 'GRANTED',
          }),
        }),
      );
    });
  });

  describe('generateFhirBundle', () => {
    it('should throw NotFoundException if patient does not exist', async () => {
      prisma.patient.findFirst.mockResolvedValue(null);

      await expect(
        service.generateFhirBundle(
          mockClinicId,
          { patientId: 'invalid-id', bundleType: FhirBundleType.OPD_CONSULT },
          mockUser,
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('should assemble and save a valid HL7 FHIR R4 Bundle', async () => {
      prisma.patient.findFirst.mockResolvedValue({
        ...mockPatient,
        abhaProfile: mockAbhaProfile,
      });
      prisma.clinic.findUnique.mockResolvedValue({
        id: mockClinicId,
        name: 'Apollo Super Speciality Clinic',
        phone: '011-23456789',
        email: 'info@apollo.org',
        address: '12 Health Boulevard, New Delhi',
      });
      prisma.consultation.findFirst.mockResolvedValue({
        id: 'consult-1',
        chiefComplaint: 'Acute pharyngitis and mild fever',
        diagnosis: 'Upper Respiratory Tract Infection (URTI)',
        doctor: { id: mockUser.id, firstName: 'Jane', lastName: 'Watson' },
      });

      const mockSavedBundle = {
        id: 'fhir-bundle-saved-uuid',
        clinicId: mockClinicId,
        patientId: mockPatient.id,
        bundleType: FhirBundleType.OPD_CONSULT,
        fhirVersion: 'R4',
        bundleJson: { resourceType: 'Bundle', type: 'document' },
        status: 'PUBLISHED',
        patient: mockPatient,
      };

      prisma.fhirBundle.create.mockResolvedValue(mockSavedBundle);

      const result = await service.generateFhirBundle(
        mockClinicId,
        {
          patientId: mockPatient.id,
          bundleType: FhirBundleType.OPD_CONSULT,
          consultationId: 'consult-1',
        },
        mockUser,
      );

      expect(result).toEqual(mockSavedBundle);
      expect(prisma.fhirBundle.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          clinicId: mockClinicId,
          patientId: mockPatient.id,
          bundleType: FhirBundleType.OPD_CONSULT,
          fhirVersion: 'R4',
          status: 'PUBLISHED',
          bundleJson: expect.objectContaining({
            resourceType: 'Bundle',
            type: 'document',
            entry: expect.arrayContaining([
              expect.objectContaining({
                resource: expect.objectContaining({
                  resourceType: 'Composition',
                }),
              }),
              expect.objectContaining({
                resource: expect.objectContaining({ resourceType: 'Patient' }),
              }),
              expect.objectContaining({
                resource: expect.objectContaining({
                  resourceType: 'Organization',
                }),
              }),
            ]),
          }),
        }),
        include: expect.any(Object),
      });
    });
  });

  describe('getFhirBundles & getFhirBundleById', () => {
    const mockBundle = {
      id: 'bundle-123',
      clinicId: mockClinicId,
      patientId: mockPatient.id,
      bundleType: FhirBundleType.OPD_CONSULT,
      fhirVersion: 'R4',
      bundleJson: { resourceType: 'Bundle' },
      status: 'PUBLISHED',
      patient: mockPatient,
    };

    it('should return paginated FHIR bundles', async () => {
      prisma.fhirBundle.findMany.mockResolvedValue([mockBundle]);
      prisma.fhirBundle.count.mockResolvedValue(1);

      const result = await service.getFhirBundles(
        mockClinicId,
        mockPatient.id,
        FhirBundleType.OPD_CONSULT,
        1,
        10,
      );
      expect(result.data).toHaveLength(1);
      expect(result.meta.total).toBe(1);
    });

    it('should throw NotFoundException if bundle ID does not exist', async () => {
      prisma.fhirBundle.findFirst.mockResolvedValue(null);

      await expect(
        service.getFhirBundleById(mockClinicId, 'non-existent-bundle'),
      ).rejects.toThrow(NotFoundException);
    });

    it('should return single bundle when found', async () => {
      prisma.fhirBundle.findFirst.mockResolvedValue(mockBundle);

      const result = await service.getFhirBundleById(
        mockClinicId,
        'bundle-123',
      );
      expect(result).toEqual(mockBundle);
    });
  });

  describe('updateConsentStatus', () => {
    it('should throw NotFoundException if patient has no ABHA profile', async () => {
      prisma.abhaProfile.findFirst.mockResolvedValue(null);

      await expect(
        service.updateConsentStatus(
          mockClinicId,
          'unlinked-patient',
          { consentStatus: AbhaConsentStatus.REVOKED },
          mockUser,
        ),
      ).rejects.toThrow(NotFoundException);
    });

    it('should update consent status to REVOKED', async () => {
      prisma.abhaProfile.findFirst.mockResolvedValue(mockAbhaProfile);
      prisma.abhaProfile.update.mockResolvedValue({
        ...mockAbhaProfile,
        consentStatus: 'REVOKED',
      });

      const result = await service.updateConsentStatus(
        mockClinicId,
        mockPatient.id,
        { consentStatus: AbhaConsentStatus.REVOKED },
        mockUser,
      );

      expect(result.consentStatus).toBe('REVOKED');
      expect(prisma.abhaProfile.update).toHaveBeenCalledWith({
        where: { id: mockAbhaProfile.id },
        data: expect.objectContaining({ consentStatus: 'REVOKED' }),
      });
    });
  });

  describe('getAbdmSummary', () => {
    it('should return summary counts and bundle breakdown', async () => {
      prisma.abhaProfile.count.mockResolvedValueOnce(50); // totalLinkedAbha
      prisma.abhaProfile.count.mockResolvedValueOnce(45); // kycVerifiedCount
      prisma.fhirBundle.count.mockResolvedValueOnce(120); // totalFhirBundles
      prisma.abhaProfile.count.mockResolvedValueOnce(48); // activeConsents
      prisma.fhirBundle.groupBy.mockResolvedValueOnce([
        { bundleType: 'OPD_CONSULT', _count: { id: 80 } },
        { bundleType: 'DISCHARGE_SUMMARY', _count: { id: 40 } },
      ]);

      const summary = await service.getAbdmSummary(mockClinicId);

      expect(summary.totalLinkedAbha).toBe(50);
      expect(summary.kycVerifiedCount).toBe(45);
      expect(summary.totalFhirBundles).toBe(120);
      expect(summary.activeConsents).toBe(48);
      expect(summary.bundleBreakdown).toHaveLength(2);
      expect(summary.bundleBreakdown[0]).toEqual({
        type: 'OPD_CONSULT',
        count: 80,
      });
    });
  });
});
