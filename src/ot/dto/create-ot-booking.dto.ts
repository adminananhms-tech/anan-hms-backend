/**
 * File: create-ot-booking.dto.ts
 *
 * Purpose:
 * Data Transfer Object for reserving an Operation Theatre table and scheduling a surgical procedure.
 *
 * Why this file exists:
 * Captures critical surgical booking attributes: procedure name, lead surgeon, anaesthetist,
 * procedure date/time window, surgery urgency (ELECTIVE vs EMERGENCY), and anaesthesia modality.
 *
 * Important:
 * - Prevents double-booking across the same OT room and time window.
 * - Automatically creates an associated blank WHO Surgical Safety Checklist.
 *
 * Related features:
 * Inpatient (IPD) Admissions, Surgical Safety Checklist, Recovery Ward Roster.
 */

import {
  IsDateString,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
} from 'class-validator';

export class CreateOtBookingDto {
  @IsString()
  @IsNotEmpty()
  otRoomId: string;

  @IsString()
  @IsNotEmpty()
  patientId: string;

  @IsString()
  @IsOptional()
  admissionId?: string;

  @IsString()
  @IsNotEmpty()
  leadSurgeonId: string;

  @IsString()
  @IsOptional()
  anaesthetistId?: string;

  @IsString()
  @IsNotEmpty()
  procedureName: string;

  @IsString()
  @IsOptional()
  @IsIn(['ELECTIVE', 'EMERGENCY'])
  surgeryType?: string;

  @IsDateString()
  scheduledDate: string;

  @IsString()
  @Matches(/^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/, {
    message: 'startTime must be in HH:mm 24-hour format (e.g. 09:30)',
  })
  startTime: string;

  @IsString()
  @Matches(/^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/, {
    message: 'endTime must be in HH:mm 24-hour format (e.g. 11:30)',
  })
  endTime: string;

  @IsString()
  @IsOptional()
  @IsIn(['GENERAL', 'SPINAL', 'EPIDURAL', 'LOCAL', 'SEDATION'])
  anaesthesiaType?: string;

  @IsString()
  @IsOptional()
  preOpNotes?: string;
}
