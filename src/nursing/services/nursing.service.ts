/**
 * File: nursing.service.ts
 *
 * Purpose:
 * Core business logic and database orchestration for Nursing Workstations,
 * Medication Administration Records (MAR), TPR Graphic Vitals Curves, and SBAR Shift Handovers.
 *
 * Why this file exists:
 * Inpatient clinical safety requires strict oversight of drug administration times to eliminate
 * wrong-dose or missed-dose medication errors, provides graphical vitals curves to detect patient
 * deterioration (such as sepsis), and ensures seamless nurse communication across shift rotations.
 *
 * Important:
 * - Multi-Tenant Isolation: All queries are strictly scoped by `clinicId`.
 * - MAR Overdue Rules: Pending doses scheduled >45 minutes in the past are flagged as overdue.
 * - SBAR Integrity: Handovers require formal acknowledgment by the incoming nurse.
 *
 * Related features:
 * Inpatient (IPD) Beds, Pharmacy Dispensing, Clinical Charting, Daily Round Notes
 */

import {
  Injectable,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { CreateMedicationScheduleDto } from '../dto/create-medication-schedule.dto';
import { AdministerMedicationDto } from '../dto/administer-medication.dto';
import { CreateShiftHandoverDto } from '../dto/create-shift-handover.dto';
import { RecordTprVitalsDto } from '../dto/record-tpr-vitals.dto';

@Injectable()
export class NursingService {
  constructor(private prisma: PrismaService) {}

  /**
   * Function: getMedicationSchedules
   *
   * Why:
   * Retrieves active medication administration schedules for inpatients with real-time overdue alerts.
   *
   * Business rule:
   * A dose is considered `isOverdue` if it remains in `PENDING` status >45 minutes past `scheduledTime`.
   */
  async getMedicationSchedules(
    clinicId: string,
    admissionId?: string,
    status?: string,
  ) {
    const where: any = { clinicId };
    if (admissionId) {
      where.admissionId = admissionId;
    }
    if (status && status !== 'ALL') {
      where.status = status;
    }

    const schedules = await this.prisma.medicationSchedule.findMany({
      where,
      include: {
        admission: {
          select: {
            id: true,
            admissionNumber: true,
            patient: {
              select: {
                id: true,
                patientCode: true,
                firstName: true,
                lastName: true,
                gender: true,
              },
            },
            bed: {
              select: {
                id: true,
                bedNumber: true,
                room: { select: { roomNumber: true, roomType: true } },
              },
            },
          },
        },
        nurse: { select: { id: true, firstName: true, lastName: true } },
      },
      orderBy: { scheduledTime: 'asc' },
    });

    const now = new Date();
    const fortyFiveMinutesAgo = new Date(now.getTime() - 45 * 60 * 1000);

    return schedules.map((s) => {
      const isOverdue =
        s.status === 'PENDING' && s.scheduledTime < fortyFiveMinutesAgo;
      return {
        ...s,
        isOverdue,
      };
    });
  }

  /**
   * Function: createMedicationSchedule
   *
   * Why:
   * Creates an individual or scheduled drug dose record for an admitted inpatient.
   *
   * Business rule:
   * Can only schedule medications for active admissions (`status === 'ADMITTED'`).
   */
  async createMedicationSchedule(
    clinicId: string,
    dto: CreateMedicationScheduleDto,
  ) {
    const admission = await this.prisma.admission.findFirst({
      where: { id: dto.admissionId, clinicId, status: 'ADMITTED' },
    });
    if (!admission) {
      throw new NotFoundException(
        'Active inpatient admission not found in this clinic.',
      );
    }

    const scheduledDate = new Date(dto.scheduledTime);
    if (isNaN(scheduledDate.getTime())) {
      throw new BadRequestException('Invalid scheduled date/time format.');
    }

    return this.prisma.medicationSchedule.create({
      data: {
        clinicId,
        admissionId: dto.admissionId,
        medicineName: dto.medicineName.trim(),
        dosage: dto.dosage.trim(),
        route: dto.route || 'ORAL',
        frequency: dto.frequency || 'BD',
        scheduledTime: scheduledDate,
        remarks: dto.remarks?.trim(),
        status: 'PENDING',
      },
      include: {
        admission: {
          include: { patient: true, bed: { include: { room: true } } },
        },
      },
    });
  }

  /**
   * Function: administerDose
   *
   * Why:
   * Signs off on a scheduled dose when given by a nurse at the bedside, or marks it held/refused with clinical remarks.
   *
   * Business rule:
   * Once a dose is finalized, records the administering nurse's ID and timestamp.
   *
   * Side effects / Dependencies:
   * Updates `MedicationSchedule.status`, `administeredAt`, and `administeredBy`.
   */
  async administerDose(
    clinicId: string,
    scheduleId: string,
    nurseId: string,
    dto: AdministerMedicationDto,
  ) {
    const schedule = await this.prisma.medicationSchedule.findFirst({
      where: { id: scheduleId, clinicId },
    });
    if (!schedule) {
      throw new NotFoundException('Medication schedule not found.');
    }

    return this.prisma.medicationSchedule.update({
      where: { id: scheduleId },
      data: {
        status: dto.status,
        administeredAt: new Date(),
        administeredBy: nurseId,
        remarks: dto.remarks ? dto.remarks.trim() : schedule.remarks,
      },
      include: {
        nurse: { select: { id: true, firstName: true, lastName: true } },
      },
    });
  }

  /**
   * Function: recordTprVitals
   *
   * Why:
   * Saves bedside vitals (Temperature, Pulse, Respiration, Blood Pressure, SpO2)
   * into the patient's inpatient record to power graphic clinical trend curves.
   *
   * Side effects / Dependencies:
   * Inserts an immutable row into `ipd_daily_logs`.
   */
  async recordTprVitals(
    clinicId: string,
    nurseId: string,
    dto: RecordTprVitalsDto,
  ) {
    const admission = await this.prisma.admission.findFirst({
      where: { id: dto.admissionId, clinicId, status: 'ADMITTED' },
    });
    if (!admission) {
      throw new NotFoundException('Active inpatient admission not found.');
    }

    const vitalsJson = {
      temperatureF: dto.temperatureF,
      pulseBpm: dto.pulseBpm,
      respirationRate: dto.respirationRate,
      systolicBp: dto.systolicBp,
      diastolicBp: dto.diastolicBp,
      spo2Percent: dto.spo2Percent ?? 98,
    };

    return this.prisma.ipdDailyLog.create({
      data: {
        clinicId,
        admissionId: dto.admissionId,
        logType: 'NURSING_NOTE',
        notes: dto.clinicalNotes
          ? dto.clinicalNotes.trim()
          : 'Bedside TPR Vitals Recorded',
        vitals: vitalsJson,
        charges: 0,
        recordedAt: new Date(),
      },
    });
  }

  /**
   * Function: getTprVitalsHistory
   *
   * Why:
   * Aggregates all recorded vitals for an inpatient stay into a chronological time series
   * suitable for graphic TPR curves.
   */
  async getTprVitalsHistory(clinicId: string, admissionId: string) {
    const logs = await this.prisma.ipdDailyLog.findMany({
      where: {
        clinicId,
        admissionId,
        vitals: { not: null as any },
      },
      orderBy: { recordedAt: 'asc' },
    });

    return logs.map((log) => {
      const v = (log.vitals as any) || {};
      return {
        id: log.id,
        recordedAt: log.recordedAt,
        temperatureF: v.temperatureF ?? v.temperature ?? 98.6,
        pulseBpm: v.pulseBpm ?? v.pulse ?? 72,
        respirationRate: v.respirationRate ?? v.respiration ?? 18,
        systolicBp: v.systolicBp ?? 120,
        diastolicBp: v.diastolicBp ?? 80,
        spo2Percent: v.spo2Percent ?? v.spo2 ?? 98,
        notes: log.notes,
      };
    });
  }

  /**
   * Function: getShiftHandovers
   *
   * Why:
   * Retrieves SBAR shift handovers for ward teams to review prior shift alerts and clinical directives.
   */
  async getShiftHandovers(clinicId: string, wardName?: string, limit = 20) {
    const where: any = { clinicId };
    if (wardName && wardName !== 'ALL') {
      where.wardName = wardName;
    }

    return this.prisma.nurseShiftHandover.findMany({
      where,
      include: {
        outgoingNurse: {
          select: { id: true, firstName: true, lastName: true },
        },
        incomingNurse: {
          select: { id: true, firstName: true, lastName: true },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  }

  /**
   * Function: createShiftHandover
   *
   * Why:
   * Registers a new SBAR shift handover note by the outgoing nurse at shift change.
   */
  async createShiftHandover(
    clinicId: string,
    outgoingNurseId: string,
    dto: CreateShiftHandoverDto,
  ) {
    return this.prisma.nurseShiftHandover.create({
      data: {
        clinicId,
        wardName: dto.wardName.trim(),
        shiftName: dto.shiftName,
        handoverDate: new Date(),
        outgoingNurseId,
        incomingNurseId: dto.incomingNurseId || null,
        criticalAlerts: dto.criticalAlerts?.trim(),
        notes: dto.notes.trim(),
        status: 'SUBMITTED',
      },
      include: {
        outgoingNurse: {
          select: { id: true, firstName: true, lastName: true },
        },
      },
    });
  }

  /**
   * Function: acknowledgeShiftHandover
   *
   * Why:
   * Acknowledges receipt of a shift handover note by the incoming nurse on duty.
   */
  async acknowledgeShiftHandover(
    clinicId: string,
    handoverId: string,
    incomingNurseId: string,
  ) {
    const handover = await this.prisma.nurseShiftHandover.findFirst({
      where: { id: handoverId, clinicId },
    });
    if (!handover) {
      throw new NotFoundException('Shift handover note not found.');
    }

    return this.prisma.nurseShiftHandover.update({
      where: { id: handoverId },
      data: {
        status: 'ACKNOWLEDGED',
        incomingNurseId,
        acknowledgedAt: new Date(),
      },
      include: {
        outgoingNurse: {
          select: { id: true, firstName: true, lastName: true },
        },
        incomingNurse: {
          select: { id: true, firstName: true, lastName: true },
        },
      },
    });
  }
}
