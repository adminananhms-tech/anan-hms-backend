/**
 * File: record-tpr-vitals.dto.ts
 *
 * Purpose:
 * Data transfer object for recording bedside TPR (Temperature, Pulse, Respiration, Blood Pressure, SpO2) vitals.
 *
 * Why this file exists:
 * Inpatient nursing care mandates routine vitals tracking to generate chronological trend curves
 * and detect clinical deterioration early.
 *
 * Related features:
 * Graphic TPR Trend Charts, Early Warning Scores, Daily IPD Logs
 */

import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsNumber,
  Min,
  Max,
} from 'class-validator';

export class RecordTprVitalsDto {
  @IsString()
  @IsNotEmpty()
  admissionId: string;

  @IsNumber()
  @Min(90)
  @Max(110)
  temperatureF: number; // e.g. 98.6

  @IsNumber()
  @Min(30)
  @Max(250)
  pulseBpm: number; // e.g. 72

  @IsNumber()
  @Min(5)
  @Max(80)
  respirationRate: number; // e.g. 18

  @IsNumber()
  @Min(40)
  @Max(280)
  systolicBp: number; // e.g. 120

  @IsNumber()
  @Min(20)
  @Max(180)
  diastolicBp: number; // e.g. 80

  @IsNumber()
  @Min(50)
  @Max(100)
  @IsOptional()
  spo2Percent?: number = 98;

  @IsString()
  @IsOptional()
  clinicalNotes?: string;
}
