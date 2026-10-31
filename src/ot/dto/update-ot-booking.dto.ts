/**
 * File: update-ot-booking.dto.ts
 *
 * Purpose:
 * Data Transfer Object for updating surgical progression, intra-op timings, post-op notes, or booking status.
 *
 * Why this file exists:
 * Tracks the multi-step lifecycle of an OT case: SCHEDULED -> IN_SURGERY -> RECOVERY -> COMPLETED (or CANCELLED).
 *
 * Important:
 * - Transitioning to COMPLETED or RECOVERY captures vital clinical hand-off details for the post-anaesthesia care unit (PACU).
 *
 * Related features:
 * PACU / Recovery Monitoring, Inpatient Ward Transfer, Intra-operative Notes.
 */

import { IsIn, IsOptional, IsString } from 'class-validator';

export class UpdateOtBookingDto {
  @IsString()
  @IsOptional()
  @IsIn(['SCHEDULED', 'IN_SURGERY', 'RECOVERY', 'COMPLETED', 'CANCELLED'])
  status?: string;

  @IsString()
  @IsOptional()
  preOpNotes?: string;

  @IsString()
  @IsOptional()
  postOpNotes?: string;

  @IsString()
  @IsOptional()
  anaesthetistId?: string;
}
