/**
 * File: create-medication-schedule.dto.ts
 *
 * Purpose:
 * Data transfer object for scheduling inpatient medication dosages (MAR).
 *
 * Why this file exists:
 * Doctors order medications with specific dosage frequencies (BD, TDS, QID, STAT).
 * This DTO creates the scheduled administration times for nurses to administer at the bedside.
 *
 * Important:
 * - `scheduledTime` must be a valid ISO date string.
 * - `route` identifies administration pathway (Oral, IV, IM, SC, etc.).
 *
 * Related features:
 * Nursing MAR, IPD Ward Orders, Patient Safety Dose Tracking
 */

import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsDateString,
} from 'class-validator';

export class CreateMedicationScheduleDto {
  @IsString()
  @IsNotEmpty()
  admissionId: string;

  @IsString()
  @IsNotEmpty()
  medicineName: string;

  @IsString()
  @IsNotEmpty()
  dosage: string;

  @IsString()
  @IsOptional()
  route?: string = 'ORAL'; // ORAL, IV, IM, SC, TOPICAL, INHALATION

  @IsString()
  @IsOptional()
  frequency?: string = 'BD'; // STAT, OD, BD, TDS, QID, SOS

  @IsDateString()
  @IsNotEmpty()
  scheduledTime: string;

  @IsString()
  @IsOptional()
  remarks?: string;
}
