/**
 * File: create-insurance-provider.dto.ts
 *
 * Purpose:
 * Data Transfer Object for empanelling and registering a Third Party Administrator (TPA) or health insurance provider.
 *
 * Why this file exists:
 * Enforces strong input validation on incoming TPA registration payloads to ensure insurer portal URLs, contact emails,
 * and identification codes conform to hospital administrative requirements.
 *
 * Important:
 * - Clinic ID is securely resolved from the authenticated user session rather than being accepted in the request body.
 * - Insurer name is unique per clinic to avoid duplicate payer accounts.
 *
 * Related features:
 * TPA Empanelled Directory, Cashless Pre-Auth Desk, Inpatient Claim Settlement.
 */

import {
  IsBoolean,
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
} from 'class-validator';

export class CreateInsuranceProviderDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsString()
  @IsOptional()
  code?: string;

  @IsEmail()
  @IsOptional()
  tpaEmail?: string;

  @IsUrl()
  @IsOptional()
  tpaPortalUrl?: string;

  @IsString()
  @IsOptional()
  tollFreeNumber?: string;

  @IsBoolean()
  @IsOptional()
  isActive?: boolean;
}
