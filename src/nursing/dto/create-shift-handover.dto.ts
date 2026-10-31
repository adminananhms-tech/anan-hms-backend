/**
 * File: create-shift-handover.dto.ts
 *
 * Purpose:
 * Data transfer object for structured SBAR nursing shift handover reports.
 *
 * Why this file exists:
 * The Joint Commission and NABH require structured handover protocols during shift changes
 * to ensure incoming nursing teams understand patient status, critical alerts, and orders.
 *
 * Important:
 * - Ward name must identify the clinical unit (e.g., ICU, Ward A).
 * - Shift name must be MORNING, EVENING, or NIGHT.
 *
 * Related features:
 * Nursing Shift Roster, Critical Inpatient Alerts
 */

import { IsString, IsNotEmpty, IsOptional, IsIn } from 'class-validator';

export class CreateShiftHandoverDto {
  @IsString()
  @IsNotEmpty()
  wardName: string;

  @IsString()
  @IsNotEmpty()
  @IsIn(['MORNING', 'EVENING', 'NIGHT'])
  shiftName: 'MORNING' | 'EVENING' | 'NIGHT';

  @IsString()
  @IsOptional()
  incomingNurseId?: string;

  @IsString()
  @IsOptional()
  criticalAlerts?: string;

  @IsString()
  @IsNotEmpty()
  notes: string;
}

