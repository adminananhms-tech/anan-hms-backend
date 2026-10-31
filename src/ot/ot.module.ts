/**
 * File: ot.module.ts
 *
 * Purpose:
 * NestJS feature module for Operation Theatre (OT), Surgical Suite Scheduling, and WHO Checklists.
 *
 * Why this file exists:
 * Bundles OT controllers, services, and database providers into an injectable module
 * registered within the root AppModule.
 *
 * Important:
 * - Exports OtService for cross-module integration (e.g. IPD discharge validations).
 *
 * Related features:
 * Inpatient (IPD), Nursing Station, Billing & Invoicing.
 */

import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { OtController } from './controllers/ot.controller';
import { OtService } from './services/ot.service';

@Module({
  imports: [DatabaseModule],
  controllers: [OtController],
  providers: [OtService],
  exports: [OtService],
})
export class OtModule {}
