/**
 * File: abdm.module.ts
 *
 * Purpose:
 * NestJS Module for Ayushman Bharat Digital Mission (ABDM) and HL7 FHIR Interoperability.
 *
 * Why this file exists:
 * Bundles controllers, services, and database providers for National Health ID management (M1),
 * Health Information Provider record publishing (M2), and patient consent handling (M3).
 *
 * Important:
 * - Exports AbdmService for use in other clinical modules (e.g. consultations, discharge summaries).
 *
 * Related features:
 * ABHA Integration, FHIR R4 Bundles, Patient Portal, National EHR Interoperability.
 */

import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { AbdmController } from './controllers/abdm.controller';
import { AbdmService } from './services/abdm.service';

@Module({
  imports: [DatabaseModule],
  controllers: [AbdmController],
  providers: [AbdmService],
  exports: [AbdmService],
})
export class AbdmModule {}

