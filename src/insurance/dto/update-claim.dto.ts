/**
 * File: update-claim.dto.ts
 *
 * Purpose:
 * Data Transfer Object for updating claim progression, pre-auth approvals, enhancement requests, or insurer query notes.
 *
 * Why this file exists:
 * Manages the multi-stage lifecycle of cashless insurance claims before final discharge and settlement.
 *
 * Important:
 * - Status transitions must respect the claim workflow (PRE_AUTH_PENDING -> PRE_AUTH_APPROVED / PRE_AUTH_QUERY -> ENHANCEMENT_REQUESTED).
 * - Approved amount must be non-negative.
 *
 * Related features:
 * TPA Desk, Cashless Claim Tracker, Pre-Auth Approval Log.
 */

import { IsIn, IsNumber, IsOptional, IsString, Min } from 'class-validator';

export class UpdateClaimDto {
  @IsString()
  @IsOptional()
  @IsIn([
    'PRE_AUTH_PENDING',
    'PRE_AUTH_APPROVED',
    'PRE_AUTH_QUERY',
    'ENHANCEMENT_REQUESTED',
    'REJECTED',
  ])
  status?: string;

  @IsNumber()
  @IsOptional()
  @Min(0)
  preAuthAmountAppr?: number;

  @IsString()
  @IsOptional()
  documentsBundleUrl?: string;

  @IsString()
  @IsOptional()
  deductionReason?: string;
}
