/**
 * File: generate-fhir.dto.ts
 *
 * Purpose:
 * Data Transfer Object for requesting the generation of an HL7 FHIR R4 standardized Electronic Health Record bundle.
 *
 * Why this file exists:
 * Specifies the patient and encounter context required to assemble a compliant FHIR Bundle JSON for ABDM M2/M3 data sharing.
 *
 * Important:
 * - Bundles must adhere to NRCeS FHIR R4 profile specifications.
 * - Either consultationId or admissionId should be provided if specific to an encounter.
 *
 * Related features:
 * ABDM Milestone 2 (HIP Health Information Provider - Record Discovery & Push), HL7 FHIR EHR.
 */

import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsNotEmpty, IsOptional, IsString } from 'class-validator';

export enum FhirBundleType {
  OPD_CONSULT = 'OPD_CONSULT',
  DISCHARGE_SUMMARY = 'DISCHARGE_SUMMARY',
  LAB_REPORT = 'LAB_REPORT',
  PRESCRIPTION = 'PRESCRIPTION',
}

export class GenerateFhirDto {
  @ApiProperty({
    description:
      'Internal patient identifier whose clinical data will populate the FHIR bundle',
    example: 'd9b2d63d-a233-4f27-94d7-0130f6b3e712',
  })
  @IsString()
  @IsNotEmpty()
  patientId: string;

  @ApiProperty({
    description: 'Type of clinical record bundle to generate',
    enum: FhirBundleType,
    default: FhirBundleType.OPD_CONSULT,
  })
  @IsEnum(FhirBundleType)
  @IsNotEmpty()
  bundleType: FhirBundleType;

  @ApiPropertyOptional({
    description:
      'Optional consultation ID to extract diagnosis, notes, and medication from',
  })
  @IsString()
  @IsOptional()
  consultationId?: string;

  @ApiPropertyOptional({
    description:
      'Optional admission ID for inpatient discharge summary bundles',
  })
  @IsString()
  @IsOptional()
  admissionId?: string;
}
