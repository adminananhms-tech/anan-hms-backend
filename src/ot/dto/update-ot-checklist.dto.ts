/**
 * File: update-ot-checklist.dto.ts
 *
 * Purpose:
 * Data Transfer Object for signing off the 3-stage WHO Surgical Safety Checklist.
 *
 * Why this file exists:
 * Modern healthcare accreditation standards (NABH / JCI) strictly mandate completion of:
 * 1. Sign-in (prior to induction of anaesthesia)
 * 2. Time-out (prior to skin incision)
 * 3. Sign-out (prior to patient leaving the operating theatre)
 *
 * Important:
 * - Records verification timestamp and signature of the verifying circulating nurse or surgeon.
 *
 * Related features:
 * WHO Surgical Safety Standards, Quality Assurance, Medico-legal Documentation.
 */

import { IsBoolean, IsOptional, IsString } from 'class-validator';

export class UpdateOtChecklistDto {
  @IsBoolean()
  @IsOptional()
  signInCompleted?: boolean;

  @IsBoolean()
  @IsOptional()
  timeOutCompleted?: boolean;

  @IsBoolean()
  @IsOptional()
  signOutCompleted?: boolean;

  @IsString()
  @IsOptional()
  notes?: string;
}
