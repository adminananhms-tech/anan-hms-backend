/**
 * File: nursing.service.spec.ts
 *
 * Purpose:
 * Unit test suite for NursingService verifying MAR scheduling, overdue dose calculations,
 * TPR vitals trend extraction, and SBAR shift handovers.
 *
 * Why this file exists:
 * Guarantees that nursing safety checks (preventing missed doses, tracking administration audits)
 * operate reliably without regression.
 */

import { Test, TestingModule } from '@nestjs/testing';
import { NursingService } from './nursing.service';
import { PrismaService } from '../../database/prisma.service';
import { NotFoundException } from '@nestjs/common';

describe('NursingService', () => {
  let service: NursingService;

  const mockClinicId = 'clinic-apex-01';
  const mockNurseId = 'nurse-sarah-01';

  const mockPrismaService: any = {
    medicationSchedule: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    admission: {
      findFirst: jest.fn(),
    },
    ipdDailyLog: {
      findMany: jest.fn(),
      create: jest.fn(),
    },
    nurseShiftHandover: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        NursingService,
        { provide: PrismaService, useValue: mockPrismaService },
      ],
    }).compile();

    service = module.get<NursingService>(NursingService);
  });

  describe('getMedicationSchedules', () => {
    it('should correctly flag overdue doses when pending >45 mins past scheduled time', async () => {
      const now = new Date();
      const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000);
      const twoHoursFuture = new Date(now.getTime() + 120 * 60 * 1000);

      mockPrismaService.medicationSchedule.findMany.mockResolvedValue([
        {
          id: 'sched-overdue',
          medicineName: 'Ceftriaxone 1g IV',
          scheduledTime: oneHourAgo,
          status: 'PENDING',
        },
        {
          id: 'sched-future',
          medicineName: 'Paracetamol 650mg Oral',
          scheduledTime: twoHoursFuture,
          status: 'PENDING',
        },
        {
          id: 'sched-given',
          medicineName: 'Pantoprazole 40mg IV',
          scheduledTime: oneHourAgo,
          status: 'GIVEN',
        },
      ]);

      const result = await service.getMedicationSchedules(mockClinicId);

      expect(result).toHaveLength(3);
      expect(result[0].isOverdue).toBe(true); // PENDING and >45 min past
      expect(result[1].isOverdue).toBe(false); // Future dose
      expect(result[2].isOverdue).toBe(false); // Already given
    });
  });

  describe('createMedicationSchedule', () => {
    it('should throw NotFoundException if admission is not found or not active', async () => {
      mockPrismaService.admission.findFirst.mockResolvedValue(null);

      await expect(
        service.createMedicationSchedule(mockClinicId, {
          admissionId: 'invalid-adm',
          medicineName: 'Amikacin 500mg',
          dosage: '500mg IV',
          scheduledTime: new Date().toISOString(),
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('should successfully create medication schedule for active admission', async () => {
      mockPrismaService.admission.findFirst.mockResolvedValue({
        id: 'adm-100',
        status: 'ADMITTED',
      });
      mockPrismaService.medicationSchedule.create.mockResolvedValue({
        id: 'sched-1',
        medicineName: 'Amikacin 500mg',
        status: 'PENDING',
      });

      const result = await service.createMedicationSchedule(mockClinicId, {
        admissionId: 'adm-100',
        medicineName: 'Amikacin 500mg',
        dosage: '500mg IV',
        route: 'IV',
        frequency: 'BD',
        scheduledTime: new Date().toISOString(),
      });

      expect(result.id).toBe('sched-1');
      expect(mockPrismaService.medicationSchedule.create).toHaveBeenCalled();
    });
  });

  describe('administerDose', () => {
    it('should update dose status to GIVEN with nurse ID and timestamp', async () => {
      mockPrismaService.medicationSchedule.findFirst.mockResolvedValue({
        id: 'sched-1',
        status: 'PENDING',
        remarks: null,
      });

      mockPrismaService.medicationSchedule.update.mockResolvedValue({
        id: 'sched-1',
        status: 'GIVEN',
        administeredBy: mockNurseId,
      });

      const result = await service.administerDose(
        mockClinicId,
        'sched-1',
        mockNurseId,
        {
          status: 'GIVEN',
          remarks:
            'Administered via peripheral IV cannula without adverse reactions',
        },
      );

      expect(result.status).toBe('GIVEN');
      expect(mockPrismaService.medicationSchedule.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'sched-1' },
          data: expect.objectContaining({
            status: 'GIVEN',
            administeredBy: mockNurseId,
          }),
        }),
      );
    });
  });

  describe('recordTprVitals & getTprVitalsHistory', () => {
    it('should record bedside vitals into daily logs', async () => {
      mockPrismaService.admission.findFirst.mockResolvedValue({
        id: 'adm-100',
      });
      mockPrismaService.ipdDailyLog.create.mockResolvedValue({
        id: 'log-vitals-1',
        logType: 'NURSING_NOTE',
      });

      const result = await service.recordTprVitals(mockClinicId, mockNurseId, {
        admissionId: 'adm-100',
        temperatureF: 99.4,
        pulseBpm: 88,
        respirationRate: 20,
        systolicBp: 130,
        diastolicBp: 85,
        spo2Percent: 97,
        clinicalNotes: 'Mild fever, alert and oriented',
      });

      expect(result.id).toBe('log-vitals-1');
      expect(mockPrismaService.ipdDailyLog.create).toHaveBeenCalled();
    });

    it('should extract structured chronological TPR history', async () => {
      mockPrismaService.ipdDailyLog.findMany.mockResolvedValue([
        {
          id: 'log-1',
          recordedAt: new Date('2026-10-31T08:00:00Z'),
          notes: 'Morning round vitals',
          vitals: {
            temperatureF: 98.6,
            pulseBpm: 72,
            respirationRate: 18,
            systolicBp: 120,
            diastolicBp: 80,
            spo2Percent: 99,
          },
        },
      ]);

      const history = await service.getTprVitalsHistory(
        mockClinicId,
        'adm-100',
      );

      expect(history).toHaveLength(1);
      expect(history[0].temperatureF).toBe(98.6);
      expect(history[0].pulseBpm).toBe(72);
      expect(history[0].systolicBp).toBe(120);
    });
  });

  describe('shift handovers', () => {
    it('should create and acknowledge SBAR shift handovers', async () => {
      mockPrismaService.nurseShiftHandover.create.mockResolvedValue({
        id: 'handover-1',
        wardName: 'ICU',
        shiftName: 'MORNING',
        status: 'SUBMITTED',
      });

      const created = await service.createShiftHandover(
        mockClinicId,
        mockNurseId,
        {
          wardName: 'ICU',
          shiftName: 'MORNING',
          notes: 'Bed 3 extubated successfully. Bed 5 inotropes tapering.',
          criticalAlerts: 'Bed 2 ABG pending at 14:00',
        },
      );

      expect(created.id).toBe('handover-1');

      mockPrismaService.nurseShiftHandover.findFirst.mockResolvedValue({
        id: 'handover-1',
        status: 'SUBMITTED',
      });
      mockPrismaService.nurseShiftHandover.update.mockResolvedValue({
        id: 'handover-1',
        status: 'ACKNOWLEDGED',
        incomingNurseId: 'nurse-evening-02',
      });

      const acknowledged = await service.acknowledgeShiftHandover(
        mockClinicId,
        'handover-1',
        'nurse-evening-02',
      );

      expect(acknowledged.status).toBe('ACKNOWLEDGED');
    });
  });
});
