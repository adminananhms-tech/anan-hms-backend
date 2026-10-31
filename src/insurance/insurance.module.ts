/**
 * File: insurance.module.ts
 *
 * Purpose:
 * NestJS feature module for TPA / Cashless Health Insurance Desk.
 *
 * Why this file exists:
 * Bundles insurance controllers, services, and database providers into an injectable module
 * registered within the root AppModule.
 *
 * Important:
 * - Exports InsuranceService for cross-module integration (e.g. IPD discharge validations).
 *
 * Related features:
 * Inpatient (IPD), Billing, Revenue Leakage Control.
 */

import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { InsuranceController } from './controllers/insurance.controller';
import { InsuranceService } from './services/insurance.service';

@Module({
  imports: [DatabaseModule],
  controllers: [InsuranceController],
  providers: [InsuranceService],
  exports: [InsuranceService],
})
export class InsuranceModule {}
