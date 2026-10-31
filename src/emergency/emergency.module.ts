/**
 * File: emergency.module.ts
 *
 * Purpose:
 * NestJS feature module for Emergency Department (ER), ESI Triage, and Medico-Legal Cases (MLC).
 *
 * Why this file exists:
 * Bundles emergency controllers, services, and database providers into an injectable module
 * registered within the root AppModule.
 *
 * Important:
 * - Exports EmergencyService for cross-module integration (e.g. IPD immediate bed transfer).
 *
 * Related features:
 * Inpatient (IPD), Operation Theatre (OT), Billing & POS.
 */

import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { EmergencyController } from './controllers/emergency.controller';
import { EmergencyService } from './services/emergency.service';

@Module({
  imports: [DatabaseModule],
  controllers: [EmergencyController],
  providers: [EmergencyService],
  exports: [EmergencyService],
})
export class EmergencyModule {}
