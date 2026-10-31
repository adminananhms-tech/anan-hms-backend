/**
 * File: update-mlc-details.dto.ts
 *
 * Purpose:
 * Data Transfer Object for updating Medico-Legal Case (MLC) particulars, police intimation, and injury documentation.
 *
 * Why this file exists:
 * Road traffic accidents (RTA), assaults, poisonings, and suspected unnatural traumas require formal police intimation
 * and precise injury descriptions for subsequent forensic / medico-legal proceedings.
 *
 * Important:
 * - Once stamped as MLC, encounter cannot be unmarked without administrative audit approval.
 *
 * Related features:
 * Medico-Legal Case Register, Police Intimation Slips, Forensic Evidence Documentation.
 */

import { IsBoolean, IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class UpdateMlcDetailsDto {
  @IsBoolean()
  @IsNotEmpty()
  isMlc: boolean;

  @IsString()
  @IsOptional()
  policeStationName?: string;

  @IsString()
  @IsOptional()
  constableBadgeNumber?: string;

  @IsString()
  @IsOptional()
  mlcDetails?: string;
}
