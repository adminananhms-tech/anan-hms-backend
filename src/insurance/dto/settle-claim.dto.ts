/**
 * File: settle-claim.dto.ts
 *
 * Purpose:
 * Data Transfer Object for finalizing cashless insurance claims at discharge with approved insurer payouts and co-pay splits.
 *
 * Why this file exists:
 * Guarantees accurate accounting between insurer liabilities and patient co-pay obligations, recording formal settlement
 * metrics and deduction justifications required for medical auditing.
 *
 * Important:
 * - Approved amount + Co-pay amount + Deduction amount should reconcile with total final claim amount.
 * - Settle action triggers state transition to SETTLED.
 *
 * Related features:
 * Inpatient Discharge Billing, TPA Cashless Settlement, Split-Billing Ledger.
 */

import { IsNotEmpty, IsNumber, IsOptional, IsString, Min } from 'class-validator';

export class SettleClaimDto {
  @IsNumber()
  @Min(0)
  finalClaimAmount: number;

  @IsNumber()
  @Min(0)
  approvedAmount: number;

  @IsNumber()
  @Min(0)
  coPayAmount: number;

  @IsNumber()
  @Min(0)
  deductionAmount: number;

  @IsString()
  @IsOptional()
  deductionReason?: string;
}
