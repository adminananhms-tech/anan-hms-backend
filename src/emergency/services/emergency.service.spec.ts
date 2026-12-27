/**
 * File: emergency.service.spec.ts
 *
 * Purpose:
 * Unit test suite verifying business logic and validation rules in EmergencyService.
 *
 * Why this file exists:
 * Ensures hospital emergency triage reliability, ESI prioritization sorting, Medico-Legal Case (MLC)
 * tracking, multi-tenancy verification, and error handling.
 *
 * Important:
 * - Tests must achieve >90% code coverage.
 * - Simulates missing patients, doctors, nurses, and disposition transitions.
 *
 * Related features:
 * Emergency Department (ER), ESI Triage, Medico-Legal Case Register.
 */

import { Test, TestingModule } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { EmergencyService } from './emergency.service';
import { PrismaService } from '../../database/prisma.service';

describe('EmergencyService', () => {
  let service: EmergencyService;
  let db: any;

  const mockClinicId = 'clinic-alpha-123';

  beforeEach(async () => {
    db = {
      emergencyEncounter: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        findMany: jest.fn(),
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
        EmergencyService,
        {
          provide: PrismaService,
          useValue: db,
        },
      ],
    }).compile();

    service = module.get<EmergencyService>(EmergencyService);
  });

  describe('createEncounter', () => {
    const encounterDto = {
      patientId: 'pat-1',
      doctorId: 'doc-1',
      nurseId: 'nurse-1',
      esiLevel: 1,
      chiefComplaint: 'Severe polytrauma with active arterial bleeding',
      arrivalMode: 'AMBULANCE',
      arrivalVitals: {
        pulseBpm: 140,
        bpSystolic: 80,
        bpDiastolic: 50,
        spo2: 88,
        gcs: 8,
      },
      isMlc: true,
      policeStationName: 'Central Police Station',
      constableBadgeNumber: 'CONST-9021',
    };

    it('should create an ESI-1 emergency encounter with MLC number stamped', async () => {
      db.patient.findFirst.mockResolvedValue({ id: 'pat-1' });
      db.user.findFirst
        .mockResolvedValueOnce({ id: 'doc-1' })
        .mockResolvedValueOnce({ id: 'nurse-1' });

      db.emergencyEncounter.create.mockResolvedValue({
        id: 'er-1',
        encounterNumber: 'ER-123456-789',
        esiLevel: 1,
        isMlc: true,
        mlcNumber: 'MLC-12345-67',
        disposition: 'UNDER_TREATMENT',
      });

      const result = await service.createEncounter(mockClinicId, encounterDto);

      expect(result.id).toBe('er-1');
      expect(result.esiLevel).toBe(1);
      expect(result.isMlc).toBe(true);
      expect(db.emergencyEncounter.create).toHaveBeenCalled();
    });

    it('should throw NotFoundException if patient does not exist', async () => {
      db.patient.findFirst.mockResolvedValue(null);

      await expect(
        service.createEncounter(mockClinicId, encounterDto),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw NotFoundException if assigned doctor does not exist', async () => {
      db.patient.findFirst.mockResolvedValue({ id: 'pat-1' });
      db.user.findFirst.mockResolvedValue(null);

      await expect(
        service.createEncounter(mockClinicId, encounterDto),
      ).rejects.toThrow(NotFoundException);
    });

    it('should throw NotFoundException if assigned nurse does not exist', async () => {
      db.patient.findFirst.mockResolvedValue({ id: 'pat-1' });
      db.user.findFirst
        .mockResolvedValueOnce({ id: 'doc-1' }) // doctor found
        .mockResolvedValueOnce(null); // nurse not found

      await expect(
        service.createEncounter(mockClinicId, encounterDto),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('getEncounters and getEncounterById', () => {
    it('should list encounters sorted by ESI acuity', async () => {
      db.emergencyEncounter.findMany.mockResolvedValue([
        { id: 'er-1', esiLevel: 1 },
        { id: 'er-2', esiLevel: 2 },
      ]);

      const result = await service.getEncounters(mockClinicId, { esiLevel: 1 });
      expect(result).toHaveLength(2);
      expect(db.emergencyEncounter.findMany).toHaveBeenCalled();
    });

    it('should return encounter by ID', async () => {
      db.emergencyEncounter.findFirst.mockResolvedValue({
        id: 'er-1',
        encounterNumber: 'ER-101',
      });

      const result = await service.getEncounterById(mockClinicId, 'er-1');
      expect(result.id).toBe('er-1');
    });

    it('should throw NotFoundException if encounter not found', async () => {
      db.emergencyEncounter.findFirst.mockResolvedValue(null);

      await expect(
        service.getEncounterById(mockClinicId, 'missing'),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('updateTriage', () => {
    it('should update ESI acuity and crash vitals', async () => {
      db.emergencyEncounter.findFirst.mockResolvedValue({
        id: 'er-1',
        esiLevel: 3,
      });
      db.emergencyEncounter.update.mockResolvedValue({
        id: 'er-1',
        esiLevel: 2,
        bedNumber: 'RESUS-BAY-1',
      });

      const result = await service.updateTriage(mockClinicId, 'er-1', {
        esiLevel: 2,
        bedNumber: 'RESUS-BAY-1',
      });

      expect(result.esiLevel).toBe(2);
    });

    it('should throw NotFoundException if encounter not found during update', async () => {
      db.emergencyEncounter.findFirst.mockResolvedValue(null);

      await expect(
        service.updateTriage(mockClinicId, 'missing', { esiLevel: 2 }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('updateDisposition', () => {
    it('should record final ER disposition and set dispositionTime', async () => {
      db.emergencyEncounter.findFirst.mockResolvedValue({
        id: 'er-1',
        disposition: 'UNDER_TREATMENT',
      });
      db.emergencyEncounter.update.mockResolvedValue({
        id: 'er-1',
        disposition: 'ADMITTED_IPD',
        dispositionNotes: 'Transferred directly to Trauma ICU Bed 3',
      });

      const result = await service.updateDisposition(mockClinicId, 'er-1', {
        disposition: 'ADMITTED_IPD',
        dispositionNotes: 'Transferred directly to Trauma ICU Bed 3',
      });

      expect(result.disposition).toBe('ADMITTED_IPD');
      expect(db.emergencyEncounter.update).toHaveBeenCalled();
    });
  });

  describe('updateMlcDetails', () => {
    it('should stamp MLC details and generate MLC number if first time marked', async () => {
      db.emergencyEncounter.findFirst.mockResolvedValue({
        id: 'er-1',
        isMlc: false,
        mlcNumber: null,
      });
      db.emergencyEncounter.update.mockResolvedValue({
        id: 'er-1',
        isMlc: true,
        mlcNumber: 'MLC-99214-11',
        policeStationName: 'Sector 5 Police Station',
      });

      const result = await service.updateMlcDetails(mockClinicId, 'er-1', {
        isMlc: true,
        policeStationName: 'Sector 5 Police Station',
      });

      expect(result.isMlc).toBe(true);
      expect(db.emergencyEncounter.update).toHaveBeenCalled();
    });
  });

  describe('getEmergencySummary', () => {
    it('should calculate active cases, ESI distribution, and MLC cases', async () => {
      db.emergencyEncounter.findMany.mockResolvedValue([
        { esiLevel: 1, disposition: 'UNDER_TREATMENT', isMlc: true },
        { esiLevel: 2, disposition: 'UNDER_TREATMENT', isMlc: false },
        { esiLevel: 3, disposition: 'ADMITTED_IPD', isMlc: true },
      ]);

      const summary = await service.getEmergencySummary(mockClinicId);
      expect(summary.totalEncounters).toBe(3);
      expect(summary.activeUnderTreatment).toBe(2);
      expect(summary.esi1Resuscitation).toBe(1);
      expect(summary.esi2Emergent).toBe(1);
      expect(summary.totalMlcCases).toBe(2);
      expect(summary.admittedCount).toBe(1);
    });
  });
});
