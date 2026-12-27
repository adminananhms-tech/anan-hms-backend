/**
 * File: create-ot-room.dto.ts
 *
 * Purpose:
 * Data Transfer Object for creating an Operation Theatre (OT) suite or minor procedural room.
 *
 * Why this file exists:
 * Enforces room classification (MAJOR, MINOR, CARDIAC, ORTHO, OPHTHALMIC) and equipment capabilities
 * (Ventilator, C-Arm fluoroscopy) required before scheduling surgical procedures.
 *
 * Important:
 * - Room name must be unique within a clinic workspace.
 *
 * Related features:
 * OT Scheduling, Surgeon Rostering, NABH Infrastructure Compliance.
 */

import {
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
} from 'class-validator';

export class CreateOtRoomDto {
  @IsString()
  @IsNotEmpty()
  name: string;

  @IsString()
  @IsOptional()
  @IsIn(['MAJOR', 'MINOR', 'CARDIAC', 'ORTHO', 'OPHTHALMIC'])
  roomType?: string;

  @IsBoolean()
  @IsOptional()
  hasVentilator?: boolean;

  @IsBoolean()
  @IsOptional()
  hasCArm?: boolean;

  @IsBoolean()
  @IsOptional()
  isActive?: boolean;
}
