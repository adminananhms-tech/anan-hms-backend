/**
 * File: create-batch.dto.ts
 *
 * Purpose:
 * Data transfer object for inwarding medicine batches with purchase pricing, MRP, and strict expiry dates.
 *
 * Why this file exists:
 * Hospitals must track every individual manufactured batch of medicine along with its expiry date
 * to enforce FEFO (First-Expiry, First-Out) dispensing and prevent administration of expired pharmaceuticals.
 *
 * Important:
 * - Expiry date must be parsed as a valid future or valid ISO timestamp.
 * - Current stock must not be negative.
 *
 * Related features:
 * Pharmacy Inwarding (GRN), Batch Expiry Alerts, FEFO Dispensing Queue
 */

import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsNumber,
  IsInt,
  IsDateString,
  Min,
} from 'class-validator';

export class CreateBatchDto {
  @IsString()
  @IsNotEmpty()
  itemId: string;

  @IsString()
  @IsOptional()
  supplierId?: string;

  @IsString()
  @IsNotEmpty()
  batchNumber: string;

  @IsDateString()
  @IsNotEmpty()
  expiryDate: string;

  @IsNumber()
  @Min(0)
  purchaseRate: number;

  @IsNumber()
  @Min(0)
  mrp: number;

  @IsNumber()
  @Min(0)
  salePrice: number;

  @IsInt()
  @Min(0)
  currentStock: number;

  @IsString()
  @IsOptional()
  barcode?: string;
}
