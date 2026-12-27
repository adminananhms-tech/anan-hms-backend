/**
 * File: create-abha.dto.ts
 *
 * Purpose:
 * Data Transfer Object for initiating citizen enrollment or linking with the Ayushman Bharat Digital Mission (ABDM).
 *
 * Why this file exists:
 * Validates request payload when generating an Ayushman Bharat Health Account (ABHA) via Aadhaar or Mobile OTP.
 *
 * Important:
 * - Aadhaar numbers must be 12 digits; Mobile numbers must be 10 digits.
 * - In compliance with UIDAI guidelines, raw Aadhaar numbers are never stored in plain text.
 *
 * Related features:
 * ABDM M1 Milestone (ABHA Creation), Patient Health Record (PHR) onboarding.
 */

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
} from 'class-validator';

export enum AbhaVerificationMethod {
  AADHAAR_OTP = 'AADHAAR_OTP',
  MOBILE_OTP = 'MOBILE_OTP',
  DEMOGRAPHICS = 'DEMOGRAPHICS',
}

export class CreateAbhaDto {
  @ApiProperty({
    description:
      'Internal patient identifier to associate the ABHA profile with',
    example: 'd9b2d63d-a233-4f27-94d7-0130f6b3e712',
  })
  @IsString()
  @IsNotEmpty()
  patientId: string;

  @ApiPropertyOptional({
    description:
      '12-digit Aadhaar number or 10-digit mobile number for OTP initiation',
    example: '9876543210',
  })
  @IsString()
  @IsOptional()
  @Matches(/^(\d{10}|\d{12})$/, {
    message:
      'Identifier must be either a 10-digit mobile number or 12-digit Aadhaar number',
  })
  identifier?: string;

  @ApiPropertyOptional({
    description: 'User-preferred ABHA address handle (e.g., rahul.sharma@abdm)',
    example: 'rahul.sharma',
  })
  @IsString()
  @IsOptional()
  preferredAbhaAddress?: string;

  @ApiPropertyOptional({
    description: 'Verification channel used for ABDM authentication',
    enum: AbhaVerificationMethod,
    default: AbhaVerificationMethod.AADHAAR_OTP,
  })
  @IsEnum(AbhaVerificationMethod)
  @IsOptional()
  verificationMethod?: AbhaVerificationMethod =
    AbhaVerificationMethod.AADHAAR_OTP;
}
