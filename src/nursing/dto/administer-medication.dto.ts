/**
 * File: administer-medication.dto.ts
 *
 * Purpose:
 * Data transfer object for signing off or holding a scheduled medication dose.
 *
 * Why this file exists:
 * Hospitals mandate precise recording of whether a dose was GIVEN, HELD, or REFUSED,
 * accompanied by the nurse's clinical rationale and exact timestamp.
 *
 * Important:
 * - Status must be one of: GIVEN, MISSED, REFUSED, HELD.
 * - If status is HELD or REFUSED, remarks should explain the clinical indication.
 *
 * Related features:
 * Nursing MAR Sign-off, Adverse Reaction Tracking
 */

import { IsString, IsNotEmpty, IsOptional, IsIn } from 'class-validator';

export class AdministerMedicationDto {
  @IsString()
  @IsNotEmpty()
  @IsIn(['GIVEN', 'MISSED', 'REFUSED', 'HELD'])
  status: 'GIVEN' | 'MISSED' | 'REFUSED' | 'HELD';

  @IsString()
  @IsOptional()
  remarks?: string;
}

