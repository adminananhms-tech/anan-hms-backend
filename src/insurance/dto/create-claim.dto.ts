/**
 * File: create-claim.dto.ts
 *
 * Purpose:
 * Data Transfer Object for raising and initiating a new cashless insurance claim or pre-authorization request.
 *
 * Why this file exists:
 * Captures all mandatory insurance policy details, corporate payer information, and requested pre-auth amounts
 * at the time of patient admission to prevent un-guaranteed treatment costs.
 *
 * Important:
 * - Patient ID and Admission ID must belong to the active clinic context.
 * - Initial status defaults to PRE_AUTH_PENDING upon submission.
 *
 * Related features:
 * IPD Bed Management, Cashless Desk, Pre-Authorization Submission.
 */

import {
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
} from 'class-validator';

export class CreateClaimDto {
  @IsString()
  @IsNotEmpty()
  admissionId: string;

  @IsString()
  @IsNotEmpty()
  patientId: string;

  @IsString()
  @IsNotEmpty()
  providerId: string;

  @IsString()
  @IsNotEmpty()
  policyNumber: string;

  @IsString()
  @IsOptional()
  tpaCardId?: string;

  @IsString()
  @IsOptional()
  corporateName?: string;

  @IsNumber()
  @IsPositive()
  preAuthAmountReq: number;

  @IsString()
  @IsOptional()
  documentsBundleUrl?: string;
}
