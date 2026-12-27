/**
 * File: update-emergency-triage.dto.ts
 *
 * Purpose:
 * Data Transfer Object for re-triaging emergency patients or updating clinical vitals during ER stay.
 *
 * Why this file exists:
 * Patient conditions in the emergency ward can rapidly deteriorate (e.g. ESI 3 escalating to ESI 2 or 1).
 * Re-triage captures changing acuity and doctor/nurse bed re-assignments.
 *
 * Important:
 * - Acuity escalations alert ER attending staff.
 *
 * Related features:
 * Continuous ER Vitals Monitoring, Resuscitation Escalation, Bed Allocation.
 */

import {
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';

export class UpdateEmergencyTriageDto {
  @IsInt()
  @IsOptional()
  @Min(1)
  @Max(5)
  esiLevel?: number;

  @IsString()
  @IsOptional()
  doctorId?: string;

  @IsString()
  @IsOptional()
  nurseId?: string;

  @IsString()
  @IsOptional()
  bedNumber?: string;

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
}
