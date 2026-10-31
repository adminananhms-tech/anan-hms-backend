/**
 * File: update-disposition.dto.ts
 *
 * Purpose:
 * Data Transfer Object for recording final emergency room patient outcome / disposition.
 *
 * Why this file exists:
 * Hospitals must track precise throughput times from ER entry to departure. Dispositions
 * include: ADMITTED_IPD (to ICU or Ward), TRANSFERRED (tertiary care), DISCHARGED_HOME,
 * DISCHARGED_AMA (Against Medical Advice), or DECEASED.
 *
 * Important:
 * - Disposition marks the end of active ER care.
 * - Medico-legal cases (MLC) require post-mortem or police clearance on death.
 *
 * Related features:
 * Emergency Department Quality Metrics, Inpatient Bed Admission, Medico-legal Register.
 */

import { IsIn, IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class UpdateDispositionDto {
  @IsString()
  @IsNotEmpty()
  @IsIn([
    'UNDER_TREATMENT',
    'ADMITTED_IPD',
    'TRANSFERRED',
    'DISCHARGED_AMA',
    'DISCHARGED_HOME',
    'DECEASED',
  ])
  disposition: string;

  @IsString()
  @IsOptional()
  dispositionNotes?: string;
}
