/**
 * File: verify-otp.dto.ts
 *
 * Purpose:
 * Data Transfer Object for completing ABHA enrollment and linking via OTP verification.
 *
 * Why this file exists:
 * Verifies the 6-digit OTP returned by the citizen against the ABDM session transaction ID.
 *
 * Important:
 * - OTP must strictly be 6 digits.
 * - Transaction ID is short-lived (10-minute expiry per ABDM specs).
 *
 * Related features:
 * ABDM Milestone 1 (ABHA Verification & KYC Linking).
 */

import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, Length, Matches } from 'class-validator';

export class VerifyOtpDto {
  @ApiProperty({
    description:
      'Transaction ID issued by ABDM gateway during enrollment initiation',
    example: 'abdm-txn-98214-4123a',
  })
  @IsString()
  @IsNotEmpty()
  txnId: string;

  @ApiProperty({
    description:
      '6-digit One-Time Password received on registered mobile/Aadhaar',
    example: '123456',
  })
  @IsString()
  @IsNotEmpty()
  @Length(6, 6)
  @Matches(/^\d{6}$/, { message: 'OTP must be exactly 6 digits' })
  otp: string;
}
