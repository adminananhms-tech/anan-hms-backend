/**
 * File: create-dispense.dto.ts
 *
 * Purpose:
 * Data transfer object for dispensing medications to patients with line item batch allocations.
 *
 * Why this file exists:
 * Ensures structured validation when dispensing medications from the pharmacy counter, whether
 * linked to a doctor e-prescription, an inpatient admission, or a walk-in retail encounter.
 *
 * Important:
 * - Each item must specify the exact batch ID to guarantee atomic FEFO stock deduction.
 * - Quantities must be positive non-zero integers.
 *
 * Related features:
 * Pharmacy Counter Dispensing, Automated Stock Deduction, Patient Billing Ledger
 */

import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsNumber,
  IsInt,
  IsArray,
  ValidateNested,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';

export class DispenseItemDto {
  @IsString()
  @IsNotEmpty()
  itemId: string;

  @IsString()
  @IsNotEmpty()
  batchId: string;

  @IsInt()
  @Min(1)
  quantity: number;

  @IsNumber()
  @Min(0)
  unitPrice: number;

  @IsNumber()
  @Min(0)
  @IsOptional()
  taxPercent?: number = 0;
}

export class CreateDispenseDto {
  @IsString()
  @IsOptional()
  patientId?: string;

  @IsString()
  @IsOptional()
  consultationId?: string;

  @IsString()
  @IsOptional()
  admissionId?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => DispenseItemDto)
  items: DispenseItemDto[];

  @IsNumber()
  @Min(0)
  @IsOptional()
  discountAmount?: number = 0;

  @IsString()
  @IsOptional()
  notes?: string;
}
