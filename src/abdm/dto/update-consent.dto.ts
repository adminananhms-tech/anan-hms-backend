/**
 * File: update-consent.dto.ts
 *
 * Purpose:
 * Data Transfer Object for updating patient consent artifact status under the ABDM consent framework.
 *
 * Why this file exists:
 * Allows patients or authorized medical records officers to grant, revoke, or request electronic health record access consent.
 *
 * Important:
 * - Revoking consent immediately prevents HIU (Health Information User) fetch operations.
 * - In accordance with the Personal Data Protection Act and ABDM consent manager guidelines.
 *
 * Related features:
 * ABDM Milestone 3 (Consent-Mediated Data Exchange).
 */

import { ApiProperty } from '@nestjs/swagger';
import { IsEnum, IsNotEmpty } from 'class-validator';

export enum AbhaConsentStatus {
  GRANTED = 'GRANTED',
  REVOKED = 'REVOKED',
  EXPIRED = 'EXPIRED',
  REQUESTED = 'REQUESTED',
}

export class UpdateConsentDto {
  @ApiProperty({
    description: 'Updated consent status for health data sharing',
    enum: AbhaConsentStatus,
    example: AbhaConsentStatus.GRANTED,
  })
  @IsEnum(AbhaConsentStatus)
  @IsNotEmpty()
  consentStatus: AbhaConsentStatus;
}

