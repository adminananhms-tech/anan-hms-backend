/**
 * File: create-supplier.dto.ts
 *
 * Purpose:
 * Data transfer object for registering and updating pharmaceutical suppliers and vendors.
 *
 * Why this file exists:
 * Hospitals require verified vendor profiles including Drug License (DL) numbers and GSTIN
 * to ensure regulatory compliance with pharmaceutical procurement laws.
 *
 * Important:
 * - DL Number and GSTIN are required for official audits.
 * - Credit days enforce payment term boundaries in accounts payable.
 *
 * Related features:
 * Hospital Pharmacy Procurement, Batch Inwarding, Supplier Ledger
 */

import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsEmail,
  IsInt,
  Min,
} from 'class-validator';

export class CreateSupplierDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsString()
  @IsOptional()
  contactName?: string;

  @IsString()
  @IsOptional()
  dlNumber?: string;

  @IsString()
  @IsOptional()
  gstin?: string;

  @IsString()
  @IsNotEmpty()
  phone: string;

  @IsEmail()
  @IsOptional()
  email?: string;

  @IsString()
  @IsOptional()
  address?: string;

  @IsInt()
  @Min(0)
  @IsOptional()
  creditDays?: number = 30;
}
