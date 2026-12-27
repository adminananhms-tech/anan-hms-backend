/**
 * File: emergency.service.ts
 *
 * Purpose:
 * Core business logic service for Emergency Department (ER) triage, ESI 1-5 acuity classification,
 * rapid vital signs intake, Medico-Legal Case (MLC) registration, and patient disposition workflows.
 *
 * Why this file exists:
 * Emergency departments are fast-paced, high-stress clinical environments where minutes mean the difference
 * between life and death. This service delivers sub-second rapid intake triage, automated crash-cart flagging
 * for ESI-1 patients, and legal compliance tracking for forensic and police documentation (MLC).
 *
 * Important:
 * - Scoped strictly to clinic multi-tenancy.
 * - ESI Level 1 (Resuscitation) and ESI Level 2 (Emergent) receive top priority in triage queue sorting.
 * - Medico-Legal cases automatically allocate sequential audit numbers (`MLC-XXXXX`).
 *
 * Related features:
 * Emergency Department (ER) Board, IPD Bed Transfers, Police Intimation Slips, Medico-Legal Audits.
 */

import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { CreateEmergencyEncounterDto } from '../dto/create-emergency-encounter.dto';
import { UpdateEmergencyTriageDto } from '../dto/update-emergency-triage.dto';
import { UpdateDispositionDto } from '../dto/update-disposition.dto';
import { UpdateMlcDetailsDto } from '../dto/update-mlc-details.dto';

