/**
 * File: create-pharmacy-item.dto.ts
 *
 * Purpose:
 * Data transfer object for adding and updating medications and clinical consumables in the hospital formulary.
 *
 * Why this file exists:
 * Master catalog registration requires strict categorization, schedule classifications (Schedule H, H1, X),
 * and reorder thresholds to prevent stockouts of critical life-saving drugs.
 *
 * Important:
 * - Schedule types govern legal dispensing constraints (e.g. Schedule X mandates doctor prescription lock).
 * - Reorder level triggers automated low-stock warnings across the hospital.
 *
 * Related features:
 * Pharmacy Master Formulary, Low-Stock Notification Engine, Doctor E-Prescribing
 */

import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsNumber,
  IsInt,
  Min,
} from 'class-validator';

export class CreatePharmacyItemDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsString()
  @IsNotEmpty()
  genericName: string;

  @IsString()
  @IsOptional()
  category?: string = 'TABLET'; // TABLET, CAPSULE, SYRUP, INJECTION, OINTMENT, CONSUMABLE, IV_FLUID

  @IsString()
  @IsOptional()
  hsnCode?: string;

  @IsString()
  @IsOptional()
  scheduleType?: string = 'NORMAL'; // NORMAL, SCHEDULE_H, SCHEDULE_H1, SCHEDULE_X, NARCOTIC

  @IsString()
  @IsOptional()
  unit?: string = 'STRIP'; // STRIP, VIAL, BOTTLE, PIECE, TUBE

  @IsInt()
  @Min(1)
  @IsOptional()
  unitsPerPack?: number = 1;

  @IsInt()
  @Min(0)
  @IsOptional()
  reorderLevel?: number = 20;

  @IsNumber()
  @Min(0)
  @IsOptional()
  taxRatePercent?: number = 0;
}
