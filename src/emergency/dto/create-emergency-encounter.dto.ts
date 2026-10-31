/**
 * File: create-emergency-encounter.dto.ts
 *
 * Purpose:
 * Data Transfer Object for rapid intake (<30 seconds) and ESI 1-5 triage categorization in the Emergency Room.
 *
 * Why this file exists:
 * In acute trauma and resuscitation cases, clinical intake cannot wait for lengthy demographic forms.
 * This DTO captures minimum critical details: patient identifier, arrival mode, chief complaint,
 * Emergency Severity Index (1: Resuscitation to 5: Non-urgent), initial crash vitals, and MLC flag.
 *
 * Important:
 * - ESI Level 1 (Immediate Resuscitation) triggers red-flag crash cart priority.
 * - ESI Level must be an integer between 1 and 5.
 *
 * Related features:
 * Emergency Department (ER), Trauma Resuscitation, Medico-Legal Case Register, IPD Admission.
 */

import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';

export class CreateEmergencyEncounterDto {
  @IsString()
  @IsNotEmpty()
  patientId: string;

  @IsString()
  @IsOptional()
  doctorId?: string;

  @IsString()
  @IsOptional()
  nurseId?: string;

  @IsString()
  @IsOptional()
  bedNumber?: string;

  @IsInt()
  @Min(1)
  @Max(5)
  esiLevel: number;

  @IsString()
  @IsNotEmpty()
  chiefComplaint: string;

  @IsString()
  @IsOptional()
  @IsIn(['WALK_IN', 'AMBULANCE', 'POLICE', 'TRANSFER'])
  arrivalMode?: string;

  @IsObject()
  @IsOptional()
  arrivalVitals?: {
    temperatureF?: number;
    pulseBpm?: number;
    bpSystolic?: number;
    bpDiastolic?: number;
    spo2?: number;
    gcs?: number;
    painScore?: number;
  };

  @IsBoolean()
  @IsOptional()
  isMlc?: boolean;

  @IsString()
  @IsOptional()
  policeStationName?: string;

  @IsString()
  @IsOptional()
  constableBadgeNumber?: string;

  @IsString()
  @IsOptional()
  mlcDetails?: string;
}