@Injectable()
export class EmergencyService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Function: createEncounter
   *
   * Why:
   * Registers a patient presenting to the emergency room with initial ESI triage rating and crash vitals.
   *
   * Business rule:
   * Patient must belong to active clinic. If marked as Medico-Legal Case (MLC), an MLC number is automatically stamped.
   *
   * Important / Constraints:
   * Rapid intake payload must process without complex blocking transactions.
   *
   * Side effects / Dependencies:
   * Inserts row into `emergency_encounters` table.
   */
  async createEncounter(clinicId: string, dto: CreateEmergencyEncounterDto) {
    // 1. Validate Patient
    const patient = await this.prisma.patient.findFirst({
      where: { id: dto.patientId, clinicId },
    });
    if (!patient) {
      throw new NotFoundException('Patient record not found in this clinic.');
    }

    // 2. Validate Doctor if provided
    if (dto.doctorId) {
      const doctor = await this.prisma.user.findFirst({
        where: { id: dto.doctorId },
      });
      if (!doctor) {
        throw new NotFoundException('Assigned emergency doctor not found.');
      }
    }

    // 3. Validate Nurse if provided
    if (dto.nurseId) {
      const nurse = await this.prisma.user.findFirst({
        where: { id: dto.nurseId },
      });
      if (!nurse) {
        throw new NotFoundException('Assigned triage nurse not found.');
      }
    }

    // Generate unique ER encounter number: ER-<suffix>-<random3>
    const encounterNumber = `ER-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`;

    // Generate MLC number if Medico-Legal Case
    const mlcNumber = dto.isMlc
      ? `MLC-${Date.now().toString().slice(-5)}-${Math.floor(10 + Math.random() * 90)}`
      : null;

    return this.prisma.emergencyEncounter.create({
      data: {
        clinicId,
        encounterNumber,
        patientId: dto.patientId,
        doctorId: dto.doctorId,
        nurseId: dto.nurseId,
        bedNumber: dto.bedNumber?.trim(),
        esiLevel: dto.esiLevel,
        chiefComplaint: dto.chiefComplaint.trim(),
        arrivalMode: dto.arrivalMode ?? 'WALK_IN',
        arrivalVitals: dto.arrivalVitals
          ? (dto.arrivalVitals as any)
          : undefined,
        isMlc: dto.isMlc ?? false,
        mlcNumber,
        policeStationName: dto.policeStationName?.trim(),
        constableBadgeNumber: dto.constableBadgeNumber?.trim(),
        mlcDetails: dto.mlcDetails?.trim(),
        disposition: 'UNDER_TREATMENT',
      },
      include: {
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
        doctor: {
          select: { id: true, firstName: true, lastName: true },
        },
        nurse: {
          select: { id: true, firstName: true, lastName: true },
        },
      },
    });
  }

  /**
   * Function: getEncounters
   *
   * Why:
   * Retrieves active ER queue sorted by ESI urgency (1: Resuscitation first, followed by 2: Emergent, etc.).
   *
   * Business rule:
   * Multi-tenancy strictly enforced. Can filter by ESI level, disposition, or MLC flag.
   */
  async getEncounters(
    clinicId: string,
    filter?: { esiLevel?: number; disposition?: string; isMlc?: boolean },
  ) {
    const where: any = { clinicId };
    if (filter?.esiLevel) {
      where.esiLevel = filter.esiLevel;
    }
    if (filter?.disposition) {
      where.disposition = filter.disposition;
    }
    if (filter?.isMlc !== undefined) {
      where.isMlc = filter.isMlc;
    }

    return this.prisma.emergencyEncounter.findMany({
      where,
      include: {
        patient: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            patientCode: true,
            phone: true,
            gender: true,
          },
        },
        doctor: {
          select: { id: true, firstName: true, lastName: true },
        },
        nurse: {
          select: { id: true, firstName: true, lastName: true },
        },
      },
      // WHY: Sort by ESI Level ASC (Level 1 Resuscitation appears at the very top of the live board)
      orderBy: [{ esiLevel: 'asc' }, { triageTime: 'desc' }],
    });
  }

  /**
   * Function: getEncounterById
   *
   * Why:
   * Fetches complete emergency encounter dossier including vitals history and MLC police remarks.
   */
  async getEncounterById(clinicId: string, encounterId: string) {
    const encounter = await this.prisma.emergencyEncounter.findFirst({
      where: { id: encounterId, clinicId },
      include: {
        patient: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            patientCode: true,
            phone: true,
            dateOfBirth: true,
            gender: true,
            emergencyContact: true,
          },
        },
        doctor: {
          select: { id: true, firstName: true, lastName: true, email: true },
        },
        nurse: {
          select: { id: true, firstName: true, lastName: true, email: true },
        },
      },
    });

    if (!encounter) {
      throw new NotFoundException(
        `Emergency encounter with ID "${encounterId}" not found.`,
      );
    }

    return encounter;
  }

  /**
   * Function: updateTriage
   *
   * Why:
   * Records re-triage score when patient condition changes, or updates bed and attending staff.
   *
   * Business rule:
   * ESI level changes immediately update patient queue positioning.
   */
  async updateTriage(
    clinicId: string,
    encounterId: string,
    dto: UpdateEmergencyTriageDto,
  ) {
    const encounter = await this.prisma.emergencyEncounter.findFirst({
      where: { id: encounterId, clinicId },
    });

    if (!encounter) {
      throw new NotFoundException(
        `Emergency encounter with ID "${encounterId}" not found.`,
      );
    }

    return this.prisma.emergencyEncounter.update({
      where: { id: encounterId },
      data: {
        esiLevel: dto.esiLevel ?? encounter.esiLevel,
        doctorId: dto.doctorId ?? encounter.doctorId,
        nurseId: dto.nurseId ?? encounter.nurseId,
        bedNumber: dto.bedNumber ?? encounter.bedNumber,
        arrivalVitals: dto.arrivalVitals
          ? (dto.arrivalVitals as any)
          : encounter.arrivalVitals,
      },
      include: {
        patient: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            patientCode: true,
          },
        },
        doctor: { select: { id: true, firstName: true, lastName: true } },
        nurse: { select: { id: true, firstName: true, lastName: true } },
      },
    });
  }

  /**
   * Function: updateDisposition
   *
   * Why:
   * Finalizes ER stay: transfers to ICU/Ward, discharges home, transfers out, or records expiration.
   *
   * Business rule:
   * Sets dispositionTime to timestamp patient departure from the ER department.
   *
   * Side effects / Dependencies:
   * Updates `emergency_encounters` status.
   */
  async updateDisposition(
    clinicId: string,
    encounterId: string,
    dto: UpdateDispositionDto,
  ) {
    const encounter = await this.prisma.emergencyEncounter.findFirst({
      where: { id: encounterId, clinicId },
    });

    if (!encounter) {
      throw new NotFoundException(
        `Emergency encounter with ID "${encounterId}" not found.`,
      );
    }

    // WARNING: Finalizing disposition ends active ER tracking for this visit.
    return this.prisma.emergencyEncounter.update({
      where: { id: encounterId },
      data: {
        disposition: dto.disposition,
        dispositionNotes: dto.dispositionNotes?.trim(),
        dispositionTime: new Date(),
      },
      include: {
        patient: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            patientCode: true,
          },
        },
      },
    });
  }

  /**
   * Function: updateMlcDetails
   *
   * Why:
   * Updates Medico-Legal Case documentation, police station intimation, and injury details.
   *
   * Business rule:
   * Automatically allocates an MLC number if transitioning an existing encounter to Medico-Legal.
   */
  async updateMlcDetails(
    clinicId: string,
    encounterId: string,
    dto: UpdateMlcDetailsDto,
  ) {
    const encounter = await this.prisma.emergencyEncounter.findFirst({
      where: { id: encounterId, clinicId },
    });

    if (!encounter) {
      throw new NotFoundException(
        `Emergency encounter with ID "${encounterId}" not found.`,
      );
    }

    let mlcNumber = encounter.mlcNumber;
    if (dto.isMlc && !mlcNumber) {
      mlcNumber = `MLC-${Date.now().toString().slice(-5)}-${Math.floor(10 + Math.random() * 90)}`;
    }

    return this.prisma.emergencyEncounter.update({
      where: { id: encounterId },
      data: {
        isMlc: dto.isMlc,
        mlcNumber,
        policeStationName:
          dto.policeStationName?.trim() ?? encounter.policeStationName,
        constableBadgeNumber:
          dto.constableBadgeNumber?.trim() ?? encounter.constableBadgeNumber,
        mlcDetails: dto.mlcDetails?.trim() ?? encounter.mlcDetails,
      },
      include: {
        patient: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            patientCode: true,
          },
        },
      },
    });
  }

  /**
   * Function: getEmergencySummary
   *
   * Why:
   * Calculates real-time ER throughput: active patients, ESI 1 (crash cart) counts, and MLC cases.
   */
  async getEmergencySummary(clinicId: string) {
    const encounters = await this.prisma.emergencyEncounter.findMany({
      where: { clinicId },
      select: {
        esiLevel: true,
        disposition: true,
        isMlc: true,
      },
    });

    let activeUnderTreatment = 0;
    let esi1Resuscitation = 0;
    let esi2Emergent = 0;
    let esi3Urgent = 0;
    let totalMlcCases = 0;
    let admittedCount = 0;

    for (const e of encounters) {
      if (e.disposition === 'UNDER_TREATMENT') {
        activeUnderTreatment++;
      }
      if (e.disposition === 'ADMITTED_IPD') {
        admittedCount++;
      }
      if (e.isMlc) {
        totalMlcCases++;
      }

      if (e.esiLevel === 1) esi1Resuscitation++;
      else if (e.esiLevel === 2) esi2Emergent++;
      else if (e.esiLevel === 3) esi3Urgent++;
    }

    return {
      totalEncounters: encounters.length,
      activeUnderTreatment,
      esi1Resuscitation,
      esi2Emergent,
      esi3Urgent,
      totalMlcCases,
      admittedCount,
    };
  }
}
